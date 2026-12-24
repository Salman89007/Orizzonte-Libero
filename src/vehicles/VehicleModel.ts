import * as THREE from 'three';
import { AssetManager } from '../core/AssetManager';
import { VehicleSpec, PaintSwatch } from './VehicleSpecs';
import { WheelRuntimeState } from '../physics/VehiclePhysics';

export interface VehicleLightState {
  headlights: number; // 0 off, 1 low, 2 high
  braking: boolean;
  reversing: boolean;
  leftIndicatorOn: boolean;
  rightIndicatorOn: boolean;
  doorsOpen: boolean;
  mirrorsFolded: boolean;
}

/**
 * Loads and binds a Google Colab Blender 4.2 LTS Draco-compressed luxury SUV GLB (LOD0 + LOD1):
 * - Clear-coat metallic automotive paint swapping
 * - Realistic underbody contact Ambient Occlusion shadow plane
 * - Independent suspension wheel hubs, spinning wheels, brake calipers & forged control arms
 * - Animated steering wheel, power-folding mirrors & opening front doors
 * - Emissive headlights, DRLs, taillights, brake lights, reverse lights & amber indicators
 * - Real projected headlight SpotLights
 * - Brand-authentic live CanvasTexture cockpit clusters:
 *   * Cadillac Escalade: 55" Pillar-to-Pillar Curved OLED
 *   * Lexus LX 600: Circular Tazuna Driver Gauge + 12.3" Daylight Navigation Map + 7" Climate/MTS Display
 */
export class VehicleModel {
  public readonly root = new THREE.Group();
  public readonly bodyGroup = new THREE.Group();
  public readonly spec: VehicleSpec;
  public isBlenderAssetLoaded = false;

  private paintMaterials: THREE.MeshPhysicalMaterial[] = [];
  private headlightMats: THREE.MeshStandardMaterial[] = [];
  private drlMats: THREE.MeshStandardMaterial[] = [];
  private taillightMats: THREE.MeshStandardMaterial[] = [];
  private brakeMats: THREE.MeshStandardMaterial[] = [];
  private reverseMats: THREE.MeshStandardMaterial[] = [];
  private indLeftMats: THREE.MeshStandardMaterial[] = [];
  private indRightMats: THREE.MeshStandardMaterial[] = [];

  private wheelSteerPivots: (THREE.Object3D | null)[] = [null, null, null, null];
  private wheelSpinMeshes: (THREE.Object3D | null)[] = [null, null, null, null];
  private wheelBasePositions: (THREE.Vector3 | null)[] = [null, null, null, null];
  private hubNodes: (THREE.Object3D | null)[] = [null, null, null, null];
  private suspArmNodes: (THREE.Object3D | null)[] = [null, null, null, null];
  private steeringWheelNode: THREE.Object3D | null = null;
  private steeringWheelBaseQuat = new THREE.Quaternion();
  private doorLeftNode: THREE.Object3D | null = null;
  private doorRightNode: THREE.Object3D | null = null;
  private mirrorLeftNode: THREE.Object3D | null = null;
  private mirrorRightNode: THREE.Object3D | null = null;

  private headSpotLeft: THREE.SpotLight;
  private headSpotRight: THREE.SpotLight;
  private headTargetLeft = new THREE.Object3D();
  private headTargetRight = new THREE.Object3D();

  private contactShadowMesh: THREE.Mesh;
  private contactShadowTex: THREE.CanvasTexture;

  private doorAngle = 0;
  private mirrorFoldAngle = 0;

  private clusterCanvas: HTMLCanvasElement;
  private clusterCtx: CanvasRenderingContext2D;
  private clusterTexture: THREE.CanvasTexture;
  private lowerScreenTexture: THREE.CanvasTexture;
  private clusterTimer = 0;

  private loadedModel: THREE.Object3D | null = null;
  private currentPaint: PaintSwatch;

