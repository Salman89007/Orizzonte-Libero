import * as THREE from 'three';
import { SurfaceType, WheelRuntimeState } from '../physics/VehiclePhysics';

interface DustParticle {
  active: boolean;
  age: number;
  maxAge: number;
  vx: number;
  vy: number;
  vz: number;
  startSize: number;
  endSize: number;
  x: number;
  y: number;
  z: number;
  r: number;
  g: number;
  b: number;
}

const MAX_PARTICLES = 180;

/**
 * Soft alpha-feathered GPU sprite dust, dirt/gravel plume, snow spray, and skid smoke system.
 * Uses a single BufferGeometry + custom ShaderMaterial with soft radial-noise CanvasTexture
 * so particles look like real volumetric dust clouds (zero hard spheres!).
 */
export class DustEffects {
  public readonly points: THREE.Points;
  private readonly particles: DustParticle[] = [];
  private readonly positions = new Float32Array(MAX_PARTICLES * 3);
  private readonly colors = new Float32Array(MAX_PARTICLES * 3);
  private readonly sizes = new Float32Array(MAX_PARTICLES);
  private readonly alphas = new Float32Array(MAX_PARTICLES);
  private readonly texture: THREE.CanvasTexture;
  private cursor = 0;
  private spawnAccum = 0;

