import * as THREE from 'three';
import { TrailCheckpoint } from './RoadNetwork';
import { eventBus } from '../core/EventBus';

export interface TrailStatus {
  active: boolean;
  finished: boolean;
  currentIndex: number;
  total: number;
  nextName: string;
  nextDistM: number;
  elapsedSec: number;
  bestTimeSec: number | null;
}

const BEST_TIME_KEY = 'orizzonte_libero_summit_best_v1';

/**
 * Playable Alpine Off-Road Summit Hillclimb Challenge.
 * Leads the player from Basecamp -> Forest Trail -> Boulder Switchbacks -> Passo delle Aquile Summit (124m),
 * with glowing amber/gold wooden trail gate beacons, live timer, and saved personal-best record.
 */
export class TrailChallenge {
  public readonly group = new THREE.Group();
  public readonly checkpoints: TrailCheckpoint[];
  public readonly status: TrailStatus;

  private beaconMeshes: THREE.Group[] = [];
  private pulseTime = 0;

  constructor(scene: THREE.Scene, checkpoints: TrailCheckpoint[]) {
    this.checkpoints = checkpoints;
    this.group.name = 'TrailHillclimbCheckpoints';

    let savedBest: number | null = null;
    try {
      const raw = localStorage.getItem(BEST_TIME_KEY);
      if (raw) {
        const parsed = parseFloat(raw);
        if (Number.isFinite(parsed) && parsed > 5) savedBest = parsed;
      }
    } catch {
      // Ignore storage errors
    }

    this.status = {
      active: false,
      finished: false,
      currentIndex: 0,
      total: checkpoints.length,
      nextName: checkpoints[0]?.name ?? '',
      nextDistM: 0,
      elapsedSec: 0,
      bestTimeSec: savedBest,
    };

    this.buildVisualGates();
    scene.add(this.group);
    this.updateGateVisibility();
  }

  private buildVisualGates(): void {
    const timberMat = new THREE.MeshStandardMaterial({ color: 0x5c3e26, roughness: 0.9 });
    const flagMat = new THREE.MeshStandardMaterial({
      color: 0xf5a623,
      emissive: 0xf5a623,
      emissiveIntensity: 1.6,
      roughness: 0.3,
    });
    const beamMat = new THREE.MeshBasicMaterial({
      color: 0xffc864,
      transparent: true,
      opacity: 0.24,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffbb55,
      transparent: true,
      opacity: 0.72,
      side: THREE.DoubleSide,
    });

    for (let i = 0; i < this.checkpoints.length; i++) {
      const cp = this.checkpoints[i];
      const gate = new THREE.Group();
      gate.position.set(cp.x, cp.y, cp.z);

      // Pair of rugged trailhead marker posts
      const postL = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 5.2, 6), timberMat);
      postL.position.set(-5.6, 2.6, 0);
      postL.castShadow = true;
      gate.add(postL);

      const postR = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.24, 5.2, 6), timberMat);
      postR.position.set(5.6, 2.6, 0);
      postR.castShadow = true;
      gate.add(postR);

      // Overhead glowing banner bar on final summit & timber crossbar on trail gates
      const bar = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.36, 0.28), flagMat);
      bar.position.set(0, 5.0, 0);
      gate.add(bar);

      // Ground target ring
      const ring = new THREE.Mesh(new THREE.RingGeometry(cp.radius * 0.52, cp.radius * 0.62, 32), ringMat);
      ring.rotation.x = -Math.PI / 2;
      ring.position.y = 0.22;
      gate.add(ring);

      // Vertical sky beacon column so player can spot next trail gate through pine trees!
      const beam = new THREE.Mesh(
        new THREE.CylinderGeometry(1.1, 2.2, 64, 12, 1, true),
        beamMat
      );
      beam.position.y = 32;
      gate.add(beam);

      // Face gate roughly toward next checkpoint (or previous for last)
      const prev = this.checkpoints[Math.max(0, i - 1)];
      const next = this.checkpoints[Math.min(this.checkpoints.length - 1, i + 1)];
      const yaw = Math.atan2(next.x - prev.x, next.z - prev.z);
      gate.rotation.y = yaw;

      this.group.add(gate);
      this.beaconMeshes.push(gate);
    }
  }

  private updateGateVisibility(): void {
    for (let i = 0; i < this.beaconMeshes.length; i++) {
      this.beaconMeshes[i].visible = !this.status.finished && i === this.status.currentIndex;
    }
  }

  restart(): void {
    this.status.active = false;
    this.status.finished = false;
    this.status.currentIndex = 0;
    this.status.elapsedSec = 0;
    this.status.nextName = this.checkpoints[0]?.name ?? '';
    this.updateGateVisibility();
    eventBus.emit('toast', { message: 'Summit Trail Reset — Reach Gate 1', durationMs: 2200 });
  }

  update(dt: number, playerPos: THREE.Vector3, isPlaying: boolean): void {
    this.pulseTime += dt;
    if (this.status.active && !this.status.finished && isPlaying) {
      this.status.elapsedSec += dt;
    }

    if (this.status.finished || this.checkpoints.length === 0) return;

    const cp = this.checkpoints[this.status.currentIndex];
    const dx = playerPos.x - cp.x;
    const dz = playerPos.z - cp.z;
    const dist = Math.hypot(dx, dz);
    this.status.nextDistM = dist;
    this.status.nextName = cp.name;

    // Gentle vertical beacon breathing
    const gate = this.beaconMeshes[this.status.currentIndex];
    if (gate && gate.visible) {
      const pulse = 0.92 + Math.sin(this.pulseTime * 3.0) * 0.08;
      gate.children[3].scale.set(pulse, 1, pulse); // beam
    }

    if (isPlaying && dist <= cp.radius) {
      if (this.status.currentIndex === 0) {
        this.status.active = true;
        this.status.elapsedSec = 0;
        eventBus.emit('toast', {
          message: `Trail Run Started! Reach ${this.checkpoints[1].name}`,
          durationMs: 2600,
        });
      }

      if (this.status.currentIndex < this.checkpoints.length - 1) {
        this.status.currentIndex++;
        this.updateGateVisibility();
        const nextCp = this.checkpoints[this.status.currentIndex];
        if (this.status.currentIndex > 1) {
          eventBus.emit('toast', {
            message: `Gate ${this.status.currentIndex}/${this.checkpoints.length} — Next: ${nextCp.name}`,
            durationMs: 2200,
          });
        }
      } else {
        // Finished summit climb!
        this.status.active = false;
        this.status.finished = true;
        const timeSec = this.status.elapsedSec;
        const isRecord = this.status.bestTimeSec === null || timeSec < this.status.bestTimeSec;
        if (isRecord) {
          this.status.bestTimeSec = timeSec;
          try {
            localStorage.setItem(BEST_TIME_KEY, timeSec.toFixed(2));
          } catch {
            // Ignore
          }
        }
        const mm = Math.floor(timeSec / 60);
        const ss = (timeSec % 60).toFixed(1).padStart(4, '0');
        eventBus.emit('toast', {
          message: `SUMMIT CONQUERED! ${mm}:${ss}${isRecord ? ' (NEW RECORD!)' : ''}`,
          durationMs: 5000,
        });
        this.updateGateVisibility();
      }
    }
  }

  dispose(): void {
    this.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) {
        (obj as THREE.Mesh).geometry?.dispose();
        ((obj as THREE.Mesh).material as THREE.Material)?.dispose();
      }
    });
  }
}
