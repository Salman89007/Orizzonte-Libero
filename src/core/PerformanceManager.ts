import * as THREE from 'three';
import { GraphicsPreset } from './EventBus';

export interface QualityProfile {
  preset: GraphicsPreset;
  maxPixelRatio: number;
  shadowMapSize: number;
  shadowsEnabled: boolean;
  shadowSoft: boolean;
  shadowDistance: number;
  chunkRadius: number;
  vegetationScale: number;
  lodBias: number;
  bloomEnabled: boolean;
  envProbeEnabled: boolean;
  antialias: boolean;
  farPlane: number;
  anisotropy: number;
}

export const QUALITY_PROFILES: Record<GraphicsPreset, QualityProfile> = {
  low: {
    preset: 'low',
    maxPixelRatio: 1.0,
    shadowMapSize: 1024,
    shadowsEnabled: true,
    shadowSoft: false,
    shadowDistance: 55,
    chunkRadius: 2,
    vegetationScale: 0.35,
    lodBias: 0.65,
    bloomEnabled: false,
    envProbeEnabled: false,
    antialias: false,
    farPlane: 1400,
    anisotropy: 2,
  },
  medium: {
    preset: 'medium',
    maxPixelRatio: 1.25,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    shadowSoft: true,
    shadowDistance: 85,
    chunkRadius: 3,
    vegetationScale: 0.65,
    lodBias: 0.85,
    bloomEnabled: true,
    envProbeEnabled: false,
    antialias: true,
    farPlane: 2000,
    anisotropy: 4,
  },
  high: {
    preset: 'high',
    maxPixelRatio: 1.5,
    shadowMapSize: 2048,
    shadowsEnabled: true,
    shadowSoft: true,
    shadowDistance: 120,
    chunkRadius: 4,
    vegetationScale: 0.85,
    lodBias: 1.0,
    bloomEnabled: true,
    envProbeEnabled: false,
    antialias: true,
    farPlane: 2600,
    anisotropy: 8,
  },
  ultra: {
    preset: 'ultra',
    maxPixelRatio: 2.0,
    shadowMapSize: 4096,
    shadowsEnabled: true,
    shadowSoft: true,
    shadowDistance: 165,
    chunkRadius: 5,
    vegetationScale: 1.0,
    lodBias: 1.3,
    bloomEnabled: true,
    envProbeEnabled: true,
    antialias: true,
    farPlane: 3400,
    anisotropy: 16,
  },
};

export interface PerfSnapshot {
  fps: number;
  frameTimeMs: number;
  physicsMs: number;
  renderMs: number;
  drawCalls: number;
  triangles: number;
  geometries: number;
  textures: number;
  dynamicScale: number;
  activeChunks: number;
}

export class PerformanceManager {
  private readonly frameTimes = new Float32Array(60);
  private frameCursor = 0;
  private frameCount = 0;
  private adaptiveTimer = 0;
  private dynamicScale = 1.0;

  public profile: QualityProfile = QUALITY_PROFILES.high;
  public adaptiveEnabled = true;
  public userResolutionScale = 1.0;
  public activeChunks = 0;

  public readonly snapshot: PerfSnapshot = {
    fps: 60,
    frameTimeMs: 16.6,
    physicsMs: 0,
    renderMs: 0,
    drawCalls: 0,
    triangles: 0,
    geometries: 0,
    textures: 0,
    dynamicScale: 1.0,
    activeChunks: 0,
  };

  applySettings(preset: GraphicsPreset, resolutionScale: number, adaptive: boolean): QualityProfile {
    this.profile = QUALITY_PROFILES[preset];
    this.userResolutionScale = Math.max(0.5, Math.min(1.5, resolutionScale));
    this.adaptiveEnabled = adaptive;
    if (!adaptive) {
      this.dynamicScale = 1.0;
    }
    return this.profile;
  }

  getEffectivePixelRatio(): number {
    const base = Math.min(window.devicePixelRatio || 1, this.profile.maxPixelRatio);
    return Math.max(0.5, Math.min(2.0, base * this.userResolutionScale * this.dynamicScale));
  }

  recordFrame(
    dtMs: number,
    physicsMs: number,
    renderMs: number,
    renderer: THREE.WebGLRenderer,
    onPixelRatioChanged?: (dpr: number) => void
  ): void {
    this.frameTimes[this.frameCursor] = dtMs;
    this.frameCursor = (this.frameCursor + 1) % this.frameTimes.length;
    if (this.frameCount < this.frameTimes.length) this.frameCount++;

    let sum = 0;
    for (let i = 0; i < this.frameCount; i++) sum += this.frameTimes[i];
    const avgMs = sum / Math.max(1, this.frameCount);

    this.snapshot.frameTimeMs = avgMs;
    this.snapshot.fps = avgMs > 0.001 ? 1000 / avgMs : 60;
    this.snapshot.physicsMs = physicsMs;
    this.snapshot.renderMs = renderMs;
    this.snapshot.drawCalls = renderer.info.render.calls;
    this.snapshot.triangles = renderer.info.render.triangles;
    this.snapshot.geometries = renderer.info.memory.geometries;
    this.snapshot.textures = renderer.info.memory.textures;
    this.snapshot.dynamicScale = this.dynamicScale;
    this.snapshot.activeChunks = this.activeChunks;

    if (this.adaptiveEnabled && this.frameCount >= 30) {
      this.adaptiveTimer += dtMs;
      if (this.adaptiveTimer > 1500) {
        this.adaptiveTimer = 0;
        let nextScale = this.dynamicScale;
        if (avgMs > 22.5 && this.dynamicScale > 0.65) {
          nextScale = Math.max(0.65, this.dynamicScale - 0.08);
        } else if (avgMs < 15.5 && this.dynamicScale < 1.0) {
          nextScale = Math.min(1.0, this.dynamicScale + 0.05);
        }
        if (Math.abs(nextScale - this.dynamicScale) > 0.01) {
          this.dynamicScale = nextScale;
          onPixelRatioChanged?.(this.getEffectivePixelRatio());
        }
      }
    }
  }
}
