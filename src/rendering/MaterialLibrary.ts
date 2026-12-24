import * as THREE from 'three';

export interface RoadMaterialSet {
  asphalt: THREE.MeshStandardMaterial;
  dirtTrail: THREE.MeshStandardMaterial;
  curb: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  tunnelRock: THREE.MeshStandardMaterial;
}

/**
 * Strada-Passo-inspired PBR & custom GLSL shader material library:
 * - Zero repetitive polka-dot tiling: seamless world-space multi-octave GLSL terrain shader
 *   blending lush Alpine moss/grass, golden meadows, stratified Dolomites limestone cliffs,
 *   damp gravel shoreline, earthy dirt trails, and high-altitude snowcaps.
 * - Custom GLSL Fresnel Alpine Lake shader with multi-directional capillary waves,
 *   dynamic sky/horizon reflection, sun glitter lobe, and atmospheric fog integration.
 * - High-resolution weathered asphalt & dirt-rut trail materials with polygonOffset so
 *   coarse terrain triangles NEVER bury road ribbons.
 */
export class MaterialLibrary {
  private textures: THREE.Texture[] = [];
  private materials: THREE.Material[] = [];
  private anisotropy = 8;

  public readonly road!: RoadMaterialSet;
  public readonly terrainMaterial!: THREE.MeshStandardMaterial;
  public readonly waterMaterial!: THREE.ShaderMaterial;
  public readonly leatherDark!: THREE.MeshStandardMaterial;
  public readonly leatherTan!: THREE.MeshStandardMaterial;
  public readonly woodTrim!: THREE.MeshStandardMaterial;
  public readonly brushedMetal!: THREE.MeshStandardMaterial;

