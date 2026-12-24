import * as THREE from 'three';

export interface RoadMaterialSet {
  asphalt: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  tunnelRock: THREE.MeshStandardMaterial;
}

/**
 * Generates and caches high-detail procedural PBR textures (albedo, normal/bump, roughness)
 * with proper anisotropic filtering so assets stay fast and crisp with zero external texture errors.
 */
export class MaterialLibrary {
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];
  private anisotropy = 8;

  public readonly road!: RoadMaterialSet;
  public readonly terrainMaterial!: THREE.MeshStandardMaterial;
  public readonly waterMaterial!: THREE.MeshPhysicalMaterial;
  public readonly leatherDark!: THREE.MeshStandardMaterial;
  public readonly leatherTan!: THREE.MeshStandardMaterial;
  public readonly woodTrim!: THREE.MeshStandardMaterial;
  public readonly brushedMetal!: THREE.MeshStandardMaterial;

  constructor(anisotropy = 8) {
    this.anisotropy = anisotropy;

    const asphaltAlbedo = this.createAsphaltAlbedo();
    const asphaltRough = this.createAsphaltRoughness();
    const asphaltBump = this.createNoiseBump(512, 0.35);

    this.road = {
      asphalt: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: asphaltAlbedo,
          roughnessMap: asphaltRough,
          bumpMap: asphaltBump,
          bumpScale: 0.025,
          roughness: 0.88,
          metalness: 0.04,
        })
      ),
      curb: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0xb7b9bc,
          bumpMap: asphaltBump,
          bumpScale: 0.018,
          roughness: 0.85,
          metalness: 0.05,
        })
      ),
      concrete: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x9fa3a6,
          bumpMap: asphaltBump,
          bumpScale: 0.022,
          roughness: 0.86,
          metalness: 0.04,
        })
      ),
      tunnelRock: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x3f4348,
          bumpMap: asphaltBump,
          bumpScale: 0.06,
          roughness: 0.94,
          metalness: 0.05,
        })
      ),
    };

    const terrainDetail = this.createTerrainDetailMap();
    const terrainBump = this.createNoiseBump(512, 0.55);

    this.terrainMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        map: terrainDetail,
        bumpMap: terrainBump,
        bumpScale: 0.08,
        roughness: 0.93,
        metalness: 0.02,
      })
    );

    const waterNormal = this.createWaterNormalMap();
    this.waterMaterial = this.trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x1a485e,
        roughness: 0.14,
        metalness: 0.12,
        clearcoat: 0.9,
        clearcoatRoughness: 0.08,
        normalMap: waterNormal,
        normalScale: new THREE.Vector2(0.35, 0.35),
        transparent: true,
        opacity: 0.92,
      })
    );

    const leatherBump = this.createLeatherBump();
    this.leatherDark = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x1a1c20,
        bumpMap: leatherBump,
        bumpScale: 0.008,
        roughness: 0.62,
        metalness: 0.05,
      })
    );

    this.leatherTan = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0x6b452c,
        bumpMap: leatherBump,
        bumpScale: 0.008,
        roughness: 0.58,
        metalness: 0.04,
      })
    );

    const woodMap = this.createWoodMap();
    this.woodTrim = this.trackMat(
      new THREE.MeshStandardMaterial({
        map: woodMap,
        roughness: 0.35,
        metalness: 0.05,
      })
    );

    this.brushedMetal = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xc8ced6,
        roughness: 0.28,
        metalness: 0.88,
      })
    );
  }

  setAnisotropy(aniso: number): void {
    this.anisotropy = aniso;
    for (const tex of this.textures) {
      tex.anisotropy = aniso;
      tex.needsUpdate = true;
    }
  }

  updateWater(timeSec: number): void {
    if (this.waterMaterial.normalMap) {
      this.waterMaterial.normalMap.offset.set(timeSec * 0.018, timeSec * 0.012);
    }
  }

  private trackTex<T extends THREE.Texture>(tex: T): T {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.anisotropy = this.anisotropy;
    this.textures.push(tex);
    return tex;
  }

  private trackMat<T extends THREE.Material>(mat: T): T {
    this.materials.push(mat);
    return mat;
  }

  private createAsphaltAlbedo(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Natural weathered dark gray alpine asphalt
    ctx.fillStyle = '#33363b';
    ctx.fillRect(0, 0, size, size);

    // Subtle aggregate speckles
    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < data.length; i += 4) {
      const n = (rand() - 0.5) * 24;
      data[i] = Math.max(20, Math.min(95, data[i] + n));
      data[i + 1] = Math.max(22, Math.min(98, data[i + 1] + n));
      data[i + 2] = Math.max(25, Math.min(104, data[i + 2] + n));
    }
    ctx.putImageData(img, 0, 0);

    // Tire wear tracks along U = 0.25 and 0.75
    const drawWear = (xCenter: number) => {
      const grad = ctx.createLinearGradient(xCenter - 46, 0, xCenter + 46, 0);
      grad.addColorStop(0, 'rgba(18,20,24,0)');
      grad.addColorStop(0.5, 'rgba(18,20,24,0.22)');
      grad.addColorStop(1, 'rgba(18,20,24,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(xCenter - 46, 0, 92, size);
    };
    drawWear(size * 0.28);
    drawWear(size * 0.72);

    // Crisp European / Alpine white edge lines
    ctx.fillStyle = 'rgba(226, 228, 224, 0.88)';
    ctx.fillRect(size * 0.045, 0, size * 0.022, size);
    ctx.fillRect(size * 0.933, 0, size * 0.022, size);

    // Center dashed lane divider
    ctx.fillStyle = 'rgba(232, 226, 206, 0.86)';
    for (let y = 24; y < size; y += 128) {
      ctx.fillRect(size * 0.488, y, size * 0.024, 68);
    }

    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createAsphaltRoughness(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#d4d4d4';
    ctx.fillRect(0, 0, size, size);

    // Tire tracks slightly smoother/glossier
    ctx.fillStyle = '#a8a8a8';
    ctx.fillRect(size * 0.2, 0, size * 0.16, size);
    ctx.fillRect(size * 0.64, 0, size * 0.16, size);

    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  private createTerrainDetailMap(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#e5e5e5';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.getImageData(0, 0, size, size);
    const d = img.data;
    let seed = 4201;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const idx = (y * size + x) * 4;
        const wave = Math.sin(x * 0.06) * Math.cos(y * 0.06) * 10;
        const grain = (rand() - 0.5) * 26;
        const v = Math.max(185, Math.min(255, 232 + wave + grain));
        d[idx] = v;
        d[idx + 1] = v;
        d[idx + 2] = v;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.repeat.set(36, 36);
    return tex;
  }

  private createNoiseBump(size: number, contrast: number): THREE.CanvasTexture {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    let seed = 9917;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < d.length; i += 4) {
      const v = Math.max(0, Math.min(255, 128 + (rand() - 0.5) * 255 * contrast));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;
    tex.repeat.set(24, 24);
    return tex;
  }

  private createWaterNormalMap(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    const img = ctx.createImageData(size, size);
    const d = img.data;
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const u = (x / size) * Math.PI * 2;
        const v = (y / size) * Math.PI * 2;
        const dx =
          Math.cos(u * 4 + v * 2) * 0.35 +
          Math.cos(u * 9 - v * 5) * 0.2 +
          Math.cos(u * 15 + v * 11) * 0.1;
        const dy =
          Math.sin(u * 3 - v * 5) * 0.35 +
          Math.sin(u * 8 + v * 7) * 0.2 +
          Math.sin(u * 13 - v * 12) * 0.1;
        const idx = (y * size + x) * 4;
        d[idx] = Math.floor((dx * 0.5 + 0.5) * 255);
        d[idx + 1] = Math.floor((dy * 0.5 + 0.5) * 255);
        d[idx + 2] = 240;
        d[idx + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;
    tex.repeat.set(60, 60);
    return tex;
  }

  private createLeatherBump(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#808080';
    ctx.fillRect(0, 0, size, size);
    ctx.strokeStyle = '#555555';
    ctx.lineWidth = 1.5;
    const step = 32;
    for (let i = -size; i < size * 2; i += step) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + size, size);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(i, size);
      ctx.lineTo(i + size, 0);
      ctx.stroke();
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;
    tex.repeat.set(4, 4);
    return tex;
  }

  private createWoodMap(): THREE.CanvasTexture {
    const size = 256;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#3d281c';
    ctx.fillRect(0, 0, size, size);
    for (let y = 0; y < size; y += 2) {
      const shade = 48 + Math.floor(Math.sin(y * 0.14) * 14 + Math.cos(y * 0.37) * 8);
      ctx.fillStyle = `rgb(${shade + 14}, ${shade - 4}, ${shade - 18})`;
      ctx.fillRect(0, y, size, 2);
    }
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  dispose(): void {
    for (const m of this.materials) m.dispose();
    for (const t of this.textures) t.dispose();
  }
}
