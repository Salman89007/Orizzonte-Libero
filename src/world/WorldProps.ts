import * as THREE from 'three';
import { PhysicsManager } from '../physics/PhysicsManager';
import { AssetManager } from '../core/AssetManager';

export interface PropAssetSet {
  pineTreeGeo: THREE.BufferGeometry;
  pineTrunkGeo: THREE.BufferGeometry;
  cypressGeo: THREE.BufferGeometry;
  rockGeo: THREE.BufferGeometry;
  grassGeo: THREE.BufferGeometry;
  lampPoleGeo: THREE.BufferGeometry;
  lampHeadGeo: THREE.BufferGeometry;
  signPostGeo: THREE.BufferGeometry;
  signBoardGeo: THREE.BufferGeometry;
  pineFoliageMat: THREE.MeshStandardMaterial;
  cypressFoliageMat: THREE.MeshStandardMaterial;
  trunkMat: THREE.MeshStandardMaterial;
  rockMat: THREE.MeshStandardMaterial;
  grassMat: THREE.MeshStandardMaterial;
  lampPoleMat: THREE.MeshStandardMaterial;
  lampGlowMat: THREE.MeshStandardMaterial;
  signMetalMat: THREE.MeshStandardMaterial;
  signBoardMat: THREE.MeshStandardMaterial;
  glbTemplates: Map<string, THREE.Group>;
}

/**
 * High-craft Alpine Off-Road prop & architectural chalet factory:
 * - Multi-tier irregular drooping Alpine Spruce trees with vertex-AO needle darkening
 * - Swaying instanced Alpine grass tufts driven by a lightweight wind vertex shader
 * - Stratified craggy Dolomites limestone boulders
 * - Proper architectural timber-and-stone chalets with deep foundations, overhanging
 *   A-frame eaves, timber balcony railings, and mullioned multi-pane lit windows
 */
export class WorldPropFactory {
  public readonly assets: PropAssetSet;
  private windTimeUniform = { value: 0 };

  constructor() {
    this.assets = this.createSharedAssets();
  }

  updateWind(timeSec: number): void {
    this.windTimeUniform.value = timeSec;
  }

  async loadColabWorldGLBs(assetManager: AssetManager): Promise<void> {
    // Keep our new vertex-AO 6-tier spruce silhouette unless GLB is richer; still cache templates
    const manifest: [string, string][] = [
      ['pine_tree', './assets/world/pine_tree.glb'],
      ['cypress_tree', './assets/world/cypress_tree.glb'],
    ];

    await Promise.allSettled(
      manifest.map(async ([key, url]) => {
        try {
          const gltf = await assetManager.loadGLB(url);
          this.assets.glbTemplates.set(key, gltf.scene);
        } catch (err) {
          console.warn(`[WorldPropFactory] Could not load ${url}:`, err);
        }
      })
    );
  }

  setNightMode(isNight: boolean): void {
    this.assets.lampGlowMat.emissiveIntensity = isNight ? 4.5 : 0.2;
  }

  private createBarkTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 128;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#38291d';
    ctx.fillRect(0, 0, 128, 256);
    for (let x = 0; x < 128; x += 3) {
      const shade = 38 + Math.floor(Math.sin(x * 0.55) * 14);
      ctx.fillStyle = `rgb(${shade + 14}, ${shade + 4}, ${shade - 8})`;
      ctx.fillRect(x, 0, 2, 256);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createRockTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    const img = ctx.createImageData(256, 256);
    const d = img.data;
    let seed = 8831;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < 256; y++) {
      const strata = Math.sin(y * 0.16) * 18 + Math.cos(y * 0.37) * 9;
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const g = (rand() - 0.5) * 38;
        const v = Math.max(48, Math.min(138, 86 + strata + g));
        d[i] = v;
        d[i + 1] = v * 0.96;
        d[i + 2] = v * 0.90;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createTimberTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 256;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#4e331f';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 20) {
      const shade = 64 + ((y * 13) % 22);
      ctx.fillStyle = `rgb(${shade + 22}, ${shade}, ${shade - 22})`;
      ctx.fillRect(0, y, 256, 18);
      ctx.fillStyle = '#24170e';
      ctx.fillRect(0, y + 18, 256, 2);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    return tex;
  }

