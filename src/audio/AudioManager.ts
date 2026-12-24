import { GameSettings } from '../core/EventBus';
import { SurfaceType } from '../physics/VehiclePhysics';

/**
 * Procedural Web Audio API sound engine synthesizing:
 * - Distinct Cadillac Escalade 6.2L V8 rumble vs Lexus LX 600 3.5L Twin-Turbo V6 + turbo spool
 * - Tire scrub & skid sounds modulated by surface type (asphalt/gravel/grass)
 * - Brake hiss & aerodynamic wind rush
 * - Collision impact transients
 * - Turn indicator relay clicks & door latch sounds
 * - Subtle Alpine nature wind ambience
 */
export class AudioManager {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private engineGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private ambientGain: GainNode | null = null;

  // Engine oscillator graph
  private engOsc1: OscillatorNode | null = null;
  private engOsc2: OscillatorNode | null = null;
  private engSub: OscillatorNode | null = null;
  private turboOsc: OscillatorNode | null = null;
  private turboGain: GainNode | null = null;
  private engFilter: BiquadFilterNode | null = null;
  private engLevel: GainNode | null = null;

  // Tire skid & road noise
  private tireFilter: BiquadFilterNode | null = null;
  private tireGain: GainNode | null = null;
  private windFilter: BiquadFilterNode | null = null;
  private windGain: GainNode | null = null;
  private ambientWindGain: GainNode | null = null;

  private profile: 'v8_na' | 'v6_tt' = 'v8_na';
  private unlocked = false;
  private muted = false;
  private settings: Pick<GameSettings, 'masterVolume' | 'engineVolume' | 'sfxVolume' | 'ambientVolume'> = {
    masterVolume: 0.8,
    engineVolume: 0.85,
    sfxVolume: 0.8,
    ambientVolume: 0.55,
  };

  private collisionCooldown = 0;

  unlock(): void {
    if (this.unlocked) {
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.ctx = new AudioCtx();
    this.unlocked = true;

    this.masterGain = this.ctx.createGain();
    this.masterGain.connect(this.ctx.destination);

    this.engineGain = this.ctx.createGain();
    this.engineGain.connect(this.masterGain);

    this.sfxGain = this.ctx.createGain();
    this.sfxGain.connect(this.masterGain);

    this.ambientGain = this.ctx.createGain();
    this.ambientGain.connect(this.masterGain);

    this.buildEngineGraph();
    this.buildNoiseGraph();
    this.applyVolumes();
  }

  private buildEngineGraph(): void {
    if (!this.ctx || !this.engineGain) return;

    this.engFilter = this.ctx.createBiquadFilter();
    this.engFilter.type = 'lowpass';
    this.engFilter.frequency.value = 260;
    this.engFilter.Q.value = 2.4;

    this.engLevel = this.ctx.createGain();
    this.engLevel.gain.value = 0.22;

    // Gentle warm waveshaper for exhaust character
    const shaper = this.ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const x = (i / 128) - 1;
      curve[i] = Math.tanh(x * 1.8);
    }
    shaper.curve = curve;

    this.engOsc1 = this.ctx.createOscillator();
    this.engOsc1.type = 'sawtooth';
    this.engOsc1.frequency.value = 46;

    this.engOsc2 = this.ctx.createOscillator();
    this.engOsc2.type = 'triangle';
    this.engOsc2.frequency.value = 92;

    this.engSub = this.ctx.createOscillator();
    this.engSub.type = 'sine';
    this.engSub.frequency.value = 23;

    const osc2Gain = this.ctx.createGain();
    osc2Gain.gain.value = 0.55;
    const subGain = this.ctx.createGain();
    subGain.gain.value = 0.72;

    this.engOsc1.connect(shaper);
    this.engOsc2.connect(osc2Gain);
    osc2Gain.connect(shaper);
    this.engSub.connect(subGain);
    subGain.connect(this.engFilter);
    shaper.connect(this.engFilter);
    this.engFilter.connect(this.engLevel);
    this.engLevel.connect(this.engineGain);

    // Twin-turbo whine oscillator (audible on Lexus LX 600 under throttle)
    this.turboOsc = this.ctx.createOscillator();
    this.turboOsc.type = 'sine';
    this.turboOsc.frequency.value = 1800;
    this.turboGain = this.ctx.createGain();
    this.turboGain.gain.value = 0;
    this.turboOsc.connect(this.turboGain);
    this.turboGain.connect(this.engineGain);

    this.engOsc1.start();
    this.engOsc2.start();
    this.engSub.start();
    this.turboOsc.start();
  }

