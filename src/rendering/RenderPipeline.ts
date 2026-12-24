import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { QualityProfile } from '../core/PerformanceManager';

export class RenderPipeline {
  public readonly renderer: THREE.WebGLRenderer;
  public readonly scene: THREE.Scene;
  public readonly camera: THREE.PerspectiveCamera;

  private composer: EffectComposer;
  private renderPass: RenderPass;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;

  // Optional real-time environment cube probe for Ultra metallic reflections
  private cubeRenderTarget: THREE.WebGLCubeRenderTarget | null = null;
  private cubeCamera: THREE.CubeCamera | null = null;
  private envProbeEnabled = false;
  private envProbeFrame = 0;

  private bloomEnabled = true;

  constructor(canvas: HTMLCanvasElement, initialProfile: QualityProfile) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      stencil: false,
    });

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.94;
    this.renderer.shadowMap.enabled = initialProfile.shadowsEnabled;
    this.renderer.shadowMap.type = initialProfile.shadowSoft
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    // Accumulate real draw calls & triangles across EffectComposer passes instead of resetting on OutputPass!
    this.renderer.info.autoReset = false;

    this.scene = new THREE.Scene();

    const width = window.innerWidth;
    const height = window.innerHeight;
    this.camera = new THREE.PerspectiveCamera(58, width / Math.max(1, height), 0.12, initialProfile.farPlane);

    const dpr = Math.min(window.devicePixelRatio || 1, initialProfile.maxPixelRatio);
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height, false);

    // Post-processing pipeline (subtle cinematic bloom for headlights, taillights & sun speculars)
    const renderTarget = new THREE.WebGLRenderTarget(width, height, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, renderTarget);
    this.renderPass = new RenderPass(this.scene, this.camera);
    this.bloomPass = new UnrealBloomPass(
      new THREE.Vector2(width, height),
      0.16, // subtle filmic glow — never turns headlights or sky into white blobs
      0.38,
      1.48 // high threshold so only bright sun glints & night LEDs bloom
    );
    this.outputPass = new OutputPass();

    this.composer.addPass(this.renderPass);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(this.outputPass);

    this.applyQuality(initialProfile, dpr);
  }

  applyQuality(profile: QualityProfile, effectiveDpr: number): void {
    this.renderer.setPixelRatio(effectiveDpr);
    this.renderer.shadowMap.enabled = profile.shadowsEnabled;
    this.renderer.shadowMap.type = profile.shadowSoft
      ? THREE.PCFSoftShadowMap
      : THREE.PCFShadowMap;
    this.camera.far = profile.farPlane;
    this.camera.updateProjectionMatrix();

    this.bloomEnabled = profile.bloomEnabled;
    this.envProbeEnabled = profile.envProbeEnabled;

    if (this.envProbeEnabled && !this.cubeRenderTarget) {
      this.cubeRenderTarget = new THREE.WebGLCubeRenderTarget(128, {
        generateMipmaps: true,
        minFilter: THREE.LinearMipmapLinearFilter,
        type: THREE.HalfFloatType,
      });
      this.cubeCamera = new THREE.CubeCamera(1.5, 450, this.cubeRenderTarget);
    }

    this.resize(window.innerWidth, window.innerHeight, effectiveDpr);
  }

  setPixelRatio(dpr: number): void {
    this.renderer.setPixelRatio(dpr);
    this.composer.setPixelRatio(dpr);
  }

  resize(width: number, height: number, dpr?: number): void {
    const safeW = Math.max(1, width);
    const safeH = Math.max(1, height);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    if (dpr !== undefined) {
      this.renderer.setPixelRatio(dpr);
      this.composer.setPixelRatio(dpr);
    }
    this.renderer.setSize(safeW, safeH, false);
    this.composer.setSize(safeW, safeH);
    this.bloomPass.resolution.set(safeW, safeH);
  }

  /**
   * Optional periodic live reflection probe around the player vehicle (Ultra mode).
   */
  updateReflectionProbe(vehiclePos: THREE.Vector3, vehicleRoot: THREE.Object3D | null): THREE.Texture | null {
    if (!this.envProbeEnabled || !this.cubeCamera || !this.cubeRenderTarget) return null;
    this.envProbeFrame++;
    if (this.envProbeFrame % 6 !== 0) return this.cubeRenderTarget.texture;

    if (vehicleRoot) vehicleRoot.visible = false;
    this.cubeCamera.position.set(vehiclePos.x, vehiclePos.y + 1.4, vehiclePos.z);
    this.cubeCamera.update(this.renderer, this.scene);
    if (vehicleRoot) vehicleRoot.visible = true;
    return this.cubeRenderTarget.texture;
  }

  render(): void {
    this.renderer.info.reset();
    if (this.bloomEnabled) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  dispose(): void {
    this.cubeRenderTarget?.dispose();
    this.composer.dispose();
    this.renderer.dispose();
  }
}
