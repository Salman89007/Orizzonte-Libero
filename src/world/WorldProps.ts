import * as THREE from 'three';
import { PhysicsManager } from '../physics/PhysicsManager';
import { AssetManager } from '../core/AssetManager';

export interface PropAssetSet {
  pineTreeGeo: THREE.BufferGeometry;
  pineTrunkGeo: THREE.BufferGeometry;
  cypressGeo: THREE.BufferGeometry;
  rockGeo: THREE.BufferGeometry;
  lampPoleGeo: THREE.BufferGeometry;
  lampHeadGeo: THREE.BufferGeometry;
  signPostGeo: THREE.BufferGeometry;
  signBoardGeo: THREE.BufferGeometry;
  pineFoliageMat: THREE.MeshStandardMaterial;
  cypressFoliageMat: THREE.MeshStandardMaterial;
  trunkMat: THREE.MeshStandardMaterial;
  rockMat: THREE.MeshStandardMaterial;
  lampPoleMat: THREE.MeshStandardMaterial;
  lampGlowMat: THREE.MeshStandardMaterial;
  signMetalMat: THREE.MeshStandardMaterial;
  signBoardMat: THREE.MeshStandardMaterial;
  // Optional Colab Blender GLB templates loaded asynchronously
  glbTemplates: Map<string, THREE.Group>;
}

/**
 * Shared prop geometry & material catalog + landmark architecture builders
 * (Fuel Stations, Urban Centro Orizzonte Buildings, Residential Villas, Streetlamps, Signs).
 * Uses InstancedMesh-ready geometries and can hot-upgrade with Colab Blender GLBs.
 */
export class WorldPropFactory {
  public readonly assets: PropAssetSet;

  constructor() {
    this.assets = this.createSharedAssets();
  }

  async loadColabWorldGLBs(assetManager: AssetManager): Promise<void> {
    const manifest: [string, string][] = [
      ['pine_tree', './assets/world/pine_tree.glb'],
      ['cypress_tree', './assets/world/cypress_tree.glb'],
      ['villa', './assets/world/villa.glb'],
    ];

    await Promise.allSettled(
      manifest.map(async ([key, url]) => {
        try {
          const gltf = await assetManager.loadGLB(url);
          this.assets.glbTemplates.set(key, gltf.scene);
          // Upgrade shared instanced foliage geometries with Blender-sculpted meshes
          gltf.scene.traverse((obj) => {
            if (!(obj as THREE.Mesh).isMesh) return;
            const mesh = obj as THREE.Mesh;
            const n = mesh.name.toLowerCase();
            if (key === 'pine_tree' && n.includes('foliage')) {
              this.assets.pineTreeGeo.dispose();
              this.assets.pineTreeGeo = mesh.geometry.clone();
            } else if (key === 'pine_tree' && n.includes('trunk')) {
              this.assets.pineTrunkGeo.dispose();
              this.assets.pineTrunkGeo = mesh.geometry.clone();
            } else if (key === 'cypress_tree' && n.includes('crown')) {
              this.assets.cypressGeo.dispose();
              this.assets.cypressGeo = mesh.geometry.clone();
            }
          });
        } catch (err) {
          console.warn(`[WorldPropFactory] Could not load ${url}:`, err);
        }
      })
    );
  }

  setNightMode(isNight: boolean): void {
    this.assets.lampGlowMat.emissiveIntensity = isNight ? 4.5 : 0.2;
  }

  private createSharedAssets(): PropAssetSet {
    // Layered Alpine Pine silhouette (3 stacked tapered tiers merged cleanly)
    const pineFoliage = this.createLayeredPineGeo();
    const pineTrunk = new THREE.CylinderGeometry(0.18, 0.34, 4.2, 6);
    pineTrunk.translate(0, 2.1, 0);

    // Tall Mediterranean Cypress silhouette
    const cypress = new THREE.ConeGeometry(1.15, 11.5, 7);
    cypress.translate(0, 6.2, 0);

    // Faceted Alpine limestone boulder
    const rock = new THREE.DodecahedronGeometry(1.4, 1);
    const pos = rock.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const s = 0.82 + 0.32 * Math.sin(vx * 3.1 + vz * 2.7);
      pos.setXYZ(i, vx * s, vy * s * 0.72, vz * s);
    }
    rock.computeVertexNormals();

    // Streetlamp pole & fixture
    const lampPole = new THREE.CylinderGeometry(0.08, 0.14, 7.8, 6);
    lampPole.translate(0, 3.9, 0);