  constructor(spec: VehicleSpec, paintIndex: number) {
    this.spec = spec;
    this.currentPaint = spec.paints[paintIndex % spec.paints.length];
    this.root.name = `Vehicle_${spec.id}`;
    this.root.add(this.bodyGroup);

    // 1. Live Main Interior Display Canvas (Escalade 55" OLED / LX 600 Tazuna Gauge + 12.3" Map)
    this.clusterCanvas = document.createElement('canvas');
    this.clusterCanvas.width = 1024;
    this.clusterCanvas.height = 256;
    this.clusterCtx = this.clusterCanvas.getContext('2d')!;
    this.clusterTexture = new THREE.CanvasTexture(this.clusterCanvas);
    this.clusterTexture.colorSpace = THREE.SRGBColorSpace;
    this.redrawCluster(0, spec.powertrain.idleRpm, 'D1', 100, false, false, 0);

    // 2. Secondary 7" Lower Climate / Multi-Terrain Select Display (Lexus LX 600)
    this.lowerScreenTexture = this.createLowerClimateTexture();

    // 3. Soft Ground Contact Ambient Occlusion Shadow under SUV chassis
    this.contactShadowTex = this.createContactShadowTexture();
    const aoW = spec.dimensions.width * 1.24;
    const aoL = spec.dimensions.length * 1.12;
    const aoGeo = new THREE.PlaneGeometry(aoW, aoL);
    aoGeo.rotateX(-Math.PI / 2);
    const aoMat = new THREE.MeshBasicMaterial({
      map: this.contactShadowTex,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });
    this.contactShadowMesh = new THREE.Mesh(aoGeo, aoMat);
    this.contactShadowMesh.position.set(0, 0.06, 0);
    this.bodyGroup.add(this.contactShadowMesh);

    // 4. Projected Real Headlight SpotLights
    this.headSpotLeft = new THREE.SpotLight(0xf6f9ff, 0, 95, Math.PI * 0.24, 0.55, 1.35);
    this.headSpotRight = new THREE.SpotLight(0xf6f9ff, 0, 95, Math.PI * 0.24, 0.55, 1.35);
    const frontZ = -spec.dimensions.length * 0.48;
    const lampX = spec.dimensions.width * 0.36;
    this.headSpotLeft.position.set(-lampX, 1.05, frontZ);
    this.headSpotRight.position.set(lampX, 1.05, frontZ);
    this.headTargetLeft.position.set(-lampX * 0.7, 0.2, frontZ - 28);
    this.headTargetRight.position.set(lampX * 0.7, 0.2, frontZ - 28);

    this.headSpotLeft.target = this.headTargetLeft;
    this.headSpotRight.target = this.headTargetRight;
    this.bodyGroup.add(this.headSpotLeft, this.headSpotRight, this.headTargetLeft, this.headTargetRight);
  }