  private createMullionWindowTexture(): THREE.CanvasTexture {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    // Warm cozy interior lodge glow
    const grad = ctx.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, '#ffd89a');
    grad.addColorStop(0.65, '#c98842');
    grad.addColorStop(1, '#5d391b');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, 256, 128);

    // Subtle interior curtains & beam silhouettes
    ctx.fillStyle = 'rgba(42, 24, 14, 0.55)';
    ctx.fillRect(0, 0, 28, 128);
    ctx.fillRect(228, 0, 28, 128);

    // Crisp dark timber mullions
    ctx.fillStyle = '#291c12';
    ctx.fillRect(0, 0, 256, 10);
    ctx.fillRect(0, 118, 256, 10);
    ctx.fillRect(0, 58, 256, 8);
    for (const x of [0, 62, 124, 186, 246]) {
      ctx.fillRect(x, 0, 10, 128);
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  /**
   * 6-tier jagged, drooping Alpine Spruce canopy with inner-branch AO & sunlit tip shading.
   */
  private createSculptedSpruceGeo(): THREE.BufferGeometry {
    const tiers = [
      { r: 3.1, h: 3.1, y: 3.4, rot: 0.0, segs: 11 },
      { r: 2.65, h: 2.9, y: 5.0, rot: 0.5, segs: 11 },
      { r: 2.25, h: 2.8, y: 6.5, rot: 1.1, segs: 10 },
      { r: 1.80, h: 2.6, y: 8.0, rot: 0.3, segs: 10 },
      { r: 1.32, h: 2.4, y: 9.4, rot: 0.8, segs: 9 },
      { r: 0.78, h: 2.3, y: 10.8, rot: 0.1, segs: 8 },
    ];
    const positions: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    let offset = 0;

    for (let ti = 0; ti < tiers.length; ti++) {
      const t = tiers[ti];
      const c = new THREE.ConeGeometry(t.r, t.h, t.segs, 2);
      const p = c.attributes.position;
      for (let i = 0; i < p.count; i++) {
        let vx = p.getX(i);
        let vy = p.getY(i);
        let vz = p.getZ(i);
        const ang = Math.atan2(vz, vx);
        const rad = Math.hypot(vx, vz);
        // Sculpt drooping serrated bough tips around circumference
        const jagg = 0.72 + 0.34 * Math.sin(ang * 5.0 + t.rot * 4.0) + 0.16 * Math.cos(ang * 3.0);
        if (rad > 0.05) {
          vx *= jagg;
          vz *= jagg;
          vy -= (rad / t.r) * 0.42 * (0.6 + 0.4 * Math.sin(ang * 5.0 + ti));
        }
        positions.push(vx, vy + t.y, vz);

        // Vertex AO: dark deep pine near trunk/bottom of tier, richer sunlit olive at upper tips
        const heightNorm = Math.max(0, Math.min(1, (vy + t.h * 0.5) / t.h));
        const tierLift = ti / (tiers.length - 1);
        const ao = 0.42 + heightNorm * 0.38 + tierLift * 0.28 + (rad > t.r * 0.65 ? 0.14 : -0.10);
        colors.push(ao * 0.85, ao * 1.0, ao * 0.76);
      }
      const idx = c.getIndex();
      if (idx) {
        for (let i = 0; i < idx.count; i++) indices.push(idx.getX(i) + offset);
      }
      offset += p.count;
      c.dispose();
    }

    const merged = new THREE.BufferGeometry();
    merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    merged.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    merged.setIndex(indices);
    merged.computeVertexNormals();
    return merged;
  }

  /**
   * Tall Mediterranean/Alpine Cypress with sculpted organic crown tapering & vertical AO.
   */
  private createSculptedCypressGeo(): THREE.BufferGeometry {
    const g = new THREE.CylinderGeometry(0.18, 1.08, 11.4, 9, 6);
    g.translate(0, 6.2, 0);
    const p = g.attributes.position;
    const colors = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      let vx = p.getX(i);
      const vy = p.getY(i);
      let vz = p.getZ(i);
      const t = Math.max(0, Math.min(1, (vy - 0.5) / 11.4));
      // Natural teardrop flame bulge around mid-low height
      const bulge = Math.sin(Math.pow(t, 0.72) * Math.PI) * 1.18 + 0.25;
      const ang = Math.atan2(vz, vx);
      const ripple = 0.88 + 0.16 * Math.sin(ang * 4.0 + vy * 1.1);
      vx *= bulge * ripple;
      vz *= bulge * ripple;
      p.setXYZ(i, vx, vy, vz);

      const ao = 0.48 + t * 0.55;
      colors[i * 3] = ao * 0.84;
      colors[i * 3 + 1] = ao * 1.0;
      colors[i * 3 + 2] = ao * 0.76;
    }
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.computeVertexNormals();
    return g;
  }

  /**
   * Crossed curved grass-blade tuft (single instanced draw call adds rich depth & wind motion!).
   */
  private createGrassTuftGeo(): THREE.BufferGeometry {
    const positions: number[] = [];
    const normals: number[] = [];
    const colors: number[] = [];
    const indices: number[] = [];
    let offset = 0;

    for (let b = 0; b < 5; b++) {
      const ang = (b / 5) * Math.PI * 2 + 0.2;
      const w = 0.16;
      const h = 0.62 + (b % 2) * 0.18;
      const lean = 0.22;
      const cx = Math.cos(ang);
      const sz = Math.sin(ang);
      const rx = -sz;
      const rz = cx;
      const ox = cx * 0.12;
      const oz = sz * 0.12;

      positions.push(
        ox - rx * w, 0, oz - rz * w,
        ox + rx * w, 0, oz + rz * w,
        ox + cx * lean - rx * w * 0.5, h * 0.55, oz + sz * lean - rz * w * 0.5,
        ox + cx * lean + rx * w * 0.5, h * 0.55, oz + sz * lean + rz * w * 0.5,
        ox + cx * lean * 2.1, h, oz + sz * lean * 2.1
      );
      for (let k = 0; k < 5; k++) normals.push(0, 1, 0);
      // Dark earthy root -> warm golden-green sunlit blade tip
      colors.push(
        0.10, 0.14, 0.06,
        0.10, 0.14, 0.06,
        0.22, 0.30, 0.11,
        0.22, 0.30, 0.11,
        0.38, 0.42, 0.16
      );
      indices.push(
        offset, offset + 1, offset + 2,
        offset + 1, offset + 3, offset + 2,
        offset + 2, offset + 3, offset + 4
      );
      offset += 5;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    geo.setIndex(indices);
    return geo;
  }

  private createSharedAssets(): PropAssetSet {
    const pineFoliage = this.createSculptedSpruceGeo();
    const pineTrunk = new THREE.CylinderGeometry(0.16, 0.36, 4.6, 8);
    pineTrunk.translate(0, 2.1, 0);

    const cypress = this.createSculptedCypressGeo();
    const grassGeo = this.createGrassTuftGeo();

    // Jagged stratified Dolomites boulder
    const rock = new THREE.IcosahedronGeometry(1.42, 2);
    const pos = rock.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const vx = pos.getX(i);
      const vy = pos.getY(i);
      const vz = pos.getZ(i);
      const f1 = Math.sin(vx * 2.4 + vz * 1.9) * 0.22;
      const f2 = Math.cos(vy * 3.8 - vx * 2.1) * 0.14;
      const s = 0.88 + f1 + f2;
      // Flatten underside & facet rock strata
      const py = vy < -0.2 ? vy * 0.65 : vy * s * 0.78;
      pos.setXYZ(i, vx * s, py, vz * s);
    }
    rock.computeVertexNormals();

    const lampPole = new THREE.CylinderGeometry(0.08, 0.14, 7.6, 6);
    lampPole.translate(0, 3.8, 0);
    const lampHead = new THREE.BoxGeometry(0.95, 0.18, 0.42);
    lampHead.translate(0.55, 7.55, 0);

    const signPost = new THREE.CylinderGeometry(0.06, 0.07, 2.9, 6);
    signPost.translate(0, 1.45, 0);
    const signBoard = new THREE.BoxGeometry(1.05, 0.75, 0.07);
    signBoard.translate(0, 2.68, 0);

    const signCanvas = document.createElement('canvas');
    signCanvas.width = 256;
    signCanvas.height = 192;
    const sctx = signCanvas.getContext('2d')!;
    sctx.fillStyle = '#3d2a18';
    sctx.fillRect(0, 0, 256, 192);
    sctx.strokeStyle = '#d4a66a';
    sctx.lineWidth = 8;
    sctx.strokeRect(10, 10, 236, 172);
    sctx.fillStyle = '#f5f2eb';
    sctx.font = '700 28px Inter, sans-serif';
    sctx.textAlign = 'center';
    sctx.fillText('PASSO AQUILE', 128, 72);
    sctx.fillStyle = '#f2c94c';
    sctx.font = '700 32px Inter, sans-serif';
    sctx.fillText('4WD TRAIL ▲', 128, 134);
    const signTex = new THREE.CanvasTexture(signCanvas);
    signTex.colorSpace = THREE.SRGBColorSpace;

    const barkTex = this.createBarkTexture();
    const rockTex = this.createRockTexture();

    const grassMat = new THREE.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.92,
      metalness: 0.0,
      envMapIntensity: 0.18,
      side: THREE.DoubleSide,
    });
    grassMat.onBeforeCompile = (shader) => {
      shader.uniforms.uWindTime = this.windTimeUniform;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform float uWindTime;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
           vec4 instWp = modelMatrix * instanceMatrix * vec4(transformed, 1.0);
           float sway = sin(uWindTime * 1.9 + instWp.x * 0.45 + instWp.z * 0.38) * 0.16;
           transformed.x += sway * smoothstep(0.1, 0.7, position.y);`
        );
    };

    return {
      pineTreeGeo: pineFoliage,
      pineTrunkGeo: pineTrunk,
      cypressGeo: cypress,
      rockGeo: rock,
      grassGeo,
      lampPoleGeo: lampPole,
      lampHeadGeo: lampHead,
      signPostGeo: signPost,
      signBoardGeo: signBoard,

      pineFoliageMat: new THREE.MeshStandardMaterial({
        color: 0x3b5834,
        vertexColors: true,
        roughness: 0.92,
        metalness: 0.0,
        envMapIntensity: 0.18,
      }),
      cypressFoliageMat: new THREE.MeshStandardMaterial({
        color: 0x344e2e,
        vertexColors: true,
        roughness: 0.90,
        metalness: 0.0,
        envMapIntensity: 0.18,
      }),
      trunkMat: new THREE.MeshStandardMaterial({
        map: barkTex,
        roughness: 0.96,
        envMapIntensity: 0.14,
      }),
      rockMat: new THREE.MeshStandardMaterial({
        map: rockTex,
        roughness: 0.94,
        metalness: 0.02,
        envMapIntensity: 0.2,
      }),
      grassMat,
      lampPoleMat: new THREE.MeshStandardMaterial({
        color: 0x2e2b27,
        metalness: 0.5,
        roughness: 0.52,
      }),
      lampGlowMat: new THREE.MeshStandardMaterial({
        color: 0xfff0d4,
        emissive: 0xffc978,
        emissiveIntensity: 0.25,
        roughness: 0.2,
      }),
      signMetalMat: new THREE.MeshStandardMaterial({
        map: barkTex,
        roughness: 0.9,
      }),
      signBoardMat: new THREE.MeshStandardMaterial({
        map: signTex,
        roughness: 0.72,
      }),
      glbTemplates: new Map(),
    };
  }

  /**
   * Architectural Dolomites Timber & Stone Fuel Outpost with deep stone foundation & mullioned cabin windows.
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

    const timberMat = new THREE.MeshStandardMaterial({ map: this.createTimberTexture(), roughness: 0.88, envMapIntensity: 0.2 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: this.createRockTexture(), roughness: 0.94, envMapIntensity: 0.2 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x26292e, metalness: 0.45, roughness: 0.56, envMapIntensity: 0.35 });
    const winMat = new THREE.MeshStandardMaterial({
      map: this.createMullionWindowTexture(),
      emissiveMap: this.createMullionWindowTexture(),
      emissive: 0xffb35c,
      emissiveIntensity: 0.65,
      roughness: 0.22,
    });
    const darkMetal = new THREE.MeshStandardMaterial({ color: 0x1e2226, metalness: 0.72, roughness: 0.38 });

    // Ground stone pad buried 3m down so sloped edges NEVER float
    const padFoundation = new THREE.Mesh(new THREE.BoxGeometry(24, 3.2, 22), stoneMat);
    padFoundation.position.set(0, -1.62, -2.5);
    padFoundation.receiveShadow = true;
    root.add(padFoundation);

    // Heavy pitched chalet-style timber canopy
    const canopy = new THREE.Mesh(new THREE.BoxGeometry(19.6, 0.55, 11.4), roofMat);
    canopy.position.set(0, 5.15, 2.0);
    canopy.castShadow = true;
    canopy.receiveShadow = true;
    root.add(canopy);

    const beamTrim = new THREE.Mesh(new THREE.BoxGeometry(20.0, 0.42, 11.8), timberMat);
    beamTrim.position.set(0, 4.82, 2.0);
    root.add(beamTrim);

    // Subtle warm hanging trail lanterns
    const ledMat = new THREE.MeshStandardMaterial({
      color: 0xffefd2,
      emissive: 0xffbe68,
      emissiveIntensity: 1.5,
    });
    for (const lx of [-5.8, 0, 5.8]) {
      const led = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.14, 0.65), ledMat);
      led.position.set(lx, 4.6, 2.0);
      root.add(led);
    }

    for (const px of [-6.0, 6.0]) {
      const base = new THREE.Mesh(new THREE.BoxGeometry(1.0, 1.8, 1.0), stoneMat);
      base.position.set(px, 0.6, 2.0);
      base.castShadow = true;
      root.add(base);

      const post = new THREE.Mesh(new THREE.BoxGeometry(0.48, 3.6, 0.48), timberMat);
      post.position.set(px, 3.1, 2.0);
      post.castShadow = true;
      root.add(post);

      const island = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.24, 4.4), stoneMat);
      island.position.set(px, 0.1, 2.0);
      root.add(island);

      const pump = new THREE.Mesh(new THREE.BoxGeometry(0.85, 1.8, 0.56), darkMetal);
      pump.position.set(px, 1.1, 0.55);
      pump.castShadow = true;
      root.add(pump);

      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      physics.addStaticBox(groupKey, x + px * cos + 2.0 * sin, y + 1.5, z - px * sin + 2.0 * cos, 0.85, 1.6, 2.25, yaw);
    }

    // Timber & Stone Alpine Cabin behind canopy
    const cabin = new THREE.Mesh(new THREE.BoxGeometry(14.5, 4.0, 6.8), timberMat);
    cabin.position.set(0, 2.0, -8.8);
    cabin.castShadow = true;
    cabin.receiveShadow = true;
    root.add(cabin);

    const winFront = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 1.8), winMat);
    winFront.position.set(0, 2.2, -5.36);
    root.add(winFront);

    // Pitched slate roof slopes with deep eaves
    const roofL = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.35, 5.2), roofMat);
    roofL.position.set(0, 4.9, -6.9);
    roofL.rotation.x = 0.42;
    roofL.castShadow = true;
    root.add(roofL);

    const roofR = new THREE.Mesh(new THREE.BoxGeometry(16.0, 0.35, 5.2), roofMat);
    roofR.position.set(0, 4.9, -10.7);
    roofR.rotation.x = -0.42;
    roofR.castShadow = true;
    root.add(roofR);

    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    physics.addStaticBox(groupKey, x + -8.8 * sin, y + 2.3, z + -8.8 * cos, 7.6, 2.6, 3.6, yaw);
    return root;
  }

  /**
   * Architectural Dolomites Basecamp Timber Chalet overlooking Lake Orizzonte (zero flat yellow box!).
   */
  buildBasecampLodge(
    x: number,
    y: number,
    z: number,
    yaw: number,
    physics: PhysicsManager,
    groupKey: string
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;

    const timberMat = new THREE.MeshStandardMaterial({ map: this.createTimberTexture(), roughness: 0.88, envMapIntensity: 0.2 });
    const stoneMat = new THREE.MeshStandardMaterial({ map: this.createRockTexture(), roughness: 0.94, envMapIntensity: 0.2 });
    const roofMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.62, metalness: 0.3, envMapIntensity: 0.3 });
    const winTex = this.createMullionWindowTexture();
    const glowWin = new THREE.MeshStandardMaterial({
      map: winTex,
      emissiveMap: winTex,
      emissive: 0xffb154,
      emissiveIntensity: 0.72,
      roughness: 0.18,
    });
    const darkBeam = new THREE.MeshStandardMaterial({ color: 0x281b12, roughness: 0.92 });

    // Heavy stone foundation buried deep into hillside
    const base = new THREE.Mesh(new THREE.BoxGeometry(16.4, 6.0, 10.6), stoneMat);
    base.position.y = -0.8;
    base.castShadow = true;
    base.receiveShadow = true;
    g.add(base);

    // Timber upper storey + overhanging deck balcony
    const upper = new THREE.Mesh(new THREE.BoxGeometry(16.8, 3.9, 10.8), timberMat);
    upper.position.y = 4.1;
    upper.castShadow = true;
    upper.receiveShadow = true;
    g.add(upper);

    const balcony = new THREE.Mesh(new THREE.BoxGeometry(17.4, 0.32, 2.2), darkBeam);
    balcony.position.set(0, 2.2, 6.1);
    balcony.castShadow = true;
    g.add(balcony);

    const rail = new THREE.Mesh(new THREE.BoxGeometry(17.2, 0.18, 0.18), darkBeam);
    rail.position.set(0, 3.18, 7.05);
    g.add(rail);
    for (let px = -8; px <= 8; px += 2) {
      const bal = new THREE.Mesh(new THREE.BoxGeometry(0.14, 1.0, 0.14), darkBeam);
      bal.position.set(px, 2.7, 7.05);
      g.add(bal);
    }

    // Timber vertical corner structural pilasters
    for (const sx of [-8.3, 8.3]) {
      for (const sz of [-5.3, 5.3]) {
        const pil = new THREE.Mesh(new THREE.BoxGeometry(0.45, 7.2, 0.45), darkBeam);
        pil.position.set(sx, 2.8, sz);
        g.add(pil);
      }
    }

    // Proper mullioned multi-pane alpine windows on front & sides
    for (const wx of [-4.4, 0, 4.4]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.9), glowWin);
      win.position.set(wx, 4.2, 5.44);
      g.add(win);
      const backWin = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.9), glowWin);
      backWin.rotation.y = Math.PI;
      backWin.position.set(wx, 4.2, -5.44);
      g.add(backWin);
    }
    for (const wz of [-2.0, 2.0]) {
      const sideW = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7), glowWin);
      sideW.rotation.y = Math.PI / 2;
      sideW.position.set(8.44, 4.2, wz);
      g.add(sideW);
      const sideWL = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.7), glowWin);
      sideWL.rotation.y = -Math.PI / 2;
      sideWL.position.set(-8.44, 4.2, wz);
      g.add(sideWL);
    }

    // Pitched overhanging gable A-frame roof slabs + central ridge beam
    const roofFront = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.36, 7.8), roofMat);
    roofFront.position.set(0, 7.35, 3.3);
    roofFront.rotation.x = 0.46;
    roofFront.castShadow = true;
    g.add(roofFront);

    const roofBack = new THREE.Mesh(new THREE.BoxGeometry(19.2, 0.36, 7.8), roofMat);
    roofBack.position.set(0, 7.35, -3.3);
    roofBack.rotation.x = -0.46;
    roofBack.castShadow = true;
    g.add(roofBack);

    const ridge = new THREE.Mesh(new THREE.BoxGeometry(19.4, 0.42, 0.46), darkBeam);
    ridge.position.set(0, 9.0, 0);
    g.add(ridge);

    // Tall stone fireplace chimney
    const chimney = new THREE.Mesh(new THREE.BoxGeometry(1.7, 10.6, 1.7), stoneMat);
    chimney.position.set(-6.0, 5.2, -2.6);
    chimney.castShadow = true;
    g.add(chimney);

    physics.addStaticBox(groupKey, x, y + 3.2, z, 8.6, 4.2, 5.6, yaw);
    return g;
  }

  /**
   * Builds a rustic wooden Trailhead Archway marking the start of Sentiero della Foresta off-road climb.
   */
  buildTrailheadArch(
    x: number,
    y: number,
    z: number,
    yaw: number,
    physics: PhysicsManager,
    groupKey: string
  ): THREE.Group {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    g.rotation.y = yaw;

    const timberMat = new THREE.MeshStandardMaterial({ map: this.createTimberTexture(), roughness: 0.9, envMapIntensity: 0.18 });
    for (const px of [-5.8, 5.8]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 6.8, 8), timberMat);
      post.position.set(px, 2.8, 0);
      post.castShadow = true;
      g.add(post);

      const cos = Math.cos(yaw);
      const sin = Math.sin(yaw);
      physics.addStaticCylinder(groupKey, x + px * cos, y + 3.0, z - px * sin, 3.0, 0.35);
    }

    const beam = new THREE.Mesh(new THREE.BoxGeometry(13.0, 0.58, 0.52), timberMat);
    beam.position.set(0, 6.0, 0);
    beam.castShadow = true;
    g.add(beam);

    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#2d1e12';
    ctx.fillRect(0, 0, 512, 128);
    ctx.strokeStyle = '#d4a66a';
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, 496, 112);
    ctx.fillStyle = '#f5f2eb';
    ctx.font = '700 34px Rajdhani, Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('PASSO DELLE AQUILE · 4WD TRAIL', 256, 56);
    ctx.fillStyle = '#f2c94c';
    ctx.font = '600 22px Inter, sans-serif';
    ctx.fillText('DIFF LOCK & AHC HIGH RECOMMENDED  ▲ 124m', 256, 98);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    const board = new THREE.Mesh(
      new THREE.BoxGeometry(7.2, 1.35, 0.16),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72 })
    );
    board.position.set(0, 5.2, 0);
    g.add(board);

    return g;
  }
}