    const lampHead = new THREE.BoxGeometry(0.95, 0.18, 0.42);
    lampHead.translate(0.55, 7.75, 0);

    // Road sign post & board
    const signPost = new THREE.CylinderGeometry(0.045, 0.05, 2.9, 6);
    signPost.translate(0, 1.45, 0);

    const signBoard = new THREE.BoxGeometry(0.92, 0.92, 0.06);
    signBoard.translate(0, 2.68, 0);

    // Crisp painted Alpine European Highway Direction / Speed Road Sign texture!
    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 256;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = '#144c8a';
    sctx.fillRect(0, 0, 256, 256);
    sctx.strokeStyle = '#ffffff';
    sctx.lineWidth = 10;
    sctx.strokeRect(12, 12, 232, 232);
    sctx.fillStyle = '#ffffff';
    sctx.font = '700 34px Inter, sans-serif';
    sctx.textAlign = 'center';
    sctx.fillText('ORIZZONTE', 128, 86);
    sctx.font = '700 28px Inter, sans-serif';
    sctx.fillText('PASSO ↑', 128, 144);
    sctx.fillStyle = '#f2c94c';
    sctx.font = '700 38px Inter, sans-serif';
    sctx.fillText('80 km/h', 128, 206);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;

    return {
      pineTreeGeo: pineFoliage,
      pineTrunkGeo: pineTrunk,
      cypressGeo: cypress,
      rockGeo: rock,
      lampPoleGeo: lampPole,
      lampHeadGeo: lampHead,
      signPostGeo: signPost,
      signBoardGeo: signBoard,

      pineFoliageMat: new THREE.MeshStandardMaterial({
        color: 0x2a452c,
        roughness: 0.92,
        metalness: 0.02,
      }),
      cypressFoliageMat: new THREE.MeshStandardMaterial({
        color: 0x263f27,
        roughness: 0.9,
        metalness: 0.02,
      }),
      trunkMat: new THREE.MeshStandardMaterial({
        color: 0x4d3a2b,
        roughness: 0.95,
      }),
      rockMat: new THREE.MeshStandardMaterial({
        color: 0x6f7377,
        roughness: 0.92,
        metalness: 0.04,
      }),
      lampPoleMat: new THREE.MeshStandardMaterial({
        color: 0x3b4047,
        metalness: 0.72,
        roughness: 0.36,
      }),
      lampGlowMat: new THREE.MeshStandardMaterial({
        color: 0xfff0d4,
        emissive: 0xffc978,
        emissiveIntensity: 0.25,
        roughness: 0.2,
      }),
      signMetalMat: new THREE.MeshStandardMaterial({
        color: 0x8e959c,
        metalness: 0.75,
        roughness: 0.35,
      }),
      signBoardMat: new THREE.MeshStandardMaterial({
        map: signTex,
        roughness: 0.36,
        metalness: 0.12,
      }),
      glbTemplates: new Map(),
    };
  }

  private createLayeredPineGeo(): THREE.BufferGeometry {
    // Merge 3 overlapping cones into one draw-call friendly pine foliage geometry
    const tiers = [
      { r: 2.65, h: 4.6, y: 4.5 },
      { r: 2.05, h: 4.2, y: 7.2 },
      { r: 1.32, h: 3.6, y: 9.7 },
    ];
    const positions: number[] = [];
    const normals: number[] = [];
    const indices: number[] = [];
    let offset = 0;

    for (const t of tiers) {
      const c = new THREE.ConeGeometry(t.r, t.h, 7, 1);
      c.translate(0, t.y, 0);
      const p = c.attributes.position;
      const n = c.attributes.normal;
      for (let i = 0; i < p.count; i++) {
        positions.push(p.getX(i), p.getY(i), p.getZ(i));
        normals.push(n.getX(i), n.getY(i), n.getZ(i));
      }
      const idx = c.getIndex();
      if (idx) {
        for (let i = 0; i < idx.count; i++) {
          indices.push(idx.getX(i) + offset);
        }
      }
      offset += p.count;
      c.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    merged.setIndex(indices);
    return merged;
  }

  /**
   * Builds a detailed architectural Fuel & EV Super-Station (canopy, columns, pump islands, store, signs, colliders).
   */
  buildFuelStation(
    x: number,
    y: number,
    z: number,
    yaw: number,
    physics: PhysicsManager,
    groupKey: string
  ): THREE.Group {
    const root = new THREE.Group();
    root.position.set(x, y, z);
    root.rotation.y = yaw;

    const canopyMat = new THREE.MeshStandardMaterial({ color: 0xe6e8ec, roughness: 0.35, metalness: 0.25 });
    const accentMat = new THREE.MeshStandardMaterial({
      color: 0xd99b26,
      emissive: 0xd99b26,
      emissiveIntensity: 0.35,
      roughness: 0.25,
    });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x262a30, metalness: 0.72, roughness: 0.35 });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: 0x1e3444,
      roughness: 0.1,
      metalness: 0.15,
      clearcoat: 1.0,
    });
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd4cfc7, roughness: 0.85 });

    // Overhead illuminated canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(20, 0.9, 11.5), canopyMat);
    canopy.position.set(0, 5.4, 2.0);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    root.add(canopy);

    // Warm gold brand trim fascia around canopy
    const trim = new THREE.Mesh(new THREE.BoxGeometry(20.2, 0.34, 11.7), accentMat);
    trim.position.set(0, 5.75, 2.0);
    root.add(trim);

    // Canopy underside LED panels
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0xfff5e0,
      emissiveIntensity: 2.2,
    });
    for (const lx of [-6, 0, 6]) {
      const led = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.4), ledMat);
      led.rotation.x = Math.PI / 2;
      led.position.set(lx, 4.93, 2.0);
      root.add(led);
    }

    // 4 Canopy support columns & pump islands (drive-through lanes clear between them!)
    for (const px of [-6.2, 6.2]) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.65, 5.1, 0.65), darkMetal);
      col.position.set(px, 2.55, 2.0);
      col.castShadow = true;
      root.add(col);

      const island = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.22, 4.4), stoneMat);
      island.position.set(px, 0.11, 2.0);
      root.add(island);

      // Fuel dispenser housing
      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.9, 1.85, 0.65), darkMetal);
      pump.position.set(px, 1.15, 0.6);
      pump.castShadow = true;
      root.add(pump);

      const pumpScreen = new THREE.Mesh(new THREE.PlaneGeometry(0.55, 0.32), accentMat);
      pumpScreen.position.set(px, 1.55, 0.94);
      root.add(pumpScreen);

      // Register world-space static collider for each pump island
      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      const wx = x + px * cos + 2.0 * sin;
      const wz = z - px * sin + 2.0 * cos;
      physics.addStaticBox(groupKey, wx, y + 1.5, wz, 0.85, 1.6, 2.2, yaw);
    }

    // Modern Convenience Store & Espresso Bar behind canopy
    const store = new THREE.Mesh(new THREE.BoxGeometry(16.5, 4.4, 7.2), stoneMat);
    store.position.set(0, 2.2, -9.2);
    store.castShadow = true;
    store.receiveShadow = true;
    root.add(store);

    const storeRoof = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.45, 8.2), darkMetal);
    storeRoof.position.set(0, 4.55, -9.2);
    root.add(storeRoof);

    const storeGlass = new THREE.Mesh(new THREE.BoxGeometry(13.5, 3.0, 0.18), glassMat);
    storeGlass.position.set(0, 1.9, -5.58);
    root.add(storeGlass);

    // Tall roadside price totem pylon
    const pylon = new THREE.Mesh(new THREE.BoxGeometry(1.9, 8.2, 0.65), darkMetal);
    pylon.position.set(13.5, 4.1, 6.5);
    pylon.castShadow = true;
    root.add(pylon);

    const pylonSign = new THREE.Mesh(new THREE.BoxGeometry(1.65, 2.6, 0.72), accentMat);
    pylonSign.position.set(13.5, 6.4, 6.5);
    root.add(pylonSign);

    // Collider for store building
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    physics.addStaticBox(
      groupKey,
      x + (-9.2) * sin,
      y + 2.3,
      z + (-9.2) * cos,
      8.4,
      2.4,
      3.8,
      yaw
    );

    return root;
  }

  /**
   * Builds a detailed multi-story Italian-Alpine town building or hillside residential villa.
   */
  buildDetailedBuilding(
    kind: 'town' | 'villa' | 'showroom',
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw: number,
    paletteIdx: number,
    physics: PhysicsManager,
    groupKey: string
  ): THREE.Group {
    const group = new THREE.Group();
    group.position.set(x, y, z);
    group.rotation.y = yaw;

    // Use Colab Blender-modeled Italian Hillside Villa GLB when loaded!
    const villaTemplate = kind === 'villa' ? this.assets.glbTemplates.get('villa') : undefined;
    if (villaTemplate) {
      const clone = villaTemplate.clone(true);
      const scaleX = w / 11.2;
      const scaleZ = d / 9.2;
      const scaleY = h / 7.5;
      clone.scale.set(scaleX, scaleY, scaleZ);
      clone.traverse((obj) => {
        if ((obj as THREE.Mesh).isMesh) {
          obj.castShadow = true;
          obj.receiveShadow = true;
        }
      });
      group.add(clone);
      physics.addStaticBox(groupKey, x, y + h * 0.5, z, w * 0.5, h * 0.5 + 1.0, d * 0.5, yaw);
      return group;
    }

    const wallColors =
      kind === 'showroom'
        ? [0x232830]
        : kind === 'villa'
          ? [0xdfd5c5, 0xd8c3a5, 0xcfc7bb, 0xe4ddd2]
          : [0xd4cab8, 0xc8bca8, 0xbfaea0, 0xd9d2c5, 0xb8afa2];
    const wallHex = wallColors[paletteIdx % wallColors.length];

    const wallMat = new THREE.MeshStandardMaterial({ color: wallHex, roughness: 0.86, metalness: 0.04 });
    const trimMat = new THREE.MeshStandardMaterial({ color: 0x8d8880, roughness: 0.82 });
    const roofMat = new THREE.MeshStandardMaterial({
      color: kind === 'villa' ? 0x8f4e37 : kind === 'showroom' ? 0x1d2026 : 0x5c4b42,
      roughness: 0.82,
    });
    const glassMat = new THREE.MeshPhysicalMaterial({
      color: kind === 'showroom' ? 0x264155 : 0x1d2e3d,
      roughness: 0.12,
      metalness: 0.25,
      clearcoat: 1.0,
    });

    // Main structure sunk slightly (-1.5m) into ground so sloped hillsides never expose floating corners!
    const baseDepth = 2.0;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h + baseDepth, d), wallMat);
    body.position.y = (h - baseDepth) * 0.5;
    body.castShadow = true;
    body.receiveShadow = true;
    group.add(body);

    // Stone ground-floor plinth
    const plinth = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, 2.2, d + 0.24), trimMat);
    plinth.position.y = 0.8;
    group.add(plinth);

    // Roof (terracotta pitched roof for villas, cornice + mansard for town buildings)
    if (kind === 'villa') {
      const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(w, d) * 0.76, 3.2, 4), roofMat);
      roof.rotation.y = Math.PI / 4;
      roof.scale.set(w / Math.max(w, d), 1, d / Math.max(w, d));
      roof.position.y = h + 1.55;
      roof.castShadow = true;
      group.add(roof);
    } else {
      const cornice = new THREE.Mesh(new THREE.BoxGeometry(w + 0.65, 0.55, d + 0.65), trimMat);
      cornice.position.y = h + 0.2;
      group.add(cornice);
      const roofCap = new THREE.Mesh(new THREE.BoxGeometry(w - 0.8, 0.9, d - 0.8), roofMat);
      roofCap.position.y = h + 0.7;
      group.add(roofCap);
    }

    // Recessed glass window bands on front & back facades
    const floors = Math.max(1, Math.floor((h - 1.4) / 3.3));
    for (let f = 0; f < floors; f++) {
      const fy = 2.3 + f * 3.2;
      if (fy > h - 1.1) break;
      const winH = kind === 'showroom' && f === 0 ? 3.2 : 1.55;
      const winW = w * 0.78;

      const frontWin = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.14), glassMat);
      frontWin.position.set(0, fy, d * 0.5 + 0.02);
      group.add(frontWin);

      const backWin = new THREE.Mesh(new THREE.BoxGeometry(winW, winH, 0.14), glassMat);
      backWin.position.set(0, fy, -d * 0.5 - 0.02);
      group.add(backWin);

      // Horizontal floor ledge
      const ledge = new THREE.Mesh(new THREE.BoxGeometry(w + 0.22, 0.18, d + 0.22), trimMat);
      ledge.position.set(0, fy - winH * 0.52, 0);
      group.add(ledge);
    }

    // Register Rapier collider
    physics.addStaticBox(groupKey, x, y + h * 0.5, z, w * 0.5, h * 0.5 + 1.0, d * 0.5, yaw);
    return group;
  }
}