  private buildNoiseGraph(): void {
    if (!this.ctx || !this.sfxGain || !this.ambientGain) return;

    // 2-second looping noise buffer shared by tire skid, wind, and nature ambience
    const sr = this.ctx.sampleRate;
    const len = sr * 2;
    const buf = this.ctx.createBuffer(1, len, sr);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }

    // Tire skid / gravel noise
    const tireSrc = this.ctx.createBufferSource();
    tireSrc.buffer = buf;
    tireSrc.loop = true;
    this.tireFilter = this.ctx.createBiquadFilter();
    this.tireFilter.type = 'bandpass';
    this.tireFilter.frequency.value = 1150;
    this.tireFilter.Q.value = 4.0;
    this.tireGain = this.ctx.createGain();
    this.tireGain.gain.value = 0;
    tireSrc.connect(this.tireFilter);
    this.tireFilter.connect(this.tireGain);
    this.tireGain.connect(this.sfxGain);
    tireSrc.start();

    // Speed wind rush
    const windSrc = this.ctx.createBufferSource();
    windSrc.buffer = buf;
    windSrc.loop = true;
    this.windFilter = this.ctx.createBiquadFilter();
    this.windFilter.type = 'lowpass';
    this.windFilter.frequency.value = 340;
    this.windGain = this.ctx.createGain();
    this.windGain.gain.value = 0;
    windSrc.connect(this.windFilter);
    this.windFilter.connect(this.windGain);
    this.windGain.connect(this.sfxGain);
    windSrc.start();

