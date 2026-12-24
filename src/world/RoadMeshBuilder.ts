import * as THREE from 'three';
import { RoadNetwork, RoadSamplePoint } from './RoadNetwork';
import { MaterialLibrary } from '../rendering/MaterialLibrary';
import { PhysicsManager } from '../physics/PhysicsManager';

/**
 * Generates high-detail 3D road meshes, Ponte del Lago Viaduct Bridge,
 * Galleria Aquila Mountain Tunnel, steel mountain guardrails, and paved plazas,
 * along with exact Rapier3D trimesh colliders for elevated bridges & tunnel decks.
 */
export class RoadMeshBuilder {
  private group = new THREE.Group();
  private tunnelLights: THREE.MeshStandardMaterial;

  constructor() {
    this.group.name = 'RoadNetworkGroup';
    this.tunnelLights = new THREE.MeshStandardMaterial({
      color: 0xffdfb0,
      emissive: 0xffb95c,
      emissiveIntensity: 3.2,
      roughness: 0.2,
    });
  }

  buildAll(
    roads: RoadNetwork,
    materials: MaterialLibrary,
    physics: PhysicsManager
  ): THREE.Group {
    for (const def of roads.roads) {
      const list = roads.roadSampleLists.get(def.id);
      if (!list || list.length < 2) continue;
      this.buildRoadRibbon(def.id, list, def.closed, roads, materials, physics);
    }

    this.buildPavedPads(materials, physics);
    return this.group;
  }