  constructor(anisotropy = 8) {
    this.anisotropy = anisotropy;

    const asphaltAlbedo = this.createAsphaltAlbedo();
    const asphaltRough = this.createAsphaltRoughness();
    const asphaltBump = this.createAggregateBump(512);
    const dirtAlbedo = this.createDirtTrailAlbedo();

    this.road = {
      asphalt: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: asphaltAlbedo,
          roughnessMap: asphaltRough,
          bumpMap: asphaltBump,
          bumpScale: 0.032,
          roughness: 0.72,
          metalness: 0.06,
          envMapIntensity: 0.78, // catches golden-hour sky & sun glare along worn wheel tracks!
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
          side: THREE.DoubleSide,
        })
      ),
      dirtTrail: this.trackMat(
        new THREE.MeshStandardMaterial({
          map: dirtAlbedo,
          bumpMap: asphaltBump,
          bumpScale: 0.085,
          roughness: 0.96,
          metalness: 0.02,
          envMapIntensity: 0.22,
          transparent: true,
          opacity: 0.96,
          polygonOffset: true,
          polygonOffsetFactor: -3,
          polygonOffsetUnits: -3,
          side: THREE.DoubleSide,
        })
      ),
      curb: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x7a7e82,
          bumpMap: asphaltBump,
          bumpScale: 0.025,
          roughness: 0.88,
          metalness: 0.04,
          envMapIntensity: 0.28,
        })
      ),
      concrete: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x74777a,
          bumpMap: asphaltBump,
          bumpScale: 0.03,
          roughness: 0.89,
          metalness: 0.05,
          envMapIntensity: 0.25,
        })
      ),
      tunnelRock: this.trackMat(
        new THREE.MeshStandardMaterial({
          color: 0x35383c,
          bumpMap: asphaltBump,
          bumpScale: 0.08,
          roughness: 0.95,
          metalness: 0.04,
          envMapIntensity: 0.18,
        })
      ),
    };

    // World-space GLSL splat terrain shader built cleanly on MeshStandardMaterial (retains Three.js shadows & ACES!)
    this.terrainMaterial = this.trackMat(
      new THREE.MeshStandardMaterial({
        color: 0xffffff,
        roughness: 0.95,
        metalness: 0.01,
        envMapIntensity: 0.18, // Prevents sky PMREM from bleaching grass/rock into white soup!
      })
    );
    this.injectTerrainShader(this.terrainMaterial);

    // Custom GLSL Alpine Lake Water Shader (Schlick Fresnel + Sun Glitter + Multi-wave Normals + Fog)
    this.waterMaterial = this.trackMat(
      new THREE.ShaderMaterial({
        uniforms: {
          uTime: { value: 0 },
          uSunDir: { value: new THREE.Vector3(0.4, 0.25, 0.8).normalize() },
          uSunColor: { value: new THREE.Color(0xffcf8d) },
          uSkyZenith: { value: new THREE.Color(0x2d547f) },
          uSkyHorizon: { value: new THREE.Color(0xcab49d) },
          uFogColor: { value: new THREE.Color(0xa89aa0) },
          uFogDensity: { value: 0.00038 },
        },
        vertexShader: /* glsl */ `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: /* glsl */ `
          uniform float uTime;
          uniform vec3 uSunDir;
          uniform vec3 uSunColor;
          uniform vec3 uSkyZenith;
          uniform vec3 uSkyHorizon;
          uniform vec3 uFogColor;
          uniform float uFogDensity;
          varying vec3 vWorldPos;

          float wave(vec2 p, vec2 dir, float freq, float speed) {
            return sin(dot(p, dir) * freq + uTime * speed);
          }

          vec3 waterNormal(vec2 p) {
            float e = 0.25;
            float h0 =
              wave(p, vec2(0.86, 0.50), 0.19, 1.05) * 0.10 +
              wave(p, vec2(-0.42, 0.90), 0.37, 1.48) * 0.055 +
              wave(p, vec2(0.28, -0.96), 0.71, 2.02) * 0.025 +
              wave(p, vec2(-0.91, -0.41), 1.43, 2.65) * 0.012;
            float hx =
              wave(p + vec2(e, 0.0), vec2(0.86, 0.50), 0.19, 1.05) * 0.10 +
              wave(p + vec2(e, 0.0), vec2(-0.42, 0.90), 0.37, 1.48) * 0.055 +
              wave(p + vec2(e, 0.0), vec2(0.28, -0.96), 0.71, 2.02) * 0.025 +
              wave(p + vec2(e, 0.0), vec2(-0.91, -0.41), 1.43, 2.65) * 0.012;
            float hz =
              wave(p + vec2(0.0, e), vec2(0.86, 0.50), 0.19, 1.05) * 0.10 +
              wave(p + vec2(0.0, e), vec2(-0.42, 0.90), 0.37, 1.48) * 0.055 +
              wave(p + vec2(0.0, e), vec2(0.28, -0.96), 0.71, 2.02) * 0.025 +
              wave(p + vec2(0.0, e), vec2(-0.91, -0.41), 1.43, 2.65) * 0.012;
            return normalize(vec3((h0 - hx) / e, 1.0, (h0 - hz) / e));
          }

          void main() {
            vec3 V = normalize(cameraPosition - vWorldPos);
            vec3 N = waterNormal(vWorldPos.xz);
            float ndv = max(dot(N, V), 0.0);
            float fresnel = 0.04 + 0.92 * pow(1.0 - ndv, 4.2);

            vec3 R = reflect(-V, N);
            float skyT = clamp(R.y * 1.45, 0.0, 1.0);
            vec3 skyRefl = mix(uSkyHorizon, uSkyZenith, pow(skyT, 0.72));

            // Deep glacial alpine teal-sapphire absorption
            vec3 deepColor = vec3(0.032, 0.098, 0.145);
            vec3 shallowTint = vec3(0.065, 0.19, 0.23);
            vec3 waterBody = mix(deepColor, shallowTint, clamp(1.0 - ndv * 0.7, 0.0, 1.0));

            vec3 col = mix(waterBody, skyRefl, fresnel);

            // Tight sparkling golden sun path on lake waves
            vec3 H = normalize(normalize(uSunDir) + V);
            float specTight = pow(max(dot(N, H), 0.0), 420.0);
            float specSoft = pow(max(dot(N, H), 0.0), 42.0);
            col += uSunColor * (specTight * 3.8 + specSoft * 0.28);

            // Distance exponential fog matching scene.fog
            float dist = length(cameraPosition - vWorldPos);
            float fogFactor = 1.0 - exp(-uFogDensity * uFogDensity * dist * dist);
            col = mix(col, uFogColor, clamp(fogFactor, 0.0, 1.0));

            gl_FragColor = vec4(col, 0.94);
          }
        `,
        transparent: true,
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

  private injectTerrainShader(mat: THREE.MeshStandardMaterial): void {
    mat.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          varying vec3 vTerrainBiomeHint;
          `
        )
        .replace(
          '#include <begin_vertex>',
          /* glsl */ `
          #include <begin_vertex>
          vec4 tWp = modelMatrix * vec4(transformed, 1.0);
          vTerrainWorldPos = tWp.xyz;
          vTerrainWorldNormal = normalize(mat3(modelMatrix) * objectNormal);
          #ifdef USE_COLOR
            vTerrainBiomeHint = color;
          #else
            vTerrainBiomeHint = vec3(0.0);
          #endif
          `
        );

      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `
          #include <common>
          varying vec3 vTerrainWorldPos;
          varying vec3 vTerrainWorldNormal;
          varying vec3 vTerrainBiomeHint;

          float tHash(vec2 p) {
            return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
          }

          float tNoise(vec2 p) {
            vec2 i = floor(p);
            vec2 f = fract(p);
            vec2 u = f * f * (3.0 - 2.0 * f);
            return mix(
              mix(tHash(i + vec2(0.0, 0.0)), tHash(i + vec2(1.0, 0.0)), u.x),
              mix(tHash(i + vec2(0.0, 1.0)), tHash(i + vec2(1.0, 1.0)), u.x),
              u.y
            );
          }

          float tFbm(vec2 p) {
            float v = 0.0;
            float a = 0.5;
            mat2 rot = mat2(0.80, -0.60, 0.60, 0.80);
            for (int i = 0; i < 4; i++) {
              v += a * tNoise(p);
              p = rot * p * 2.07;
              a *= 0.48;
            }
            return v;
          }
          `
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `
          // World-space multi-scale Dolomites PBR biome splatting (zero repeating polka dots!)
          vec2 wp = vTerrainWorldPos.xz;
          float wy = vTerrainWorldPos.y;
          float slope = clamp(vTerrainWorldNormal.y, 0.0, 1.0);

          float nMacro = tFbm(wp * 0.011);
          float nMid   = tFbm(wp * 0.068 + 11.4);
          float nFine  = tFbm(wp * 0.42 - 7.1);
          float nGrain = tNoise(wp * 2.35);

          // Lush Mediterranean-Alpine palettes (calibrated for ACES filmic — rich, natural, NEVER white!)
          vec3 deepMoss    = vec3(0.095, 0.145, 0.062);
          vec3 lushGrass   = vec3(0.165, 0.228, 0.088);
          vec3 dryMeadow   = vec3(0.285, 0.245, 0.118);
          vec3 dampSoil    = vec3(0.175, 0.132, 0.088);
          vec3 gravelShore = vec3(0.240, 0.215, 0.175);
          vec3 wetShore    = vec3(0.095, 0.092, 0.082);

          // Organic meadow/forest blend
          vec3 grassCol = mix(deepMoss, lushGrass, smoothstep(0.28, 0.72, nMacro));
          grassCol = mix(grassCol, dryMeadow, smoothstep(0.55, 0.85, nMid) * 0.55);
          // Micro-tuft darkening for tactile ground feel up close
          grassCol *= 0.80 + 0.34 * nFine * 0.65 + 0.18 * nGrain;

          // Dolomites stratified limestone cliff rock (triplanar bedding layers!)
          float strataCoord = wy * 0.34 + nMacro * 3.8 + nMid * 1.4;
          float strata = 0.5 + 0.5 * sin(strataCoord * 3.14159);
          float crack  = smoothstep(0.32, 0.58, tFbm(vec2(wp.x * 0.14 + wp.y * 0.09, wy * 0.25)));
          vec3 rockDark  = vec3(0.135, 0.132, 0.128);
          vec3 rockLight = vec3(0.285, 0.268, 0.242);
          vec3 rockCol = mix(rockDark, rockLight, strata * 0.62 + nMid * 0.38);
          rockCol = mix(rockCol * 0.68, rockCol, crack);
          rockCol *= 0.82 + 0.28 * nGrain;

          // Blend rock onto steep cliffs and rocky mountain slopes
          float rockMask = smoothstep(0.84, 0.66, slope);
          rockMask = max(rockMask, smoothstep(78.0, 122.0, wy) * smoothstep(0.92, 0.74, slope));
          vec3 baseCol = mix(grassCol, rockCol, clamp(rockMask, 0.0, 1.0));

          // Dirt/earth shoulder tint near carved off-road trails & shorelines (read softly from terrain hint)
          float dirtHint = smoothstep(0.08, 0.22, vTerrainBiomeHint.r - vTerrainBiomeHint.g);
          vec3 dirtCol = mix(dampSoil, gravelShore, nMid * 0.6 + nGrain * 0.4);
          baseCol = mix(baseCol, dirtCol, clamp(dirtHint * 0.85, 0.0, 1.0));

          // Shoreline pebbles & dark wet band near lake level (y = 0)
          float shoreBand = 1.0 - smoothstep(0.4, 3.8, wy);
          float wetBand   = 1.0 - smoothstep(-0.3, 1.05, wy);
          baseCol = mix(baseCol, gravelShore * (0.8 + 0.3 * nFine), shoreBand * 0.88);
          baseCol = mix(baseCol, wetShore, wetBand * 0.92);

          // Wind-swept snow strictly on high Alpine peaks above 145m!
          float snowAlt = smoothstep(138.0, 166.0, wy + nMacro * 14.0);
          float snowMask = snowAlt * smoothstep(0.58, 0.78, slope);
          vec3 snowCol = vec3(0.76, 0.80, 0.86) * (0.88 + 0.14 * nFine);
          baseCol = mix(baseCol, snowCol, clamp(snowMask, 0.0, 1.0));

          // Subtle ambient-occlusion darkening in concave micro-noise pockets
          baseCol *= 0.86 + 0.20 * nFine;

          diffuseColor.rgb = baseCol;
          `
        );
    };
    mat.needsUpdate = true;
  }

  setAnisotropy(aniso: number): void {
    this.anisotropy = aniso;
    for (const tex of this.textures) {
      tex.anisotropy = aniso;
      tex.needsUpdate = true;
    }
  }

  updateWater(timeSec: number, sunDir?: THREE.Vector3, sunColor?: THREE.Color, fogColor?: THREE.Color, fogDensity?: number): void {
    const u = this.waterMaterial.uniforms;
    u.uTime.value = timeSec;
    if (sunDir) {
      u.uSunDir.value.copy(sunDir);
      // Warm horizon during golden hour, cool crisp blue during midday
      const golden = THREE.MathUtils.clamp(1 - (sunDir.y - 0.15) / 0.45, 0, 1);
      u.uSkyZenith.value.setHex(0x1f4975).lerp(new THREE.Color(0x283f62), golden);
      u.uSkyHorizon.value.setHex(0xa8c4dc).lerp(new THREE.Color(0xd9a87a), golden);
    }
    if (sunColor) u.uSunColor.value.copy(sunColor);
    if (fogColor) u.uFogColor.value.copy(fogColor);
    if (fogDensity !== undefined) u.uFogDensity.value = fogDensity;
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
    const size = 1024;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Deep authentic Italian mountain tarmac (weathered charcoal, never washed-out grey)
    ctx.fillStyle = '#24272c';
    ctx.fillRect(0, 0, size, size);

    const img = ctx.getImageData(0, 0, size, size);
    const data = img.data;
    let seed = 1337;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < data.length; i += 4) {
      const n = (rand() - 0.5) * 30;
      const chip = rand() > 0.96 ? 18 : 0;
      data[i] = Math.max(16, Math.min(92, data[i] + n + chip));
      data[i + 1] = Math.max(18, Math.min(95, data[i + 1] + n + chip));
      data[i + 2] = Math.max(20, Math.min(100, data[i + 2] + n + chip));
    }
    ctx.putImageData(img, 0, 0);

    // Subtle darkened tire wear lanes
    const drawWear = (xCenter: number) => {
      const grad = ctx.createLinearGradient(xCenter - 92, 0, xCenter + 92, 0);
      grad.addColorStop(0, 'rgba(10,12,15,0)');
      grad.addColorStop(0.5, 'rgba(10,12,15,0.34)');
      grad.addColorStop(1, 'rgba(10,12,15,0)');
      ctx.fillStyle = grad;
      ctx.fillRect(xCenter - 92, 0, 184, size);
    };
    drawWear(size * 0.27);
    drawWear(size * 0.73);

    // Crisp weathered European white edge lines
    ctx.fillStyle = 'rgba(220, 218, 206, 0.85)';
    ctx.fillRect(size * 0.042, 0, size * 0.022, size);
    ctx.fillRect(size * 0.936, 0, size * 0.022, size);

    // Subtle dusty shoulder edges
    const edgeL = ctx.createLinearGradient(0, 0, size * 0.045, 0);
    edgeL.addColorStop(0, 'rgba(72, 62, 46, 0.65)');
    edgeL.addColorStop(1, 'rgba(72, 62, 46, 0)');
    ctx.fillStyle = edgeL;
    ctx.fillRect(0, 0, size * 0.045, size);
    const edgeR = ctx.createLinearGradient(size * 0.955, 0, size, 0);
    edgeR.addColorStop(0, 'rgba(72, 62, 46, 0)');
    edgeR.addColorStop(1, 'rgba(72, 62, 46, 0.65)');
    ctx.fillStyle = edgeR;
    ctx.fillRect(size * 0.955, 0, size * 0.045, size);

    // Dashed warm-white center line
    ctx.fillStyle = 'rgba(228, 216, 186, 0.86)';
    for (let y = 40; y < size; y += 256) {
      ctx.fillRect(size * 0.488, y, size * 0.024, 138);
    }

    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private createDirtTrailAlbedo(): THREE.CanvasTexture {
    const size = 512;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d')!;

    // Rich dark alpine earth fading naturally into surrounding grass/moss
    const bgGrad = ctx.createLinearGradient(0, 0, size, 0);
    bgGrad.addColorStop(0.0, 'rgba(54, 48, 34, 0.0)');
    bgGrad.addColorStop(0.14, 'rgba(78, 60, 42, 0.92)');
    bgGrad.addColorStop(0.5, 'rgba(92, 72, 49, 1.0)');
    bgGrad.addColorStop(0.86, 'rgba(78, 60, 42, 0.92)');
    bgGrad.addColorStop(1.0, 'rgba(54, 48, 34, 0.0)');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, size, size);

    // Deep damp twin 4WD tire ruts
    const drawRut = (cx: number) => {
      const g = ctx.createLinearGradient(cx - 60, 0, cx + 60, 0);
      g.addColorStop(0, 'rgba(38, 29, 20, 0)');
      g.addColorStop(0.5, 'rgba(34, 24, 16, 0.65)');
      g.addColorStop(1, 'rgba(38, 29, 20, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(cx - 60, 0, 120, size);
    };
    drawRut(size * 0.29);
    drawRut(size * 0.71);

    // Mossy grass strip down center crown
    const centerMoss = ctx.createLinearGradient(size * 0.40, 0, size * 0.60, 0);
    centerMoss.addColorStop(0, 'rgba(50, 62, 34, 0)');
    centerMoss.addColorStop(0.5, 'rgba(48, 64, 30, 0.52)');
    centerMoss.addColorStop(1, 'rgba(50, 62, 34, 0)');
    ctx.fillStyle = centerMoss;
    ctx.fillRect(size * 0.40, 0, size * 0.20, size);

    let seed = 7331;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 2147483646;
    };
    for (let i = 0; i < 4200; i++) {
      const px = size * (0.08 + rand() * 0.84);
      const py = rand() * size;
      const r = 1 + rand() * 2.5;
      const shade = 48 + Math.floor(rand() * 68);
      ctx.fillStyle = `rgba(${shade + 14}, ${shade + 4}, ${shade - 8}, 0.52)`;
      ctx.fillRect(px, py, r, r);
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
    ctx.fillStyle = '#cfcfcf';
    ctx.fillRect(0, 0, size, size);

    // Subtle sheen on worn tire paths so low sun glances down the mountain road!
    ctx.fillStyle = '#7e7e7e';
    ctx.fillRect(size * 0.19, 0, size * 0.16, size);
    ctx.fillRect(size * 0.65, 0, size * 0.16, size);

    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;
    return tex;
  }

  private createAggregateBump(size: number): THREE.CanvasTexture {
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
      const v = Math.max(0, Math.min(255, 128 + (rand() - 0.5) * 140));
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    const tex = this.trackTex(new THREE.CanvasTexture(canvas));
    tex.colorSpace = THREE.NoColorSpace;
    tex.repeat.set(4, 4);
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