  constructor(scene: THREE.Scene) {
    this.texture = this.createSoftPuffTexture();

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geo.setAttribute('aColor', new THREE.BufferAttribute(this.colors, 3));
    geo.setAttribute('aSize', new THREE.BufferAttribute(this.sizes, 1));
    geo.setAttribute('aAlpha', new THREE.BufferAttribute(this.alphas, 1));

    const mat = new THREE.ShaderMaterial({
      uniforms: {
        uMap: { value: this.texture },
        uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      },
      vertexShader: /* glsl */ `
        attribute vec3 aColor;
        attribute float aSize;
        attribute float aAlpha;
        uniform float uPixelRatio;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          vColor = aColor;
          vAlpha = aAlpha;
          vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = aSize * uPixelRatio * (340.0 / max(1.0, -mvPos.z));
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap;
        varying vec3 vColor;
        varying float vAlpha;
        void main() {
          if (vAlpha <= 0.005) discard;
          vec4 tex = texture2D(uMap, gl_PointCoord);
          float a = tex.a * vAlpha;
          if (a <= 0.005) discard;
          gl_FragColor = vec4(vColor * tex.rgb, a);
        }
      `,
      transparent: true,
      depthWrite: false,
    });

    this.points = new THREE.Points(geo, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 10;

    for (let i = 0; i < MAX_PARTICLES; i++) {
      this.particles.push({
        active: false,
        age: 0,
        maxAge: 1,
        vx: 0,
        vy: 0,
        vz: 0,
        startSize: 0.8,
        endSize: 3.4,
        x: 0,
        y: -500,
        z: 0,
        r: 0.56,
        g: 0.48,
        b: 0.36,
      });
      this.positions[i * 3 + 1] = -500;
      this.alphas[i] = 0;
    }

    scene.add(this.points);
  }

  private createSoftPuffTexture(): THREE.CanvasTexture {
    const size = 128;
    const c = document.createElement('canvas');
    c.width = size;
    c.height = size;
    const ctx = c.getContext('2d')!;
    const cx = size * 0.5;

    // Multi-lobe feathered organic dust cloud alpha
    const grad = ctx.createRadialGradient(cx, cx, 4, cx, cx, cx);
    grad.addColorStop(0.0, 'rgba(255,255,255,0.68)');
    grad.addColorStop(0.32, 'rgba(248,244,236,0.42)');
    grad.addColorStop(0.68, 'rgba(235,228,216,0.14)');
    grad.addColorStop(1.0, 'rgba(230,224,212,0.0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);

    // Subtle wispy sub-puffs for cloud breakup
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2 + 0.4;
      const px = cx + Math.cos(a) * 20;
      const py = cx + Math.sin(a) * 18;
      const g2 = ctx.createRadialGradient(px, py, 2, px, py, 32);
      g2.addColorStop(0.0, 'rgba(255,255,255,0.22)');
      g2.addColorStop(1.0, 'rgba(255,255,255,0.0)');
      ctx.fillStyle = g2;
      ctx.fillRect(0, 0, size, size);
    }

    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private emitAt(
    x: number,
    y: number,
    z: number,
    vx: number,
    vy: number,
    vz: number,
    surface: SurfaceType,
    altitude: number,
    intensity: number
  ): void {
    const p = this.particles[this.cursor];
    this.cursor = (this.cursor + 1) % MAX_PARTICLES;

    p.active = true;
    p.age = 0;
    p.maxAge = 0.65 + Math.random() * 0.65;
    p.x = x + (Math.random() - 0.5) * 0.3;
    p.y = y + 0.22;
    p.z = z + (Math.random() - 0.5) * 0.3;
    p.vx = vx * 0.14 + (Math.random() - 0.5) * 1.1;
    p.vy = 0.65 + Math.random() * 1.25 * intensity;
    p.vz = vz * 0.14 + (Math.random() - 0.5) * 1.1;
    p.startSize = 0.9 + intensity * 0.8;
    p.endSize = 3.2 + intensity * 2.6;

    if (altitude > 136) {
      p.r = 0.82;
      p.g = 0.86;
      p.b = 0.92;
    } else if (surface === 'dirt') {
      p.r = 0.52;
      p.g = 0.42;
      p.b = 0.30;
    } else if (surface === 'gravel') {
      p.r = 0.58;
      p.g = 0.53;
      p.b = 0.45;
    } else if (surface === 'grass') {
      p.r = 0.40;
      p.g = 0.38;
      p.b = 0.26;
    } else {
      p.r = 0.68;
      p.g = 0.68;
      p.b = 0.70;
    }
  }

  update(
    dt: number,
    wheels: WheelRuntimeState[],
    vehicleVel: THREE.Vector3,
    vehicleSpeedKmh: number,
    vehicleAltitude: number
  ): void {
    this.spawnAccum += dt;
    const emitInterval = vehicleSpeedKmh > 45 ? 0.025 : 0.05;
    if (this.spawnAccum >= emitInterval) {
      this.spawnAccum = 0;
      for (let i = 0; i < wheels.length; i++) {
        const w = wheels[i];
        if (!w.grounded) continue;
        const isOffroad = w.surface !== 'asphalt';
        const intensity = isOffroad
          ? Math.min(1.0, Math.max(w.skidIntensity, (vehicleSpeedKmh - 8) / 55))
          : w.skidIntensity;

        if (intensity > 0.14) {
          this.emitAt(
            w.worldContact.x,
            w.worldContact.y,
            w.worldContact.z,
            -vehicleVel.x,
            0,
            -vehicleVel.z,
            w.surface,
            vehicleAltitude,
            intensity
          );
        }
      }
    }

    let anyDirty = false;
    for (let i = 0; i < MAX_PARTICLES; i++) {
      const p = this.particles[i];
      if (!p.active) continue;
      anyDirty = true;
      p.age += dt;
      if (p.age >= p.maxAge) {
        p.active = false;
        this.positions[i * 3 + 1] = -500;
        this.alphas[i] = 0;
        continue;
      }

      const t = p.age / p.maxAge;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vx *= 1 - dt * 1.4;
      p.vz *= 1 - dt * 1.4;
      p.vy *= 1 - dt * 0.85;

      const fadeIn = Math.min(1, t / 0.16);
      const fadeOut = 1 - Math.pow(t, 1.35);

      this.positions[i * 3] = p.x;
      this.positions[i * 3 + 1] = p.y;
      this.positions[i * 3 + 2] = p.z;
      this.colors[i * 3] = p.r;
      this.colors[i * 3 + 1] = p.g;
      this.colors[i * 3 + 2] = p.b;
      this.sizes[i] = p.startSize + (p.endSize - p.startSize) * Math.sqrt(t);
      this.alphas[i] = (p.r > 0.64 && p.g > 0.64 ? 0.14 : 0.32) * fadeIn * fadeOut;
    }

    if (anyDirty) {
      const geo = this.points.geometry;
      (geo.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aColor as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
      (geo.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
    }
  }

  dispose(): void {
    this.texture.dispose();
    this.points.geometry.dispose();
    (this.points.material as THREE.Material).dispose();
  }
}
