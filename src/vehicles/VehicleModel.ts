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
 * Loads and binds a Colab Blender-exported luxury SUV GLB (LOD0 + LOD1) with:
 * - Dynamic clear-coat metallic paint swapping
 * - Independent suspension wheel hubs, spinning wheels, brake calipers & control arms
 * - Animated steering wheel, power-folding mirrors & opening front doors
 * - Emissive headlights, DRLs, taillights, brake lights, reverse lights & amber indicators
 * - Real projected headlight SpotLights
 * - Live CanvasTexture cockpit instrument cluster (Escalade 55" OLED / LX 600 Tazuna)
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

  // Dynamic rig nodes
  private wheelSteerPivots: (THREE.Object3D | null)[] = [null, null, null, null];
  private wheelSpinMeshes: (THREE.Object3D | null)[] = [null, null, null, null];
  private hubNodes: (THREE.Object3D | null)[] = [null, null, null, null];
  private suspArmNodes: (THREE.Object3D | null)[] = [null, null, null, null];
  private steeringWheelNode: THREE.Object3D | null = null;
  private steeringWheelBaseQuat = new THREE.Quaternion();
  private doorLeftNode: THREE.Object3D | null = null;
  private doorRightNode: THREE.Object3D | null = null;
  private mirrorLeftNode: THREE.Object3D | null = null;
  private mirrorRightNode: THREE.Object3D | null = null;

  // Projected headlights
  private headSpotLeft: THREE.SpotLight;
  private headSpotRight: THREE.SpotLight;
  private headTargetLeft = new THREE.Object3D();
  private headTargetRight = new THREE.Object3D();

  // Animated door & mirror state
  private doorAngle = 0;
  private mirrorFoldAngle = 0;

  // Live interior digital cluster canvas
  private clusterCanvas: HTMLCanvasElement;
  private clusterCtx: CanvasRenderingContext2D;
  private clusterTexture: THREE.CanvasTexture;
  private clusterTimer = 0;

  private loadedModel: THREE.Object3D | null = null;
  private currentPaint: PaintSwatch;

  constructor(spec: VehicleSpec, paintIndex: number) {
    this.spec = spec;
    this.currentPaint = spec.paints[paintIndex % spec.paints.length];
    this.root.name = `Vehicle_${spec.id}`;
    this.root.add(this.bodyGroup);

    // Prepare live cockpit digital OLED/Tazuna dashboard canvas texture
    this.clusterCanvas = document.createElement('canvas');
    this.clusterCanvas.width = 1024;
    this.clusterCanvas.height = 256;
    this.clusterCtx = this.clusterCanvas.getContext('2d')!;
    this.clusterTexture = new THREE.CanvasTexture(this.clusterCanvas);
    this.clusterTexture.colorSpace = THREE.SRGBColorSpace;
    this.redrawCluster(0, spec.powertrain.idleRpm, 'D1', 100, false, false, 0);

    // Real projected headlight spotlights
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

  async load(assetManager: AssetManager): Promise<void> {
    try {
      const scene = await assetManager.loadClonedScene(this.spec.modelUrls.lod0);
      this.clearPreviousModel();
      this.loadedModel = scene;
      this.isBlenderAssetLoaded = true;
      this.bindBlenderRig(scene);
      this.bodyGroup.add(scene);
      this.applyPaint(this.currentPaint);
    } catch (err) {
      console.warn(`[VehicleModel] Blender GLB not yet present for ${this.spec.id}, using temporary physics-test rig:`, err);
      this.clearPreviousModel();
      this.isBlenderAssetLoaded = false;
      const fallback = this.buildTemporaryPhysicsTestRig();
      this.loadedModel = fallback;
      this.bodyGroup.add(fallback);
      this.applyPaint(this.currentPaint);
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
    this.hubNodes = [null, null, null, null];
    this.suspArmNodes = [null, null, null, null];
    this.steeringWheelNode = null;
    this.doorLeftNode = null;
    this.doorRightNode = null;
    this.mirrorLeftNode = null;
    this.mirrorRightNode = null;
  }

  /**
   * Binds Blender-exported GLB meshes, PBR clear-coat paint, glass, live interior screens,
   * steering wheel, doors, mirrors, lights, and 4 independent suspension wheels/calipers.
   */
  private bindBlenderRig(scene: THREE.Object3D): void {
    const wheelNames = ['Wheel_FL', 'Wheel_FR', 'Wheel_RL', 'Wheel_RR'];
    const hubNames = ['Hub_FL', 'Hub_FR', 'Hub_RL', 'Hub_RR'];
    const suspNames = ['SuspArm_FL', 'SuspArm_FR', 'SuspArm_RL', 'SuspArm_RR'];

    const wheelsToWrap: { idx: number; node: THREE.Object3D }[] = [];

    scene.traverse((obj) => {
      const name = obj.name;

      // Capture rig nodes by Blender export name (glTF may append .001 or _0, so match prefix)
      for (let i = 0; i < 4; i++) {
        if (name === wheelNames[i] || name.startsWith(wheelNames[i] + '.')) {
          wheelsToWrap.push({ idx: i, node: obj });
        } else if (name === hubNames[i] || name.startsWith(hubNames[i] + '.')) {
          this.hubNodes[i] = obj;
        } else if (name === suspNames[i] || name.startsWith(suspNames[i] + '.')) {
          this.suspArmNodes[i] = obj;
        }
      }

      if (name === 'SteeringWheel' || name.startsWith('SteeringWheel.')) {
        this.steeringWheelNode = obj;
        this.steeringWheelBaseQuat.copy(obj.quaternion);
      } else if (name === 'Door_FL' || name.startsWith('Door_FL.')) {
        this.doorLeftNode = obj;
      } else if (name === 'Door_FR' || name.startsWith('Door_FR.')) {
        this.doorRightNode = obj;
      } else if (name === 'Mirror_L' || name.startsWith('Mirror_L.')) {
        this.mirrorLeftNode = obj;
      } else if (name === 'Mirror_R' || name.startsWith('Mirror_R.')) {
        this.mirrorRightNode = obj;
      }

      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;

        // Clone material(s) so paint/emissive edits never pollute GLB cache
        const mats = Array.isArray(mesh.material)
          ? mesh.material.map((m) => m.clone())
          : [mesh.material.clone()];

        for (let mIdx = 0; mIdx < mats.length; mIdx++) {
          let mat = mats[mIdx];
          const matName = (mat.name || '').toLowerCase();
          const meshName = name.toLowerCase();

          // Upgrade main body paint material to MeshPhysicalMaterial with authentic automotive clear-coat!
          if (matName.includes('carpaint') || meshName.includes('paintbody')) {
            const phys = new THREE.MeshPhysicalMaterial({
              color: this.currentPaint.hex,
              metalness: this.currentPaint.metalness,
              roughness: this.currentPaint.roughness,
              clearcoat: this.currentPaint.clearcoat,
              clearcoatRoughness: this.currentPaint.clearcoatRoughness,
              envMapIntensity: 1.35,
            });
            phys.name = mat.name;
            mat.dispose();
            mat = phys;
            mats[mIdx] = phys;
            this.paintMaterials.push(phys);
          } else if (matName.includes('glass') || meshName.includes('windshield') || meshName.includes('window')) {
            const isTint = matName.includes('tint') || meshName.includes('rear') || meshName.includes('privacy');
            const glass = new THREE.MeshPhysicalMaterial({
              color: isTint ? 0x0b1116 : 0x182632,
              roughness: 0.06,
              metalness: 0.08,
              transmission: isTint ? 0.35 : 0.72,
              opacity: isTint ? 0.78 : 0.42,
              transparent: true,
              ior: 1.5,
              reflectivity: 0.9,
              clearcoat: 1.0,
              clearcoatRoughness: 0.04,
              envMapIntensity: 1.5,
              depthWrite: false,
            });
            mat.dispose();
            mat = glass;
            mats[mIdx] = glass;
            mesh.castShadow = false;
          } else if (matName.includes('chrome')) {
            if (mat instanceof THREE.MeshStandardMaterial) {
              mat.metalness = 0.98;
              mat.roughness = 0.08;
              mat.envMapIntensity = 1.6;
            }
          } else if (matName.includes('screen') || matName.includes('oled') || meshName.includes('display')) {
            const screenMat = new THREE.MeshStandardMaterial({
              map: this.clusterTexture,
              emissiveMap: this.clusterTexture,
              emissive: new THREE.Color(0xffffff),
              emissiveIntensity: 1.05,
              roughness: 0.14,
              metalness: 0.05,
            });
            mat.dispose();
            mat = screenMat;
            mats[mIdx] = screenMat;
          } else if (mat instanceof THREE.MeshStandardMaterial) {
            if (matName.includes('headlight') || meshName.includes('headlight')) {
              mat.emissive = new THREE.Color(0xf4f8ff);
              mat.emissiveIntensity = 0.25;
              this.headlightMats.push(mat);
            } else if (matName.includes('drl') || meshName.includes('drl')) {
              mat.emissive = new THREE.Color(0xffffff);
              mat.emissiveIntensity = 2.4;
              this.drlMats.push(mat);
            } else if (matName.includes('taillight') || meshName.includes('taillight')) {
              mat.emissive = new THREE.Color(0xd81212);
              mat.emissiveIntensity = 1.4;
              this.taillightMats.push(mat);
            } else if (matName.includes('brake') || meshName.includes('brakelight')) {
              mat.emissive = new THREE.Color(0xff1810);
              mat.emissiveIntensity = 0.25;
              this.brakeMats.push(mat);
            } else if (matName.includes('reverse') || meshName.includes('reverselight')) {
              mat.emissive = new THREE.Color(0xffffff);
              mat.emissiveIntensity = 0.0;
              this.reverseMats.push(mat);
            } else if (matName.includes('ind_l') || meshName.includes('indicator_l')) {
              mat.emissive = new THREE.Color(0xff9400);
              mat.emissiveIntensity = 0.0;
              this.indLeftMats.push(mat);
            } else if (matName.includes('ind_r') || meshName.includes('indicator_r')) {
              mat.emissive = new THREE.Color(0xff9400);
              mat.emissiveIntensity = 0.0;
              this.indRightMats.push(mat);
            }
          }
        }

        mesh.material = Array.isArray(mesh.material) ? mats : mats[0];
      }
    });

    // Wrap each Blender wheel node inside a clean SteerPivot so Y steering & X spin never gimbal-lock!
    for (const { idx, node } of wheelsToWrap) {
      const parent = node.parent || scene;
      const steerPivot = new THREE.Group();
      steerPivot.name = `SteerPivot_${idx}`;
      steerPivot.position.copy(node.position);
      parent.add(steerPivot);

      node.position.set(0, 0, 0);
      steerPivot.add(node);

      // Move brake caliper/hub into steerPivot too so caliper steers with front wheel without spinning!
      const hub = this.hubNodes[idx];
      if (hub) {
        hub.position.sub(steerPivot.position);
        steerPivot.add(hub);
      }

      this.wheelSteerPivots[idx] = steerPivot;
      this.wheelSpinMeshes[idx] = node;
    }
  }

  /**
   * Temporary structural test rig ONLY used before Milestone 2 Colab Blender GLBs are generated.
   */
  private buildTemporaryPhysicsTestRig(): THREE.Group {
    const g = new THREE.Group();
    const { length, width, height } = this.spec.dimensions;
    const paint = new THREE.MeshPhysicalMaterial({
      color: this.currentPaint.hex,
      metalness: this.currentPaint.metalness,
      roughness: this.currentPaint.roughness,
      clearcoat: 1.0,
      clearcoatRoughness: 0.06,
    });
    this.paintMaterials.push(paint);

    const body = new THREE.Mesh(new THREE.BoxGeometry(width, height * 0.46, length), paint);
    body.position.y = 0.92;
    body.castShadow = true;
    body.receiveShadow = true;
    g.add(body);

    const cabin = new THREE.Mesh(new THREE.BoxGeometry(width * 0.88, height * 0.36, length * 0.54), paint);
    cabin.position.set(0, 1.56, 0.3);
    cabin.castShadow = true;
    g.add(cabin);

    const wheelGeo = new THREE.CylinderGeometry(this.spec.wheelRadius, this.spec.wheelRadius, this.spec.wheelWidth, 24);
    wheelGeo.rotateZ(Math.PI / 2);
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.85 });

    for (let i = 0; i < 4; i++) {
      const m = this.spec.wheels[i];
      const pivot = new THREE.Group();
      pivot.position.set(m.anchor[0], m.anchor[1] - this.spec.suspension.restLength, m.anchor[2]);
      const wheel = new THREE.Mesh(wheelGeo, tireMat);
      wheel.castShadow = true;
      pivot.add(wheel);
      g.add(pivot);
      this.wheelSteerPivots[i] = pivot;
      this.wheelSpinMeshes[i] = wheel;
    }
    return g;
  }

  applyPaint(swatch: PaintSwatch): void {
    this.currentPaint = swatch;
    for (const mat of this.paintMaterials) {
      mat.color.setHex(swatch.hex);
      mat.metalness = swatch.metalness;
      mat.roughness = swatch.roughness;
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

    // 1. Update independent wheel positions, steering, rotation & suspension control arm pitch
    for (let i = 0; i < 4; i++) {
      const w = wheels[i];
      const pivot = this.wheelSteerPivots[i];
      const spin = this.wheelSpinMeshes[i];
      if (pivot) {
        pivot.position.copy(w.localWheelCenter);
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

    // 2. Animate interior steering wheel (rotates realistically along steering column axis)
    if (this.steeringWheelNode) {
      const maxSteer = this.spec.steering.maxSteerAngleRad;
      const wheelRot = (steerAngle / Math.max(0.1, maxSteer)) * 2.65;
      this.steeringWheelNode.quaternion.copy(this.steeringWheelBaseQuat);
      this.steeringWheelNode.rotateZ(wheelRot);
    }

    // 3. Smoothly animate front doors & power-folding mirrors
    const targetDoor = lights.doorsOpen ? 0.92 : 0;
    this.doorAngle = THREE.MathUtils.lerp(this.doorAngle, targetDoor, Math.min(1, dt * 6));
    if (this.doorLeftNode) this.doorLeftNode.rotation.y = -this.doorAngle;
    if (this.doorRightNode) this.doorRightNode.rotation.y = this.doorAngle;

    const targetMirror = lights.mirrorsFolded ? 0.85 : 0;
    this.mirrorFoldAngle = THREE.MathUtils.lerp(this.mirrorFoldAngle, targetMirror, Math.min(1, dt * 7));
    if (this.mirrorLeftNode) this.mirrorLeftNode.rotation.y = this.mirrorFoldAngle;
    if (this.mirrorRightNode) this.mirrorRightNode.rotation.y = -this.mirrorFoldAngle;

    // 4. Update headlights, DRLs, taillights, brake, reverse & indicator emissives
    const headIntensity = lights.headlights === 2 ? 5.2 : lights.headlights === 1 ? 3.0 : 0.15;
    for (const m of this.headlightMats) m.emissiveIntensity = headIntensity;
    for (const m of this.drlMats) m.emissiveIntensity = lights.headlights > 0 ? 3.2 : 2.1;

    const spotPower = lights.headlights === 2 ? 180 : lights.headlights === 1 ? 95 : 0;
    const spotDist = lights.headlights === 2 ? 125 : 80;
    this.headSpotLeft.intensity = spotPower;
    this.headSpotRight.intensity = spotPower;
    this.headSpotLeft.distance = spotDist;
    this.headSpotRight.distance = spotDist;

    const tailIntensity = lights.braking ? 3.8 : lights.headlights > 0 ? 2.2 : 0.95;
    for (const m of this.taillightMats) m.emissiveIntensity = tailIntensity;

    const brakeIntensity = lights.braking ? 5.2 : 0.12;
    for (const m of this.brakeMats) m.emissiveIntensity = brakeIntensity;

    const revIntensity = lights.reversing ? 4.4 : 0.0;
    for (const m of this.reverseMats) m.emissiveIntensity = revIntensity;

    const indL = lights.leftIndicatorOn ? 4.8 : 0.0;
    const indR = lights.rightIndicatorOn ? 4.8 : 0.0;
    for (const m of this.indLeftMats) m.emissiveIntensity = indL;
    for (const m of this.indRightMats) m.emissiveIntensity = indR;

    // 5. Refresh live interior digital display at 15 Hz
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

    const isEscalade = this.spec.id === 'escalade';

    // Deep luxury OLED black background
    ctx.fillStyle = isEscalade ? '#070a10' : '#090b0f';
    ctx.fillRect(0, 0, w, h);

    // Subtle luxury horizon accent stripe
    const grad = ctx.createLinearGradient(0, 0, w, 0);
    grad.addColorStop(0, isEscalade ? '#19355c' : '#3a2b1d');
    grad.addColorStop(0.5, isEscalade ? '#3a7bd5' : '#b88a52');
    grad.addColorStop(1, isEscalade ? '#19355c' : '#3a2b1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, h - 8, w, 8);

    // Driver gauge cluster on left third (Escalade curved 55" OLED spans full dash!)
    const cx = 230;
    const rpmNorm = Math.min(1, rpm / this.spec.powertrain.redlineRpm);

    // RPM arc bar
    ctx.strokeStyle = '#1e2838';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, 152, 88, Math.PI * 0.85, Math.PI * 2.15);
    ctx.stroke();

    ctx.strokeStyle = rpmNorm > 0.84 ? '#ff3b30' : isEscalade ? '#4da3ff' : '#d6a461';
    ctx.beginPath();
    ctx.arc(cx, 152, 88, Math.PI * 0.85, Math.PI * (0.85 + rpmNorm * 1.3));
    ctx.stroke();

    // Digital speed & gear
    ctx.fillStyle = '#f4f7fb';
    ctx.font = '700 66px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(Math.round(speedKmh).toString(), cx, 156);

    ctx.fillStyle = '#8fa3be';
    ctx.font = '600 18px Inter, sans-serif';
    ctx.fillText('KM/H', cx, 182);

    ctx.fillStyle = isEscalade ? '#5cb0ff' : '#e0b072';
    ctx.font = '700 28px Rajdhani, sans-serif';
    ctx.fillText(gearLabel, cx, 218);

    // Indicators & headlight icon
    if (indL) {
      ctx.fillStyle = '#28e06c';
      ctx.font = '700 30px sans-serif';
      ctx.fillText('◀', cx - 120, 74);
    }
    if (indR) {
      ctx.fillStyle = '#28e06c';
      ctx.font = '700 30px sans-serif';
      ctx.fillText('▶', cx + 120, 74);
    }
    if (headlights > 0) {
      ctx.fillStyle = headlights === 2 ? '#4da3ff' : '#28e06c';
      ctx.font = '600 18px Inter, sans-serif';
      ctx.fillText(headlights === 2 ? 'HIGH' : 'LOW', cx, 58);
    }

    // Center Infotainment Panel: Orizzonte Libero Navigation & Telemetry
    ctx.fillStyle = '#101620';
    ctx.fillRect(420, 26, 560, 198);
    ctx.strokeStyle = isEscalade ? '#2c4a75' : '#5e4933';
    ctx.lineWidth = 2;
    ctx.strokeRect(420, 26, 560, 198);

    ctx.textAlign = 'left';
    ctx.fillStyle = '#e5ebf2';
    ctx.font = '600 24px Inter, sans-serif';
    ctx.fillText(isEscalade ? 'CADILLAC CUE · ORIZZONTE NAV' : 'LEXUS INTERFACE · ORIZZONTE', 446, 68);

    ctx.fillStyle = '#8fa2b8';
    ctx.font = '500 19px Inter, sans-serif';
    ctx.fillText(`FUEL ${Math.round(fuelPct)}%  ·  ${this.spec.engineLabel}`, 446, 108);
    ctx.fillText(`DRIVE MODE: LUXURY TOURING AWD`, 446, 144);

    // Fuel progress bar inside screen
    ctx.fillStyle = '#1f2937';
    ctx.fillRect(446, 172, 240, 14);
    ctx.fillStyle = fuelPct < 15 ? '#ff4d4d' : isEscalade ? '#4da3ff' : '#d6a461';
    ctx.fillRect(446, 172, Math.max(4, (fuelPct / 100) * 240), 14);

    this.clusterTexture.needsUpdate = true;
  }

  dispose(): void {
    this.clearPreviousModel();
    this.clusterTexture.dispose();
  }
}