    // Soft Alpine meadow ambient breeze
    const ambSrc = this.ctx.createBufferSource();
    ambSrc.buffer = buf;
    ambSrc.loop = true;
    const ambFilter = this.ctx.createBiquadFilter();
    ambFilter.type = 'bandpass';
    ambFilter.frequency.value = 260;
    ambFilter.Q.value = 0.8;
    this.ambientWindGain = this.ctx.createGain();
    this.ambientWindGain.gain.value = 0.045;
    ambSrc.connect(ambFilter);
    ambFilter.connect(this.ambientWindGain);
    this.ambientWindGain.connect(this.ambientGain);
    ambSrc.start();
  }

  setProfile(profile: 'v8_na' | 'v6_tt'): void {
    this.profile = profile;
  }

  applySettings(settings: GameSettings): void {
    this.settings = {
      masterVolume: settings.masterVolume,
      engineVolume: settings.engineVolume,
      sfxVolume: settings.sfxVolume,
      ambientVolume: settings.ambientVolume,
    };
    this.applyVolumes();
  }

  setPaused(paused: boolean): void {
    this.muted = paused;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.masterGain || !this.engineGain || !this.sfxGain || !this.ambientGain) return;
    const now = this.ctx.currentTime;
    const master = this.muted ? 0 : this.settings.masterVolume;
    this.masterGain.gain.setTargetAtTime(master, now, 0.05);
    this.engineGain.gain.setTargetAtTime(this.settings.engineVolume, now, 0.05);
    this.sfxGain.gain.setTargetAtTime(this.settings.sfxVolume, now, 0.05);
    this.ambientGain.gain.setTargetAtTime(this.settings.ambientVolume, now, 0.05);
  }

  update(
    dt: number,
    rpm: number,
    maxRpm: number,
    throttle: number,
    speedKmh: number,
    skidIntensity: number,
    surface: SurfaceType,
    isCockpit: boolean,
    collisionImpulse: number
  ): void {
    if (!this.ctx || !this.unlocked || this.muted) return;

    const now = this.ctx.currentTime;
    const rpmNorm = Math.max(0, Math.min(1, (rpm - 650) / Math.max(1000, maxRpm - 650)));

    // Cabin sound insulation in cockpit view (real luxury SUV acoustics!)
    const cabinDamp = isCockpit ? 0.62 : 1.0;

    if (this.engOsc1 && this.engOsc2 && this.engSub && this.engFilter && this.engLevel) {
      if (this.profile === 'v8_na') {
        // Cadillac 6.2L V8: deep throaty firing order (4 fires per rev)
        const baseFreq = (rpm / 60) * 2.0; // fundamental rumble
        this.engOsc1.frequency.setTargetAtTime(baseFreq, now, 0.035);
        this.engOsc2.frequency.setTargetAtTime(baseFreq * 1.98, now, 0.035); // slight cross-plane detune!
        this.engSub.frequency.setTargetAtTime(baseFreq * 0.5, now, 0.035);
        const cutoff = (170 + rpmNorm * 680 + throttle * 380) * (isCockpit ? 0.65 : 1.0);
        this.engFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
        this.engLevel.gain.setTargetAtTime((0.16 + throttle * 0.14 + rpmNorm * 0.1) * cabinDamp, now, 0.05);
        this.turboGain?.gain.setTargetAtTime(0, now, 0.08);
      } else {
        // Lexus 3.5L Twin-Turbo V6: silky higher harmonic + refined twin-turbo spool
        const baseFreq = (rpm / 60) * 1.5;
        this.engOsc1.frequency.setTargetAtTime(baseFreq * 1.35, now, 0.03);
        this.engOsc2.frequency.setTargetAtTime(baseFreq * 3.0, now, 0.03);
        this.engSub.frequency.setTargetAtTime(baseFreq * 0.75, now, 0.03);
        const cutoff = (210 + rpmNorm * 720 + throttle * 320) * (isCockpit ? 0.58 : 1.0);
        this.engFilter.frequency.setTargetAtTime(cutoff, now, 0.04);
        this.engLevel.gain.setTargetAtTime((0.14 + throttle * 0.11 + rpmNorm * 0.09) * cabinDamp, now, 0.05);

        if (this.turboOsc && this.turboGain) {
          const boost = Math.max(0, throttle * 0.8 + rpmNorm * 0.4 - 0.25);
          this.turboOsc.frequency.setTargetAtTime(1600 + rpmNorm * 2200 + throttle * 750, now, 0.08);
          this.turboGain.gain.setTargetAtTime(boost * 0.022 * cabinDamp, now, 0.08);
        }
      }
    }

    // Tire scrub / off-road gravel texture
    if (this.tireFilter && this.tireGain) {
      const offroadRoll = surface === 'asphalt' ? 0 : Math.min(0.28, (speedKmh / 65) * 0.24);
      const totalTire = Math.min(1, skidIntensity * 0.85 + offroadRoll);
      const centerFreq =
        surface === 'asphalt' ? 1280 + skidIntensity * 450 : surface === 'gravel' ? 620 : 420;
      const q = surface === 'asphalt' ? 5.2 : 1.4;
      this.tireFilter.frequency.setTargetAtTime(centerFreq, now, 0.05);
      this.tireFilter.Q.setTargetAtTime(q, now, 0.05);
      this.tireGain.gain.setTargetAtTime(totalTire * 0.22 * cabinDamp, now, 0.04);
    }

    // Aerodynamic wind rush
    if (this.windFilter && this.windGain) {
      const speedNorm = Math.min(1, speedKmh / 180);
      this.windFilter.frequency.setTargetAtTime(220 + speedNorm * 950, now, 0.08);
      this.windGain.gain.setTargetAtTime(speedNorm * speedNorm * 0.18 * (isCockpit ? 0.48 : 1.0), now, 0.08);
    }

    // Collision transient
    this.collisionCooldown = Math.max(0, this.collisionCooldown - dt);
    if (collisionImpulse > 0.15 && this.collisionCooldown <= 0) {
      this.playCollisionImpact(collisionImpulse);
      this.collisionCooldown = 0.28;
    }
  }

  playCollisionImpact(intensity: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(115 + intensity * 40, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.18);
    gain.gain.setValueAtTime(Math.min(0.55, 0.18 + intensity * 0.4), now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.23);
  }

  playIndicatorClick(high: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(high ? 1320 : 980, now);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.0005, now + 0.025);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.03);
  }

  playDoorLatch(opening: boolean): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(opening ? 190 : 120, now);
    osc.frequency.exponentialRampToValueAtTime(opening ? 95 : 55, now + 0.09);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  dispose(): void {
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
