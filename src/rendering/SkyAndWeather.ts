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
    const rawElevationDeg = Math.sin(sunProgress * Math.PI) * 52;
    const elevationDeg = weather === 'night' ? -6 : weather === 'golden' ? 13.5 : Math.max(-4, rawElevationDeg);
    const azimuthDeg = 128 + sunProgress * 116;

    const phi = THREE.MathUtils.degToRad(90 - elevationDeg);
    const theta = THREE.MathUtils.degToRad(azimuthDeg);
    this.sunDirection.setFromSphericalCoords(1, phi, theta);

    // Configure Sky shader uniforms for cinematic crisp Dolomites atmosphere
    const applySkyUniforms = (skyObj: Sky) => {
      const u = skyObj.material.uniforms;
      u['sunPosition'].value.copy(this.sunDirection);
      if (weather === 'clear') {
        u['turbidity'].value = 2.6;
        u['rayleigh'].value = 1.85;
        u['mieCoefficient'].value = 0.0038;
        u['mieDirectionalG'].value = 0.84;
      } else if (weather === 'golden') {
        u['turbidity'].value = 5.4;
        u['rayleigh'].value = 2.65;
        u['mieCoefficient'].value = 0.0075;
        u['mieDirectionalG'].value = 0.88;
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
      this.sunLight.intensity = 0.48;
      this.hemiLight.color.setHex(0x283a5c);
      this.hemiLight.groundColor.setHex(0x14171d);
      this.hemiLight.intensity = 0.34;
      this.fog.color.setHex(0x0d1524);
      this.fog.density = 0.00085;
      this.renderer.toneMappingExposure = 0.94;
    } else if (weather === 'golden') {
      // High-contrast golden key light vs deep cool alpine shadow fill (Strada Passo look!)
      this.sunLight.color.setHex(0xffc989);
      this.sunLight.intensity = 3.25;
      this.hemiLight.color.setHex(0x7ca2cc);
      this.hemiLight.groundColor.setHex(0x3a3529);
      this.hemiLight.intensity = 0.44;
      this.fog.color.setHex(0xa89aa0);
      this.fog.density = 0.00038;
      this.renderer.toneMappingExposure = 0.92;
    } else if (weather === 'overcast') {
      this.sunLight.color.setHex(0xdce2e8);
      this.sunLight.intensity = 1.45;
      this.hemiLight.color.setHex(0x9cb0c2);
      this.hemiLight.groundColor.setHex(0x3a403a);
      this.hemiLight.intensity = 0.72;
      this.fog.color.setHex(0x96a3ae);
      this.fog.density = 0.00072;
      this.renderer.toneMappingExposure = 0.94;
    } else if (weather === 'fog') {
      this.sunLight.color.setHex(0xe5e6e0);
      this.sunLight.intensity = 1.25;
      this.hemiLight.color.setHex(0xb8c4ce);
      this.hemiLight.groundColor.setHex(0x464d47);
      this.hemiLight.intensity = 0.76;
      this.fog.color.setHex(0xb4bec7);
      this.fog.density = 0.00175;
      this.renderer.toneMappingExposure = 0.92;
    } else if (weather === 'rain') {
      this.sunLight.color.setHex(0xb4c6d8);
      this.sunLight.intensity = 1.1;
      this.hemiLight.color.setHex(0x7a90a6);
      this.hemiLight.groundColor.setHex(0x2c3338);
      this.hemiLight.intensity = 0.70;
      this.fog.color.setHex(0x6c7c8c);
      this.fog.density = 0.00115;
      this.renderer.toneMappingExposure = 0.94;
    } else {
      // Crisp deep-blue Alpine afternoon with strong sunlight & sculpted shadows
      this.sunLight.color.setHex(0xfff0d4);
      this.sunLight.intensity = 3.1;
      this.hemiLight.color.setHex(0x7fb0e0);
      this.hemiLight.groundColor.setHex(0x3e4434);
      this.hemiLight.intensity = 0.48;
      this.fog.color.setHex(0x9ab4cf);
      this.fog.density = 0.00032;
      this.renderer.toneMappingExposure = 0.94;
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
