import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { WeatherType } from '../core/EventBus';

export class SkyAndWeather {
  public readonly sky: Sky;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly sunDirection = new THREE.Vector3(0.4, 0.5, 0.7).normalize();
  public readonly fog: THREE.FogExp2;

  private scene: THREE.Scene;
  private renderer: THREE.WebGLRenderer;
  private pmrem: THREE.PMREMGenerator;
  private envRenderTarget: THREE.WebGLRenderTarget | null = null;
  private skyEnvScene: THREE.Scene;
  private skyEnvMesh: Sky;

  private rainPoints: THREE.Points;
  private rainPositions: Float32Array;
  private rainEnabled = false;
  private currentWeather: WeatherType = 'clear';
  private timeOfDay = 15.2;
  private shadowDistance = 120;

  constructor(scene: THREE.Scene, renderer: THREE.WebGLRenderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.pmrem.compileEquirectangularShader();

    // Main sky dome
    this.sky = new Sky();
    this.sky.scale.setScalar(12000);
    this.scene.add(this.sky);

    // Offscreen sky scene for fast PMREM HDR environment map baking (sharp clear-coat metallic car reflections!)
    this.skyEnvScene = new THREE.Scene();
    this.skyEnvMesh = new Sky();
    this.skyEnvMesh.scale.setScalar(100);
    this.skyEnvScene.add(this.skyEnvMesh);

    // Add a subtle horizon ground disk to the PMREM sky scene so lower car panels reflect realistic ground bounce!
    const groundBounce = new THREE.Mesh(
      new THREE.CircleGeometry(95, 24),
      new THREE.MeshBasicMaterial({ color: 0x3b413a, side: THREE.DoubleSide })
    );
    groundBounce.rotation.x = -Math.PI / 2;
    groundBounce.position.y = -4;
    this.skyEnvScene.add(groundBounce);

    // Primary Sun Directional Light
    this.sunLight = new THREE.DirectionalLight(0xfff4e2, 2.75);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.00045;
    this.sunLight.shadow.normalBias = 0.035;
    this.sunLight.shadow.camera.near = 10;
    this.sunLight.shadow.camera.far = 420;
    this.setShadowDistance(120);
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Natural sky/ground hemisphere bounce light
    this.hemiLight = new THREE.HemisphereLight(0xa7c8e8, 0x4b5145, 0.72);
    this.scene.add(this.hemiLight);

    // Natural atmospheric exponential fog
    this.fog = new THREE.FogExp2(0xb8c8d8, 0.00055);
    this.scene.fog = this.fog;

    // Rain particle system (positioned around camera/vehicle when weather === 'rain')
    const rainCount = 2600;
    this.rainPositions = new Float32Array(rainCount * 3);
    for (let i = 0; i < rainCount; i++) {
      this.rainPositions[i * 3] = (Math.random() - 0.5) * 90;
      this.rainPositions[i * 3 + 1] = Math.random() * 45;
      this.rainPositions[i * 3 + 2] = (Math.random() - 0.5) * 90;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.PointsMaterial({
      color: 0xcfdce8,
      size: 0.16,
      transparent: true,
      opacity: 0.55,
      depthWrite: false,
    });
    this.rainPoints = new THREE.Points(rainGeo, rainMat);
    this.rainPoints.frustumCulled = false;
    this.rainPoints.visible = false;
    this.scene.add(this.rainPoints);

    this.applyWeather(this.currentWeather, this.timeOfDay);
  }

  setShadowQuality(mapSize: number, enabled: boolean, distance: number): void {
    this.sunLight.castShadow = enabled;
    if (this.sunLight.shadow.mapSize.x !== mapSize) {
      this.sunLight.shadow.mapSize.set(mapSize, mapSize);
      this.sunLight.shadow.map?.dispose();
      this.sunLight.shadow.map = null;
    }
    this.setShadowDistance(distance);
  }

  private setShadowDistance(dist: number): void {
    this.shadowDistance = dist;
    const cam = this.sunLight.shadow.camera;
    cam.left = -dist;
    cam.right = dist;
    cam.top = dist;
    cam.bottom = -dist;
    cam.far = dist * 3.5 + 120;
    cam.updateProjectionMatrix();
  }

  applyWeather(weather: WeatherType, timeOfDay: number): void {
    this.currentWeather = weather;
    this.timeOfDay = ((timeOfDay % 24) + 24) % 24;
    this.rainEnabled = weather === 'rain';
    this.rainPoints.visible = this.rainEnabled;

    // Convert hour (6 = sunrise, 12 = noon, 18.5 = sunset) to elevation angle
    const sunProgress = (this.timeOfDay - 6.0) / 12.5;
    const rawElevationDeg = Math.sin(sunProgress * Math.PI) * 58;
    const elevationDeg = weather === 'night' ? -6 : weather === 'golden' ? 8.5 : Math.max(-4, rawElevationDeg);
    const azimuthDeg = 125 + sunProgress * 120;

    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    this.sunDirection.setFromSphericalCoords(1, phi, theta);

    // Configure Sky shader uniforms for natural, non-oversaturated Mediterranean Alpine atmosphere
    const applySkyUniforms = (skyObj: Sky) => {
      const u = skyObj.material.uniforms;
      u['sunPosition'].value.copy(this.sunDirection);
      if (weather === 'clear') {
        u['turbidity'].value = 3.6;
        u['rayleigh'].value = 1.45;
        u['mieCoefficient'].value = 0.0045;
        u['mieDirectionalG'].value = 0.82;
      } else if (weather === 'golden') {
        u['turbidity'].value = 6.2;
        u['rayleigh'].value = 2.4;
        u['mieCoefficient'].value = 0.009;
        u['mieDirectionalG'].value = 0.86;
      } else if (weather === 'overcast') {
        u['turbidity'].value = 12.0;
        u['rayleigh'].value = 0.45;
        u['mieCoefficient'].value = 0.02;
        u['mieDirectionalG'].value = 0.6;
      } else if (weather === 'fog') {
        u['turbidity'].value = 14.0;
        u['rayleigh'].value = 0.7;
        u['mieCoefficient'].value = 0.025;
        u['mieDirectionalG'].value = 0.72;
      } else if (weather === 'rain') {
        u['turbidity'].value = 16.0;
        u['rayleigh'].value = 0.3;
        u['mieCoefficient'].value = 0.03;
        u['mieDirectionalG'].value = 0.55;
      } else {
        // Night
        u['turbidity'].value = 2.0;
        u['rayleigh'].value = 0.18;
        u['mieCoefficient'].value = 0.002;
        u['mieDirectionalG'].value = 0.7;
      }
    };

    applySkyUniforms(this.sky);
    applySkyUniforms(this.skyEnvMesh);

    const isNight = elevationDeg < 0.5 || weather === 'night';

    if (isNight) {
      this.sunLight.color.setHex(0x88a8d8); // Soft moonlight
      this.sunLight.intensity = 0.42;
      this.hemiLight.color.setHex(0x283856);
      this.hemiLight.groundColor.setHex(0x161920);
      this.hemiLight.intensity = 0.34;
      this.fog.color.setHex(0x101724);
      this.fog.density = 0.00105;
      this.renderer.toneMappingExposure = 0.92;
    } else if (weather === 'golden') {
      this.sunLight.color.setHex(0xffc992);
      this.sunLight.intensity = 2.65;
      this.hemiLight.color.setHex(0xdcb89a);
      this.hemiLight.groundColor.setHex(0x4f463d);
      this.hemiLight.intensity = 0.68;
      this.fog.color.setHex(0xcab5a0);
      this.fog.density = 0.00062;
      this.renderer.toneMappingExposure = 1.02;
    } else if (weather === 'overcast') {
      this.sunLight.color.setHex(0xdce2e8);
      this.sunLight.intensity = 1.25;
      this.hemiLight.color.setHex(0xb8c2cc);
      this.hemiLight.groundColor.setHex(0x4b504d);
      this.hemiLight.intensity = 0.95;
      this.fog.color.setHex(0xadb7c0);
      this.fog.density = 0.00095;
      this.renderer.toneMappingExposure = 1.0;
    } else if (weather === 'fog') {
      this.sunLight.color.setHex(0xe5e6e0);
      this.sunLight.intensity = 1.1;
      this.hemiLight.color.setHex(0xc8d0d6);
      this.hemiLight.groundColor.setHex(0x5b605c);
      this.hemiLight.intensity = 0.92;
      this.fog.color.setHex(0xc2cbd2);
      this.fog.density = 0.0023;
      this.renderer.toneMappingExposure = 0.98;
    } else if (weather === 'rain') {
      this.sunLight.color.setHex(0xbcc9d6);
      this.sunLight.intensity = 0.9;
      this.hemiLight.color.setHex(0x8fa1b2);
      this.hemiLight.groundColor.setHex(0x373c40);
      this.hemiLight.intensity = 0.85;
      this.fog.color.setHex(0x7c8a96);
      this.fog.density = 0.00145;
      this.renderer.toneMappingExposure = 0.96;
    } else {
      // Natural crisp Alpine daylight
      this.sunLight.color.setHex(0xfff5e6);
      this.sunLight.intensity = 2.75;
      this.hemiLight.color.setHex(0xa8c9e8);
      this.hemiLight.groundColor.setHex(0x525748);
      this.hemiLight.intensity = 0.72;
      this.fog.color.setHex(0xb7c9da);
      this.fog.density = 0.00048;
      this.renderer.toneMappingExposure = 1.0;
    }

    // Re-bake HDR PMREM environment map for metallic/clear-coat PBR car reflections
    this.bakeEnvironmentMap();
  }

  private bakeEnvironmentMap(): void {
    const prev = this.envRenderTarget;
    this.envRenderTarget = this.pmrem.fromScene(this.skyEnvScene, 0.025);
    this.scene.environment = this.envRenderTarget.texture;
    if (prev) prev.dispose();
  }

  isDark(): boolean {
    return this.currentWeather === 'night' || this.timeOfDay < 6.4 || this.timeOfDay > 19.6;
  }

  update(dt: number, focusPos: THREE.Vector3): void {
    // Snap shadow camera to texel grid around focus position to eliminate shadow shimmer!
    const texelWorldSize = (this.shadowDistance * 2) / Math.max(512, this.sunLight.shadow.mapSize.x);
    const snapX = Math.round(focusPos.x / texelWorldSize) * texelWorldSize;
    const snapZ = Math.round(focusPos.z / texelWorldSize) * texelWorldSize;

    const lightDist = Math.max(150, this.shadowDistance * 1.65);
    const dirY = Math.max(0.22, this.sunDirection.y);
    this.sunLight.target.position.set(snapX, focusPos.y, snapZ);
    this.sunLight.position.set(
      snapX + this.sunDirection.x * lightDist,
      focusPos.y + dirY * lightDist,
      snapZ + this.sunDirection.z * lightDist
    );

    // Keep sky dome centered on camera/focus
    this.sky.position.set(focusPos.x, 0, focusPos.z);

    // Animate rain particles around vehicle
    if (this.rainEnabled) {
      this.rainPoints.position.set(focusPos.x, focusPos.y, focusPos.z);
      const posAttr = this.rainPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      const arr = this.rainPositions;
      const drop = 36 * dt;
      for (let i = 0; i < arr.length; i += 3) {
        arr[i + 1] -= drop;
        if (arr[i + 1] < -4) {
          arr[i + 1] = 42;
        }
      }
      posAttr.needsUpdate = true;
    }
  }

  dispose(): void {
    this.envRenderTarget?.dispose();
    this.pmrem.dispose();
    this.rainPoints.geometry.dispose();
    (this.rainPoints.material as THREE.Material).dispose();
  }
}
