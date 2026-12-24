import { RoadNetwork, TrailCheckpoint } from '../world/RoadNetwork';
import { TerrainSystem } from '../world/TerrainSystem';

/**
 * High-DPI rotating radar minimap pre-baked from the Alpine wilderness terrain,
 * showing paved perimeter loop, earthy dirt off-road trails, fuel outposts,
 * and the active Summit Trail checkpoint marker.
 */
export class MinimapRenderer {
  private displayCanvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private mapCanvas: HTMLCanvasElement;
  private readonly mapSize = 512;
  private readonly worldSpan = 3200;

  constructor(canvas: HTMLCanvasElement, roads: RoadNetwork, terrain: TerrainSystem) {
    this.displayCanvas = canvas;
    this.ctx = canvas.getContext('2d')!;
    this.mapCanvas = document.createElement('canvas');
    this.mapCanvas.width = this.mapSize;
    this.mapCanvas.height = this.mapSize;
    this.bakeStaticMap(roads, terrain);
  }

  private worldToMap(wx: number, wz: number): [number, number] {
    const mx = ((wx + this.worldSpan * 0.5) / this.worldSpan) * this.mapSize;
    const my = ((wz + this.worldSpan * 0.5) / this.worldSpan) * this.mapSize;
    return [mx, my];
  }

  private bakeStaticMap(roads: RoadNetwork, terrain: TerrainSystem): void {
    const ctx = this.mapCanvas.getContext('2d')!;
    const size = this.mapSize;

    const step = 4;
    for (let py = 0; py < size; py += step) {
      const wz = (py / size - 0.5) * this.worldSpan;
      for (let px = 0; px < size; px += step) {
        const wx = (px / size - 0.5) * this.worldSpan;
        const s = terrain.sample(wx, wz);
        if (s.biome === 'lake') {
          ctx.fillStyle = '#18374d';
        } else if (s.biome === 'snow_peak') {
          ctx.fillStyle = '#53606c';
        } else if (s.biome === 'alpine') {
          ctx.fillStyle = '#313c37';
        } else if (s.biome === 'rock_ridge') {
          ctx.fillStyle = '#3c3b36';
        } else if (s.biome === 'meadow') {
          ctx.fillStyle = '#293524';
        } else if (s.biome === 'shore') {
          ctx.fillStyle = '#3c382c';
        } else {
          ctx.fillStyle = '#1e2c21';
        }
        ctx.fillRect(px, py, step, step);
      }
    }

    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (const def of roads.roads) {
      const list = roads.roadSampleLists.get(def.id);
      if (!list || list.length < 2) continue;

      ctx.beginPath();
      for (let i = 0; i < list.length; i++) {
        const [mx, my] = this.worldToMap(list[i].x, list[i].z);
        if (i === 0) ctx.moveTo(mx, my);
        else ctx.lineTo(mx, my);
      }
      if (def.closed) ctx.closePath();

      ctx.strokeStyle = def.kind === 'highway' ? '#d4dae2' : '#c79e69';
      ctx.lineWidth = def.kind === 'highway' ? 4.0 : 2.8;
      ctx.stroke();
    }

    for (const lm of roads.landmarks) {
      const [mx, my] = this.worldToMap(lm.x, lm.z);
      if (lm.kind === 'fuel') {
        ctx.fillStyle = '#f5a623';
        ctx.beginPath();
        ctx.arc(mx, my, 4.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else if (lm.kind === 'bridge' || lm.kind === 'tunnel') {
        ctx.fillStyle = '#5ab2ff';
        ctx.beginPath();
        ctx.arc(mx, my, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  render(
    playerX: number,
    playerZ: number,
    headingRad: number,
    activeCheckpoint?: TrailCheckpoint | null
  ): void {
    const ctx = this.ctx;
    const w = this.displayCanvas.width;
    const h = this.displayCanvas.height;
    const r = Math.min(w, h) * 0.5;

    ctx.clearRect(0, 0, w, h);
    ctx.save();
    ctx.beginPath();
    ctx.arc(r, r, r - 2, 0, Math.PI * 2);
    ctx.clip();

    ctx.fillStyle = '#151c22';
    ctx.fillRect(0, 0, w, h);

    const [mx, my] = this.worldToMap(playerX, playerZ);
    const zoom = 2.05;

    ctx.translate(r, r);
    ctx.rotate(-headingRad);
    ctx.scale(zoom, zoom);
    ctx.drawImage(this.mapCanvas, -mx, -my);

    // Highlight active off-road Summit Trail checkpoint gate!
    if (activeCheckpoint) {
      const [cx, cy] = this.worldToMap(activeCheckpoint.x, activeCheckpoint.z);
      ctx.fillStyle = '#ffbe3d';
      ctx.strokeStyle = '#111111';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();

    ctx.save();
    ctx.translate(r, r);
    ctx.fillStyle = '#ffffff';
    ctx.shadowColor = 'rgba(0,0,0,0.6)';
    ctx.shadowBlur = 4;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(6, 7);
    ctx.lineTo(0, 4);
    ctx.lineTo(-6, 7);
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    const northAngle = -headingRad - Math.PI * 0.5;
    const nx = r + Math.cos(northAngle) * (r - 12);
    const ny = r + Math.sin(northAngle) * (r - 12);
    ctx.fillStyle = '#e85d5d';
    ctx.font = '700 10px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('N', nx, ny);
  }
}