  private createContactShadowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    const grad = ctx.createRadialGradient(128, 256, 36, 128, 256, 126);
    grad.addColorStop(0, 'rgba(0,0,0,0.88)');
    grad.addColorStop(0.55, 'rgba(0,0,0,0.62)');
    grad.addColorStop(0.82, 'rgba(0,0,0,0.22)');
    grad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.save();
    ctx.scale(1, 2);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 256);
    ctx.restore();
    const tex = new THREE.CanvasTexture(c);
    return tex;
  }

  private createLowerClimateTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#0e131a';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#3c4a5e';
    ctx.lineWidth = 4;
    ctx.strokeRect(8, 8, 496, 240);

    ctx.fillStyle = '#e8edf4';
    ctx.font = '700 44px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('22.0°', 32, 72);
    ctx.textAlign = 'right';
    ctx.fillText('22.0°', 480, 72);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#8fa4bd';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText('AUTO CLIMATE · SYNC', 256, 62);
    ctx.fillStyle = '#d4a66a';
    ctx.font = '700 26px Rajdhani, Inter, sans-serif';
    ctx.fillText('MULTI-TERRAIN SELECT: AUTO', 256, 148);
    ctx.fillStyle = '#6e8199';
    ctx.font = '600 18px Inter, sans-serif';
    ctx.fillText('AHC HEIGHT: NORMAL   ·   4WD LOCK: OFF', 256, 206);

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  async load(assetManager: AssetManager): Promise<void> {
    try {
      const scene = await assetManager.loadClonedScene(this.spec.modelUrls.lod0);
      this.clearPreviousModel();
      this.loadedModel = scene;
      this.isBlenderAssetLoaded = true;
      this.bindBlenderRig(scene);
      this.bodyGroup.add(scene);
      this.applyPaint(this.currentPaint);
      // Pre-warm LOD1 in AssetManager cache asynchronously
      void assetManager.loadGLB(this.spec.modelUrls.lod1).catch(() => {});
    } catch (err) {
      console.error(`[VehicleModel] Failed to load Colab Blender GLB for ${this.spec.id}:`, err);
    }
  }

  private clearPreviousModel(): void {
    if (this.loadedModel) {
      this.bodyGroup.remove(this.loadedModel);
      AssetManager.disposeObject3D(this.loadedModel, true, false);
      this.loadedModel = null;
    }
    this.paintMaterials = [];
    this.headlightMats = [];
    this.drlMats = [];
    this.taillightMats = [];
    this.brakeMats = [];
    this.reverseMats = [];
    this.indLeftMats = [];
    this.indRightMats = [];
    this.wheelSteerPivots = [null, null, null, null];
    this.wheelSpinMeshes = [null, null, null, null];
    this.wheelBasePositions = [null, null, null, null];
    this.hubNodes = [null, null, null, null];
    this.suspArmNodes = [null, null, null, null];
    this.steeringWheelNode = null;
    this.doorLeftNode = null;
    this.doorRightNode = null;
    this.mirrorLeftNode = null;
    this.mirrorRightNode = null;
  }

  private bindBlenderRig(scene: THREE.Object3D): void {
    const wheelNames = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
    const hubNames = ['Hub_FL', 'Hub_FR', 'Hub_RL', 'Hub_RR'];
    const suspNames = ['SuspArm_FL', 'SuspArm_FR', 'SuspArm_RL', 'SuspArm_RR'];

    const wheelsToWrap: { idx: number; node: THREE.Object3D }[] = [];

    scene.traverse((obj) => {
      const name = obj.name;

      for (let i = 0; i < 4; i++) {
        if (name === wheelNames[i]) {
          wheelsToWrap.push({ idx: i, node: obj });
        } else if (name === hubNames[i]) {
          this.hubNodes[i] = obj;
        } else if (name === suspNames[i]) {
          this.suspArmNodes[i] = obj;
        }
      }

      if (name === 'SteeringWheel') {
        this.steeringWheelNode = obj;
        this.steeringWheelBaseQuat.copy(obj.quaternion);
      } else if (name.startsWith('WheelWell_')) {
        // Hide static dark wheel-well cylinder tubs that visually protrude past curved GPU arches
        obj.visible = false;
      } else if (name === 'Door_FL') {
        this.doorLeftNode = obj;
      } else if (name === 'Door_FR') {
        this.doorRightNode = obj;
      } else if (name === 'Mirror_L') {
        this.mirrorLeftNode = obj;
      } else if (name === 'Mirror_R') {
        this.mirrorRightNode = obj;
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        const mats = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : [mesh.material.clone()];

        for (let mIdx = 0; mIdx < mats.length; mIdx++) {
          let mat = mats[mIdx];
          const matName = (mat.name || '').toLowerCase();

          if (matName.includes('carpaint_gpu')) {
            // Preserve photorealistic GPU-painted UV texture while upgrading to automotive Clear-Coat PBR!
            const srcStd = mat as THREE.MeshStandardMaterial;
            const phys = new THREE.MeshPhysicalMaterial({
              map: srcStd.map ?? null,
              normalMap: srcStd.normalMap ?? null,
              roughnessMap: srcStd.roughnessMap ?? null,
              metalnessMap: srcStd.metalnessMap ?? null,
              color: 0xffffff,
              metalness: 0.42,
              roughness: 0.22,
              clearcoat: 1.0,
              clearcoatRoughness: 0.035,
              envMapIntensity: 1.65,
              side: THREE.DoubleSide,
            });
            phys.name = mat.name;
            mat.dispose();
            mat = phys;
            mats[mIdx] = phys;
            this.paintMaterials.push(phys);
          } else if (matName.includes('carpaint')) {
            const phys = new THREE.MeshPhysicalMaterial({
              color: this.currentPaint.hex,
              metalness: this.currentPaint.metalness,
              roughness: this.currentPaint.roughness,
              clearcoat: this.currentPaint.clearcoat,
              clearcoatRoughness: Math.min(0.05, this.currentPaint.clearcoatRoughness),
              envMapIntensity: 1.72,
              side: THREE.DoubleSide,
            });
            phys.name = mat.name;
            mat.dispose();
            mat = phys;
            mats[mIdx] = phys;
            this.paintMaterials.push(phys);
          } else if (matName.includes('glass')) {
            const isTint = matName.includes('tint') || matName.includes('privacy');
            const glass = new THREE.MeshPhysicalMaterial({
              color: isTint ? 0x070b10 : 0x101c26,
              roughness: 0.04,
              metalness: 0.12,
              opacity: isTint ? 0.72 : 0.32,
              transparent: true,
              ior: 1.52,
              reflectivity: 0.96,
              clearcoat: 1.0,
              clearcoatRoughness: 0.03,
              envMapIntensity: 1.85,
              depthWrite: false,
              side: THREE.DoubleSide,
            });
            mat.dispose();
            mat = glass;
            mats[mIdx] = glass;
            mesh.castShadow = false;
          } else if (matName.includes('chrome')) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.metalness = 0.98;
              mat.roughness = 0.06;
              mat.envMapIntensity = 1.65;
            }
          } else if (matName.includes('oled')) {
            const screenMat = new THREE.MeshStandardMaterial({
              map: this.clusterTexture,
              emissiveMap: this.clusterTexture,
              emissive: new THREE.Color(0xffffff),
              emissiveIntensity: 1.1,
              roughness: 0.14,
              metalness: 0.05,
            });
            mat.dispose();
            mat = screenMat;
            mats[mIdx] = screenMat;
          } else if (matName.includes('screen_gauge')) {
            const lowerMat = new THREE.MeshStandardMaterial({
              map: this.lowerScreenTexture,
              emissiveMap: this.lowerScreenTexture,
              emissive: new THREE.Color(0xffffff),
              emissiveIntensity: 0.95,
              roughness: 0.16,
              metalness: 0.05,
            });
            mat.dispose();
            mat = lowerMat;
            mats[mIdx] = lowerMat;
          } else if (mat instanceof THREE.MeshStandardMaterial) {
            if (matName.includes('headlight')) {
              mat.emissive = new THREE.Color(0xf4f8ff);
              mat.emissiveIntensity = 0.25;
              this.headlightMats.push(mat);
            } else if (matName.includes('drl')) {
              mat.emissive = new THREE.Color(0xffffff);
              mat.emissiveIntensity = 2.4;
              this.drlMats.push(mat);
            } else if (matName.includes('taillight')) {
              mat.emissive = new THREE.Color(0xd81212);
              mat.emissiveIntensity = 1.5;
              this.taillightMats.push(mat);
            } else if (matName.includes('brake')) {
              mat.emissive = new THREE.Color(0xff1810);
              mat.emissiveIntensity = 0.25;
              this.brakeMats.push(mat);
            } else if (matName.includes('reverse')) {
              mat.emissive = new THREE.Color(0xffffff);
              mat.emissiveIntensity = 0.0;
              this.reverseMats.push(mat);
            } else if (matName.includes('ind_l')) {
              mat.emissive = new THREE.Color(0xff9400);
              mat.emissiveIntensity = 0.0;
              this.indLeftMats.push(mat);
            } else if (matName.includes('ind_r')) {
              mat.emissive = new THREE.Color(0xff9400);
              mat.emissiveIntensity = 0.0;
              this.indRightMats.push(mat);
            }
          }
        }

        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      }
    });

    for (const { idx, node } of wheelsToWrap) {
      const parent = node.parent || scene;
      this.wheelBasePositions[idx] = node.position.clone();
      const steerPivot = new THREE.Group();
      steerPivot.name = `SteerPivot_${idx}`;
      steerPivot.position.copy(node.position);
      parent.add(steerPivot);

      node.position.set(0, 0, 0);
      steerPivot.add(node);

      const hub = this.hubNodes[idx];
      if (hub) {
        hub.position.sub(steerPivot.position);
        steerPivot.add(hub);
      }

      this.wheelSteerPivots[idx] = steerPivot;
      this.wheelSpinMeshes[idx] = node;
    }
  }

  applyPaint(swatch: PaintSwatch): void {
    this.currentPaint = swatch;
    for (const mat of this.paintMaterials) {
      if (mat.map) {
        // Textured GPU-reconstructed bodywork: preserve full photorealistic UV texture luminance
        mat.color.setHex(swatch === this.spec.paints[0] ? 0xffffff : swatch.hex).lerp(new THREE.Color(0xffffff), 0.58);
        mat.metalness = Math.min(0.55, swatch.metalness * 0.65);
        mat.roughness = Math.max(0.18, swatch.roughness);
      } else {
        mat.color.setHex(swatch.hex);
        mat.metalness = swatch.metalness;
        mat.roughness = swatch.roughness;
      }
      mat.clearcoat = swatch.clearcoat;
      mat.clearcoatRoughness = swatch.clearcoatRoughness;
      mat.needsUpdate = true;
    }
  }

  applyEnvMap(envMap: THREE.Texture | null): void {
    if (!envMap) return;
    for (const mat of this.paintMaterials) {
      mat.envMap = envMap;
      mat.needsUpdate = true;
    }
  }

  update(
    dt: number,
    position: THREE.Vector3,
    quaternion: THREE.Quaternion,
    wheels: WheelRuntimeState[],
    steerAngle: number,
    lights: VehicleLightState,
    speedKmh: number,
    rpm: number,
    gearLabel: string,
    fuelPct: number
  ): void {
    this.root.position.copy(position);
    this.root.quaternion.copy(quaternion);

    // 1. Update independent wheel suspension, front steering, spin & suspension wishbones
    let avgSuspY = 0;
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      avgSuspY += w.localWheelCenter.y - this.spec.wheelRadius;
      const pivot = this.wheelSteerPivots[i];
      const spin = this.wheelSpinMeshes[i];
      if (pivot) {
        const base = this.wheelBasePositions[i];
        if (base) {
          // Preserve exact GLB wheel-arch X/Z alignment while driving Y purely from live suspension travel!
          pivot.position.set(base.x, w.localWheelCenter.y, base.z);
        } else {
          pivot.position.copy(w.localWheelCenter);
        }
        pivot.rotation.y = w.steerAngle;
      }
      if (spin) {
        spin.rotation.x = -w.spinAngle;
      }
      const arm = this.suspArmNodes[i];
      if (arm) {
        const sign = w.isLeft ? 1 : -1;
        arm.rotation.z = sign * (w.compression - this.spec.suspension.maxTravel * 0.45) * 1.4;
      }
    }
    this.contactShadowMesh.position.y = avgSuspY * 0.25 + 0.04;

    // 2. Animate interior steering wheel smoothly along steering column
    if (this.steeringWheelNode) {
      const maxSteer = this.spec.steering.maxSteerAngleRad;
      const wheelRot = (steerAngle / Math.max(0.1, maxSteer)) * 2.65;
      this.steeringWheelNode.quaternion.copy(this.steeringWheelBaseQuat);
      this.steeringWheelNode.rotateZ(wheelRot);
    }

    // 3. Animate hinged front doors & power-folding mirrors
    const targetDoor = lights.doorsOpen ? 0.90 : 0;
    this.doorAngle = THREE.MathUtils.lerp(this.doorAngle, targetDoor, Math.min(1, dt * 6));
    if (this.doorLeftNode) this.doorLeftNode.rotation.y = -this.doorAngle;
    if (this.doorRightNode) this.doorRightNode.rotation.y = this.doorAngle;

    const targetMirror = lights.mirrorsFolded ? 0.85 : 0;
    this.mirrorFoldAngle = THREE.MathUtils.lerp(this.mirrorFoldAngle, targetMirror, Math.min(1, dt * 7));
    if (this.mirrorLeftNode) this.mirrorLeftNode.rotation.y = this.mirrorFoldAngle;
    if (this.mirrorRightNode) this.mirrorRightNode.rotation.y = -this.mirrorFoldAngle;

    // 4. Update lights & headlights spotlights (refined crisp automotive LED levels — zero daytime bloom blowout!)
    const headIntensity = lights.headlights === 2 ? 3.8 : lights.headlights === 1 ? 2.2 : 0.12;
    for (const m of this.headlightMats) m.emissiveIntensity = headIntensity;
    for (const m of this.drlMats) m.emissiveIntensity = lights.headlights > 0 ? 2.0 : 1.45;

    const spotPower = lights.headlights === 2 ? 185 : lights.headlights === 1 ? 95 : 0;
    const spotDist = lights.headlights === 2 ? 125 : 80;
    this.headSpotLeft.intensity = spotPower;
    this.headSpotRight.intensity = spotPower;
    this.headSpotLeft.distance = spotDist;
    this.headSpotRight.distance = spotDist;

    const tailIntensity = lights.braking ? 3.2 : lights.headlights > 0 ? 1.85 : 1.05;
    for (const m of this.taillightMats) m.emissiveIntensity = tailIntensity;
    for (const m of this.brakeMats) m.emissiveIntensity = lights.braking ? 4.4 : 0.12;
    for (const m of this.reverseMats) m.emissiveIntensity = lights.reversing ? 4.4 : 0.0;
    for (const m of this.indLeftMats) m.emissiveIntensity = lights.leftIndicatorOn ? 4.8 : 0.0;
    for (const m of this.indRightMats) m.emissiveIntensity = lights.rightIndicatorOn ? 4.8 : 0.0;

    // 5. Refresh live cockpit displays at 15 Hz
    this.clusterTimer += dt;
    if (this.clusterTimer > 0.066) {
      this.clusterTimer = 0;
      this.redrawCluster(
        speedKmh,
        rpm,
        gearLabel,
        fuelPct,
        lights.leftIndicatorOn,
        lights.rightIndicatorOn,
        lights.headlights
      );
    }
  }

  private redrawCluster(
    speedKmh: number,
    rpm: number,
    gearLabel: string,
    fuelPct: number,
    indL: boolean,
    indR: boolean,
    headlights: number
  ): void {
    const ctx = this.clusterCtx;
    const w = this.clusterCanvas.width;
    const h = this.clusterCanvas.height;
    const rpmNorm = Math.min(1, rpm / this.spec.powertrain.redlineRpm);

    if (this.spec.id === 'lx600') {
      // === LEXUS LX 600 TAZUNA COCKPIT (Matched to Reference Photos 7 & 8!) ===
      ctx.fillStyle = '#090c12';
      ctx.fillRect(0, 0, w, h);

      // Left Half (u=0..0.44): Hooded Circular Lexus LX 600 Digital Instrument Cluster (Photo 8!)
      const cx = 225;
      const cy = 132;
      // Outer metallic chrome-blue halo ring
      ctx.strokeStyle = '#253247';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.arc(cx, cy, 92, 0, Math.PI * 2);
      ctx.stroke();

      // Active RPM ring arc (ice-white to crimson redline!)
      ctx.strokeStyle = rpmNorm > 0.85 ? '#ff3b30' : '#dbe7f5';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 92, Math.PI * 0.78, Math.PI * (0.78 + rpmNorm * 1.44));
      ctx.stroke();

      // Redline zone indicator 6-7k
      ctx.strokeStyle = '#d92828';
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.arc(cx, cy, 92, Math.PI * 1.98, Math.PI * 2.22);
      ctx.stroke();

      // Center digital speed readout (Photo 8!)
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 60px Rajdhani, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Math.round(speedKmh).toString(), cx, cy + 12);

      ctx.fillStyle = '#9db0c7';
      ctx.font = '600 16px Inter, sans-serif';
      ctx.fillText('km/h', cx, cy + 36);

      ctx.fillStyle = '#e0b072';
      ctx.font = '700 24px Rajdhani, sans-serif';
      ctx.fillText(gearLabel, cx, cy + 68);

      // Fuel mini-gauge on right edge of binnacle
      ctx.fillStyle = '#1f2937';
      ctx.fillRect(352, 92, 14, 96);
      const fuelH = Math.max(4, (fuelPct / 100) * 96);
      ctx.fillStyle = fuelPct < 18 ? '#ff4444' : '#e5ebf2';
      ctx.fillRect(352, 188 - fuelH, 14, fuelH);
      ctx.fillStyle = '#8fa4bd';
      ctx.font = '600 13px Inter, sans-serif';
      ctx.fillText('F', 359, 82);
      ctx.fillText('E', 359, 206);

      if (indL) {
        ctx.fillStyle = '#28e06c';
        ctx.font = '700 26px sans-serif';
        ctx.fillText('◀', 96, 62);
      }
      if (indR) {
        ctx.fillStyle = '#28e06c';
        ctx.font = '700 26px sans-serif';
        ctx.fillText('▶', 348, 62);
      }

      // Right Half (u=0.47..1.0): Floating 12.3" Daylight Lexus Navigation Map Display (Photo 7!)
      ctx.fillStyle = '#eaeee9';
      ctx.fillRect(480, 14, 524, 228);
      // Alpine parks & lake geometry on map
      ctx.fillStyle = '#cce0c4';
      ctx.fillRect(500, 26, 175, 110);
      ctx.fillRect(820, 110, 165, 116);
      ctx.fillStyle = '#b4d6ea';
      ctx.beginPath();
      ctx.ellipse(620, 195, 110, 42, 0, 0, Math.PI * 2);
      ctx.fill();
      // Road lines on nav map
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(490, 145);
      ctx.quadraticCurveTo(720, 100, 995, 160);
      ctx.moveTo(740, 20);
      ctx.lineTo(740, 238);
      ctx.stroke();
      ctx.strokeStyle = '#4a8fe7';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(740, 220);
      ctx.lineTo(740, 128);
      ctx.lineTo(940, 148);
      ctx.stroke();
      // Navigation chevron
      ctx.fillStyle = '#1e58c8';
      ctx.beginPath();
      ctx.moveTo(740, 112);
      ctx.lineTo(752, 138);
      ctx.lineTo(740, 132);
      ctx.lineTo(728, 138);
      ctx.closePath();
      ctx.fill();
      // Top-left map status card
      ctx.fillStyle = 'rgba(20, 26, 36, 0.88)';
      ctx.fillRect(496, 26, 210, 46);
      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'left';
      ctx.font = '600 17px Inter, sans-serif';
      ctx.fillText('ORIZZONTE NAV · LX 600', 508, 55);
    } else {
      // === 2025 CADILLAC ESCALADE 55" PILLAR-TO-PILLAR CURVED OLED ===
      ctx.fillStyle = '#06090f';
      ctx.fillRect(0, 0, w, h);

      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0, '#142a4a');
      grad.addColorStop(0.5, '#3b82d6');
      grad.addColorStop(1, '#142a4a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, h - 7, w, 7);

      const cx = 215;
      ctx.strokeStyle = '#1b2638';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, 148, 86, Math.PI * 0.82, Math.PI * 2.18);
      ctx.stroke();

      ctx.strokeStyle = rpmNorm > 0.84 ? '#ff3b30' : '#4da3ff';
      ctx.beginPath();
      ctx.arc(cx, 148, 86, Math.PI * 0.82, Math.PI * (0.82 + rpmNorm * 1.36));
      ctx.stroke();

      ctx.fillStyle = '#f5f8fc';
      ctx.font = '700 66px Rajdhani, Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(Math.round(speedKmh).toString(), cx, 152);
      ctx.fillStyle = '#8da4bf';
      ctx.font = '600 16px Inter, sans-serif';
      ctx.fillText('KM/H', cx, 178);
      ctx.fillStyle = '#5eb2ff';
      ctx.font = '700 28px Rajdhani, sans-serif';
      ctx.fillText(gearLabel, cx, 214);

      if (indL) {
        ctx.fillStyle = '#28e06c';
        ctx.font = '700 28px sans-serif';
        ctx.fillText('◀', cx - 118, 68);
      }
      if (indR) {
        ctx.fillStyle = '#28e06c';
        ctx.font = '700 28px sans-serif';
        ctx.fillText('▶', cx + 118, 68);
      }
      if (headlights > 0) {
        ctx.fillStyle = headlights === 2 ? '#4da3ff' : '#28e06c';
        ctx.font = '600 16px Inter, sans-serif';
        ctx.fillText(headlights === 2 ? 'HIGH BEAM' : 'LOW BEAM', cx, 50);
      }

      // Center Cadillac CUE Infotainment & Passenger OLED Wing
      ctx.fillStyle = '#0e1420';
      ctx.fillRect(390, 22, 608, 206);
      ctx.strokeStyle = '#2a4670';
      ctx.lineWidth = 2;
      ctx.strokeRect(390, 22, 608, 206);

      ctx.textAlign = 'left';
      ctx.fillStyle = '#e8eff7';
      ctx.font = '600 22px Inter, sans-serif';
      ctx.fillText('CADILLAC ESCALADE · 55" CURVED OLED', 416, 62);
      ctx.fillStyle = '#8ea2ba';
      ctx.font = '500 18px Inter, sans-serif';
      ctx.fillText(`6.2L V8 · FUEL ${Math.round(fuelPct)}% · AIR RIDE ADAPTIVE`, 416, 102);
      ctx.fillText('AKG STUDIO REFERENCE 36-SPEAKER · ORIZZONTE NAV', 416, 138);

      ctx.fillStyle = '#1b2638';
      ctx.fillRect(416, 168, 260, 14);
      ctx.fillStyle = fuelPct < 18 ? '#ff4444' : '#4da3ff';
      ctx.fillRect(416, 168, Math.max(4, (fuelPct / 100) * 260), 14);
    }

    this.clusterTexture.needsUpdate = true;
  }

  dispose(): void {
    this.clearPreviousModel();
    this.contactShadowMesh.geometry.dispose();
    (this.contactShadowMesh.material as THREE.Material).dispose();
    this.contactShadowTex.dispose();
    this.clusterTexture.dispose();
    this.lowerScreenTexture.dispose();
  }
}