  private buildRoadRibbon(
    roadId: string,
    samples: RoadSamplePoint[],
    closed: boolean,
    roads: RoadNetwork,
    materials: MaterialLibrary,
    physics: PhysicsManager
  ): void {
    const n = samples.length;
    const segCount = closed ? n : n - 1;

    // Road asphalt ribbon buffers
    const positions: number[] = [];
    const normals: number[] = [];
    const uvs: number[] = [];
    const indices: number[] = [];

    // Elevated bridge/tunnel collider buffers
    const colVerts: number[] = [];
    const colIndices: number[] = [];

    // Guardrail post & beam transforms + Alpine roadside marker bollards
    const railMatrices: THREE.Matrix4[] = [];
    const pierMatrices: THREE.Matrix4[] = [];
    const bollardMatrices: THREE.Matrix4[] = [];
    const tunnelArchPositions: RoadSamplePoint[] = [];

    let vDist = 0;

    for (let i = 0; i <= segCount; i++) {
      const s = samples[i % n];
      if (i > 0) {
        const prev = samples[(i - 1) % n];
        vDist += Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z);
      }

      const halfW = s.width * 0.5;
      const yLift = s.kind === 'bridge' || s.kind === 'tunnel' ? 0.04 : 0.14;

      const lx = s.x - s.rx * halfW;
      const lz = s.z - s.rz * halfW;
      const rx = s.x + s.rx * halfW;
      const rz = s.z + s.rz * halfW;
      const y = s.y + yLift;

      positions.push(lx, y, lz, rx, y, rz);
      normals.push(0, 1, 0, 0, 1, 0);
      uvs.push(0, vDist / 12, 1, vDist / 12);

      if (i < segCount) {
        const base = i * 2;
        indices.push(base, base + 1, base + 2);
        indices.push(base + 1, base + 3, base + 2);

        const next = samples[(i + 1) % n];
        // Exact Rapier deck collider matching visual road ribbon height (0.000mm tire-to-asphalt contact, silky smooth!)
        const cBase = colVerts.length / 3;
        const nHalf = next.width * 0.5 + 0.25;
        const sHalf = halfW + 0.25;
        const nyLift = next.kind === 'bridge' || next.kind === 'tunnel' ? 0.04 : 0.14;
        colVerts.push(
          s.x - s.rx * sHalf, y, s.z - s.rz * sHalf,
          s.x + s.rx * sHalf, y, s.z + s.rz * sHalf,
          next.x - next.rx * nHalf, next.y + nyLift, next.z - next.rz * nHalf,
          next.x + next.rx * nHalf, next.y + nyLift, next.z + next.rz * nHalf
        );
        colIndices.push(cBase, cBase + 1, cBase + 2, cBase + 1, cBase + 3, cBase + 2);

        // Collect bridge piers & guardrails
        if (s.kind === 'bridge') {
          if (i % 7 === 0) {
            const m = new THREE.Matrix4();
            const yaw = Math.atan2(s.tx, s.tz);
            m.makeRotationY(yaw);
            m.setPosition(s.x, s.y - 12, s.z);
            pierMatrices.push(m);
          }
          // Left & right bridge concrete parapet rails
          this.pushRailSegment(railMatrices, s, next, -1, halfW + 0.35);
          this.pushRailSegment(railMatrices, s, next, 1, halfW + 0.35);
        } else if (s.kind === 'mountain' && i % 2 === 0) {
          // Steel mountain guardrails on alpine pass
          this.pushRailSegment(railMatrices, s, next, -1, halfW + 0.55);
          this.pushRailSegment(railMatrices, s, next, 1, halfW + 0.55);
        } else if (s.kind === 'tunnel') {
          tunnelArchPositions.push(s);
        }

        // Crisp Italian Alpine roadside reflector bollards along curves — skip intersections with other roads!
        if (s.kind !== 'bridge' && s.kind !== 'tunnel' && i % 6 === 0) {
          const yawB = Math.atan2(s.tx, s.tz);
          for (const side of [-1, 1] as const) {
            const off = halfW + (s.kind === 'dirt' ? 0.95 : 0.78);
            const bx = s.x + s.rx * side * off;
            const bz = s.z + s.rz * side * off;
            // Do not place bollards across intersecting highway/trail T-junctions!
            const nearOther = roads.query(bx, bz);
            if (nearOther.sample && nearOther.distance < nearOther.halfWidth + 0.55) continue;
            const m = new THREE.Matrix4().compose(
              new THREE.Vector3(bx, s.y + 0.42, bz),
              new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yawB),
              new THREE.Vector3(1, 1, 1)
            );
            bollardMatrices.push(m);
          }
        }
      }
    }

    const roadGeo = new THREE.BufferGeometry();
    roadGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    roadGeo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    roadGeo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    roadGeo.setIndex(indices);
    roadGeo.computeVertexNormals();

    const isDirt = samples[0]?.kind === 'dirt';
    const roadMesh = new THREE.Mesh(roadGeo, isDirt ? materials.road.dirtTrail : materials.road.asphalt);
    roadMesh.receiveShadow = true;
    roadMesh.renderOrder = isDirt ? 1 : 2;
    roadMesh.name = `road_${roadId}`;
    this.group.add(roadMesh);

    if (bollardMatrices.length > 0) {
      const postGeo = new THREE.BoxGeometry(0.11, 0.96, 0.07);
      const postMat = new THREE.MeshStandardMaterial({ color: 0xd6d4cd, roughness: 0.55, metalness: 0.1 });
      const capGeo = new THREE.BoxGeometry(0.115, 0.14, 0.078);
      capGeo.translate(0, 0.3, 0);
      const capMat = new THREE.MeshStandardMaterial({
        color: 0xe66f1f,
        emissive: 0xd95f18,
        emissiveIntensity: 0.55,
        roughness: 0.25,
      });
      const postInst = new THREE.InstancedMesh(postGeo, postMat, bollardMatrices.length);
      const capInst = new THREE.InstancedMesh(capGeo, capMat, bollardMatrices.length);
      postInst.castShadow = true;
      postInst.receiveShadow = true;
      for (let i = 0; i < bollardMatrices.length; i++) {
        postInst.setMatrixAt(i, bollardMatrices[i]);
        capInst.setMatrixAt(i, bollardMatrices[i]);
      }
      postInst.instanceMatrix.needsUpdate = true;
      capInst.instanceMatrix.needsUpdate = true;
      this.group.add(postInst, capInst);
    }

    // Add Rapier collider for bridge & tunnel decks
    if (colVerts.length > 0) {
      physics.addChunkTrimesh(
        `road_special_${roadId}`,
        new Float32Array(colVerts),
        new Uint32Array(colIndices),
        0.95
      );
    }

    // Build Bridge underside box girder & concrete piers
    if (pierMatrices.length > 0) {
      this.buildBridgeStructures(samples, segCount, closed, pierMatrices, materials, physics, roadId);
    }

    // Build Tunnel Vault, Portals & Interior Ceiling Lights
    if (tunnelArchPositions.length > 2) {
      this.buildTunnelStructure(tunnelArchPositions, materials, physics, roadId);
    }

    // Build Instanced Guardrails
    if (railMatrices.length > 0) {
      const railGeo = new THREE.BoxGeometry(0.28, 0.72, 4.15);
      const railMat = new THREE.MeshStandardMaterial({
        color: 0xbec4ca,
        metalness: 0.62,
        roughness: 0.42,
      });
      const inst = new THREE.InstancedMesh(railGeo, railMat, railMatrices.length);
      inst.castShadow = true;
      inst.receiveShadow = true;
      for (let i = 0; i < railMatrices.length; i++) {
        inst.setMatrixAt(i, railMatrices[i]);
      }
      inst.instanceMatrix.needsUpdate = true;
      this.group.add(inst);
    }
  }

  private pushRailSegment(
    out: THREE.Matrix4[],
    s: RoadSamplePoint,
    next: RoadSamplePoint,
    side: -1 | 1,
    offset: number
  ): void {
    const mx = (s.x + next.x) * 0.5 + s.rx * side * offset;
    const my = (s.y + next.y) * 0.5 + 0.45;
    const mz = (s.z + next.z) * 0.5 + s.rz * side * offset;
    const dx = next.x - s.x;
    const dy = next.y - s.y;
    const dz = next.z - s.z;
    const yaw = Math.atan2(dx, dz);
    const pitch = -Math.atan2(dy, Math.hypot(dx, dz) || 1);
    const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(pitch, yaw, 0, 'YXZ'));
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(mx, my, mz),
      q,
      new THREE.Vector3(1, 1, 1)
    );
    out.push(m);
  }

  private buildBridgeStructures(
    samples: RoadSamplePoint[],
    segCount: number,
    closed: boolean,
    pierMatrices: THREE.Matrix4[],
    materials: MaterialLibrary,
    physics: PhysicsManager,
    roadId: string
  ): void {
    // Concrete piers down to lake floor
    const pierGeo = new THREE.BoxGeometry(8.5, 24.0, 2.2);
    const piers = new THREE.InstancedMesh(pierGeo, materials.road.concrete, pierMatrices.length);
    piers.castShadow = true;
    piers.receiveShadow = true;
    for (let i = 0; i < pierMatrices.length; i++) {
      piers.setMatrixAt(i, pierMatrices[i]);
    }
    piers.instanceMatrix.needsUpdate = true;
    this.group.add(piers);

    // Underside bridge box girder + side barrier colliders
    const deckSegs: THREE.Matrix4[] = [];
    const n = samples.length;
    for (let i = 0; i < segCount; i++) {
      const s = samples[i % n];
      if (s.kind !== 'bridge') continue;
      const next = samples[(i + 1) % n];
      const mx = (s.x + next.x) * 0.5;
      const my = (s.y + next.y) * 0.5 - 0.85;
      const mz = (s.z + next.z) * 0.5;
      const yaw = Math.atan2(next.x - s.x, next.z - s.z);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(mx, my, mz),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
        new THREE.Vector3(s.width + 1.4, 1.65, 4.3)
      );
      deckSegs.push(m);

      // Bridge left/right physics safety barriers so SUV can't accidentally clip off the viaduct
      if (i % 2 === 0) {
        const halfW = s.width * 0.5 + 0.55;
        physics.addStaticBox(
          `bridge_rail_${roadId}`,
          mx - s.rx * halfW,
          s.y + 0.6,
          mz - s.rz * halfW,
          0.35,
          0.7,
          4.2,
          yaw
        );
        physics.addStaticBox(
          `bridge_rail_${roadId}`,
          mx + s.rx * halfW,
          s.y + 0.6,
          mz + s.rz * halfW,
          0.35,
          0.7,
          4.2,
          yaw
        );
      }
    }

    if (deckSegs.length > 0) {
      const deckGeo = new THREE.BoxGeometry(1, 1, 1);
      const deckInst = new THREE.InstancedMesh(deckGeo, materials.road.concrete, deckSegs.length);
      deckInst.castShadow = true;
      deckInst.receiveShadow = true;
      for (let i = 0; i < deckSegs.length; i++) {
        deckInst.setMatrixAt(i, deckSegs[i]);
      }
      deckInst.instanceMatrix.needsUpdate = true;
      this.group.add(deckInst);
    }
  }

  private buildTunnelStructure(
    tunnelSamples: RoadSamplePoint[],
    materials: MaterialLibrary,
    physics: PhysicsManager,
    roadId: string
  ): void {
    // Vaulted arch cross-section extruded along tunnel path
    const archSegments = 10;
    const tunnelRadius = 8.4;
    const positions: number[] = [];
    const indices: number[] = [];

    for (let i = 0; i < tunnelSamples.length; i++) {
      const s = tunnelSamples[i];
      for (let a = 0; a <= archSegments; a++) {
        const angle = (a / archSegments) * Math.PI; // 0 (right) -> PI (left)
        const lateral = Math.cos(angle) * tunnelRadius;
        const height = Math.sin(angle) * 7.2 + 0.2;
        positions.push(s.x + s.rx * lateral, s.y + height, s.z + s.rz * lateral);
      }

      if (i < tunnelSamples.length - 1) {
        const rowA = i * (archSegments + 1);
        const rowB = (i + 1) * (archSegments + 1);
        for (let a = 0; a < archSegments; a++) {
          // Double-sided tunnel shell (inner & outer visibility)
          indices.push(rowA + a, rowA + a + 1, rowB + a);
          indices.push(rowA + a + 1, rowB + a + 1, rowB + a);
        }

        // Sidewall physics colliders inside tunnel
        if (i % 3 === 0) {
          const next = tunnelSamples[i + 1];
          const yaw = Math.atan2(next.x - s.x, next.z - s.z);
          const halfW = s.width * 0.5 + 0.9;
          physics.addStaticBox(`tunnel_${roadId}`, s.x - s.rx * halfW, s.y + 3.0, s.z - s.rz * halfW, 0.5, 3.2, 6.2, yaw);
          physics.addStaticBox(`tunnel_${roadId}`, s.x + s.rx * halfW, s.y + 3.0, s.z + s.rz * halfW, 0.5, 3.2, 6.2, yaw);
        }
      }
    }

    const vaultGeo = new THREE.BufferGeometry();
    vaultGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    vaultGeo.setIndex(indices);
    vaultGeo.computeVertexNormals();

    const vaultMat = materials.road.tunnelRock.clone();
    vaultMat.side = THREE.DoubleSide;
    const vaultMesh = new THREE.Mesh(vaultGeo, vaultMat);
    vaultMesh.receiveShadow = true;
    vaultMesh.castShadow = true;
    this.group.add(vaultMesh);

    // Concrete portals at start and end of tunnel
    const portalEnds = [tunnelSamples[0], tunnelSamples[tunnelSamples.length - 1]];
    for (const p of portalEnds) {
      const yaw = Math.atan2(p.tx, p.tz);
      const portal = new THREE.Group();
      portal.position.set(p.x, p.y, p.z);
      portal.rotation.y = yaw;

      const leftPillar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 9.5, 3.6), materials.road.concrete);
      leftPillar.position.set(-8.6, 4.75, 0);
      leftPillar.castShadow = true;
      portal.add(leftPillar);

      const rightPillar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 9.5, 3.6), materials.road.concrete);
      rightPillar.position.set(8.6, 4.75, 0);
      rightPillar.castShadow = true;
      portal.add(rightPillar);

      const lintel = new THREE.Mesh(new THREE.BoxGeometry(20.0, 2.8, 4.2), materials.road.concrete);
      lintel.position.set(0, 8.6, 0);
      lintel.castShadow = true;
      portal.add(lintel);

      this.group.add(portal);
    }

    // Warm sodium/LED ceiling lights inside the tunnel
    const lightGeo = new THREE.BoxGeometry(2.4, 0.16, 0.55);
    const lightCount = Math.floor(tunnelSamples.length / 4);
    if (lightCount > 0) {
      const lightInst = new THREE.InstancedMesh(lightGeo, this.tunnelLights, lightCount);
      let idx = 0;
      for (let i = 2; i < tunnelSamples.length - 2 && idx < lightCount; i += 4) {
        const s = tunnelSamples[i];
        const yaw = Math.atan2(s.tx, s.tz);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(s.x, s.y + 6.9, s.z),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw),
          new THREE.Vector3(1, 1, 1)
        );
        lightInst.setMatrixAt(idx++, m);
      }
      lightInst.count = idx;
      lightInst.instanceMatrix.needsUpdate = true;
      this.group.add(lightInst);
    }
  }

  private buildPavedPads(materials: MaterialLibrary, _physics: PhysicsManager): void {
    const pads = [
      { cx: 115, cz: 16, w: 52, d: 32, y: 7.56 },     // Basecamp Fuel Outpost gravel yard
      { cx: -120, cz: -820, w: 48, d: 38, y: 123.96 }, // Alpine Summit Overlook gravel pad
    ];

    const padMat = new THREE.MeshStandardMaterial({
      map: materials.road.dirtTrail.map,
      color: 0x6f685c,
      roughness: 0.96,
      metalness: 0.02,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    });

    for (const p of pads) {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(p.w, 0.24, p.d), padMat);
      mesh.position.set(p.cx, p.y - 0.14, p.cz);
      mesh.receiveShadow = true;
      this.group.add(mesh);
    }
  }
}
