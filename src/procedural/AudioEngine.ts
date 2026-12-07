import type { DamageType } from '../data/towers';
import type { ResonanceZone } from '../sim/ResonanceSystem';

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private muted = false;
  private musicEnabled = true;
  private step = 0;
  private musicTimer: number | null = null;
  private currentZone: ResonanceZone = 'neutral';
  private bossActive = false;
  private lastDeathSfx = -1;
  private noiseBuffer: AudioBuffer | null = null;

  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AC =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : 0.45;
      this.masterGain.connect(this.ctx.destination);

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled ? 0.34 : 0;
      this.musicGain.connect(this.masterGain);

      this.sfxGain = this.ctx.createGain();
      this.sfxGain.gain.value = 0.65;
      this.sfxGain.connect(this.masterGain);

      this.startSequencer();
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.45, this.ctx.currentTime, 0.03);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMood(zone: ResonanceZone, bossActive: boolean): void {
    this.currentZone = zone;
    this.bossActive = bossActive;
  }

  private startSequencer(): void {
    if (this.musicTimer !== null) return;
    // 108 BPM 16th-note pulse (~138ms)
    this.musicTimer = window.setInterval(() => {
      if (!this.ctx || !this.musicGain || this.ctx.state !== 'running' || this.muted) return;
      this.playSequencerStep(this.step++);
    }, 139);
  }

  private playSequencerStep(step: number): void {
    if (!this.ctx || !this.musicGain) return;
    const now = this.ctx.currentTime;

    // D Dorian / Synthwave minor progression: Dm -> Bb -> C -> Am
    const roots = [73.42, 58.27, 65.41, 55.0]; // D2, Bb1, C2, A1
    const chordIdx = Math.floor(step / 16) % roots.length;
    const root = roots[chordIdx];

    // Driving 8th-note synthwave bass
    if (step % 2 === 0) {
      const osc = this.ctx.createOscillator();
      const filter = this.ctx.createBiquadFilter();
      const gain = this.ctx.createGain();

      osc.type = this.currentZone === 'dark' ? 'sawtooth' : 'triangle';
      const oct = step % 4 === 2 ? 2 : 1;
      osc.frequency.setValueAtTime(root * oct, now);

      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(
        this.bossActive ? 1100 : this.currentZone === 'light' ? 880 : 560,
        now
      );

      gain.gain.setValueAtTime(0.22, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);

      osc.connect(filter);
      filter.connect(gain);
      gain.connect(this.musicGain);
      osc.start(now);
      osc.stop(now + 0.14);
    }

    // Blade Runner warm CS-80 pad on downbeats
    if (step % 16 === 0) {
      for (const ratio of [1, 1.498, 1.78]) {
        const pad = this.ctx.createOscillator();
        const padFilter = this.ctx.createBiquadFilter();
        const padGain = this.ctx.createGain();
        pad.type = 'sawtooth';
        pad.frequency.setValueAtTime(root * 2 * ratio, now);
        pad.detune.setValueAtTime((Math.random() - 0.5) * 14, now);

        padFilter.type = 'lowpass';
        padFilter.frequency.setValueAtTime(this.currentZone === 'light' ? 1400 : 760, now);

        padGain.gain.setValueAtTime(0.001, now);
        padGain.gain.linearRampToValueAtTime(0.075, now + 0.35);
        padGain.gain.exponentialRampToValueAtTime(0.001, now + 2.1);

        pad.connect(padFilter);
        padFilter.connect(padGain);
        padGain.connect(this.musicGain);
        pad.start(now);
        pad.stop(now + 2.15);
      }
    }

    // Kick & gated synth snare
    if (step % 4 === 0) {
      const kick = this.ctx.createOscillator();
      const kGain = this.ctx.createGain();
      kick.type = 'sine';
      kick.frequency.setValueAtTime(115, now);
      kick.frequency.exponentialRampToValueAtTime(36, now + 0.11);
      kGain.gain.setValueAtTime(0.28, now);
      kGain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      kick.connect(kGain);
      kGain.connect(this.musicGain);
      kick.start(now);
      kick.stop(now + 0.13);
    }

    if (step % 8 === 4 && (this.bossActive || this.currentZone !== 'neutral')) {
      // Shimmering synth lead accent
      const lead = this.ctx.createOscillator();
      const lGain = this.ctx.createGain();
      lead.type = 'square';
      const leadNotes = [293.66, 349.23, 392.0, 440.0, 523.25];
      lead.frequency.setValueAtTime(leadNotes[step % leadNotes.length], now);
      lGain.gain.setValueAtTime(0.045, now);
      lGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
      lead.connect(lGain);
      lGain.connect(this.musicGain);
      lead.start(now);
      lead.stop(now + 0.24);
    }
  }

  public playAttack(type: DamageType): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();

    if (type === 'electricity') {
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(210, now + 0.09);
      gain.gain.setValueAtTime(0.1, now);
    } else if (type === 'cold') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1280, now);
      osc.frequency.exponentialRampToValueAtTime(640, now + 0.11);
      gain.gain.setValueAtTime(0.08, now);
    } else if (type === 'fire') {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(65, now + 0.14);
      gain.gain.setValueAtTime(0.14, now);
    } else if (type === 'poison') {
      osc.type = 'square';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(300, now + 0.07);
      gain.gain.setValueAtTime(0.06, now);
    } else if (type === 'control') {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(320, now);
      osc.frequency.exponentialRampToValueAtTime(960, now + 0.15);
      gain.gain.setValueAtTime(0.11, now);
    } else {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(620, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
      gain.gain.setValueAtTime(0.08, now);
    }

    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + 0.16);
  }

  /**
   * Enemy death: a filtered noise crack over a falling sine thump, deeper and longer for big
   * enemies and bosses. Throttled so a swarm wiped by one AoE reads as one hit, not a buzz.
   */
  public playEnemyDeath(isBoss: boolean, scale: number): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    if (!isBoss && now - this.lastDeathSfx < 0.06) return;
    this.lastDeathSfx = now;

    const dur = isBoss ? 1.1 : 0.16 + scale * 0.18;
    const vol = isBoss ? 0.32 : 0.09 + scale * 0.08;

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.getNoiseBuffer(this.ctx);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(isBoss ? 2400 : 5200 - scale * 2600, now);
    filter.frequency.exponentialRampToValueAtTime(isBoss ? 120 : 400, now + dur);
    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(vol, now);
    nGain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.sfxGain);
    noise.start(now);
    noise.stop(now + dur + 0.02);

    const thump = this.ctx.createOscillator();
    thump.type = 'sine';
    thump.frequency.setValueAtTime(isBoss ? 140 : 320 - scale * 160, now);
    thump.frequency.exponentialRampToValueAtTime(isBoss ? 28 : 55, now + dur * 0.8);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(vol * 1.3, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + dur * 0.8);
    thump.connect(tGain);
    tGain.connect(this.sfxGain);
    thump.start(now);
    thump.stop(now + dur);
  }

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (!this.noiseBuffer) {
      const len = Math.floor(ctx.sampleRate * 2.5);
      this.noiseBuffer = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = this.noiseBuffer.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    }
    return this.noiseBuffer;
  }

  /** Filtered noise with a cutoff sweep, starting `at` seconds from now. */
  private noiseSweep(at: number, dur: number, f0: number, f1: number, vol: number, type: BiquadFilterType = 'lowpass'): void {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + at;
    const src = this.ctx.createBufferSource();
    src.buffer = this.getNoiseBuffer(this.ctx);
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(f0, t0);
    filter.frequency.exponentialRampToValueAtTime(f1, t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.sfxGain);
    src.start(t0);
    src.stop(t0 + dur + 0.02);
  }

  /** Oscillator pitch sweep with optional attack, starting `at` seconds from now. */
  private sweep(at: number, dur: number, f0: number, f1: number, type: OscillatorType, vol: number, attack = 0.005): void {
    if (!this.ctx || !this.sfxGain) return;
    const t0 = this.ctx.currentTime + at;
    const osc = this.ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + attack);
    g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
    osc.connect(g);
    g.connect(this.sfxGain);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  }

  /** Signature sound for each Resonance power / active module. */
  public playPower(
    kind: 'orbital' | 'orbital_small' | 'surge' | 'emp' | 'eclipse' | 'restore' | 'overclock' | 'fusion' | 'timestop'
  ): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    switch (kind) {
      case 'orbital_small':
        // Railgun / Helios: short charge zip into a tight crack
        this.sweep(0, 0.08, 700, 2600, 'sine', 0.07);
        this.noiseSweep(0.06, 0.5, 5000, 200, 0.2);
        this.sweep(0.06, 0.4, 160, 40, 'sine', 0.25);
        break;
      case 'timestop':
        // Tape-stop: everything winds down, then a glassy tick
        this.sweep(0, 0.6, 880, 60, 'triangle', 0.1, 0.01);
        this.sweep(0, 0.6, 660, 45, 'sine', 0.08, 0.01);
        this.sweep(0.55, 0.25, 2400, 2350, 'sine', 0.06);
        break;
      case 'fusion':
        // Two tones spiral together into a chord, then a bright bloom
        this.sweep(0, 0.6, 220, 440, 'sawtooth', 0.07, 0.05);
        this.sweep(0, 0.6, 880, 440, 'sawtooth', 0.07, 0.05);
        this.noiseSweep(0, 0.6, 400, 6000, 0.08, 'bandpass');
        [440, 554, 659, 880].forEach((f) => this.sweep(0.6, 1.1, f, f, 'triangle', 0.08, 0.01));
        this.sweep(0.6, 0.8, 120, 40, 'sine', 0.35);
        break;
      case 'orbital':
        // Charge whine, then a heavy boom with a bright shimmer tail
        this.sweep(0, 0.14, 500, 2400, 'sine', 0.12);
        this.noiseSweep(0.1, 1.5, 3800, 90, 0.42);
        this.sweep(0.1, 1.0, 110, 28, 'sine', 0.5);
        this.sweep(0.1, 0.8, 1400, 500, 'triangle', 0.08, 0.02);
        break;
      case 'surge':
        // Inhale (rising filtered noise), then a crackling electric slam
        this.noiseSweep(0, 0.22, 300, 3000, 0.18, 'bandpass');
        this.sweep(0.22, 0.55, 1600, 50, 'sawtooth', 0.16);
        this.noiseSweep(0.22, 0.6, 6000, 300, 0.3, 'highpass');
        this.sweep(0.22, 0.7, 90, 30, 'sine', 0.45);
        break;
      case 'emp':
        this.sweep(0, 0.9, 900, 40, 'square', 0.1);
        this.noiseSweep(0, 0.5, 8000, 1200, 0.22, 'highpass');
        this.sweep(0, 0.6, 140, 35, 'sine', 0.4);
        break;
      case 'eclipse':
        // Ominous drone, then a deep blast
        this.sweep(0, 1.8, 55, 32, 'sawtooth', 0.18, 0.15);
        this.sweep(0, 1.8, 82, 49, 'sawtooth', 0.1, 0.15);
        this.noiseSweep(0.18, 1.8, 2600, 60, 0.45);
        this.sweep(0.18, 1.4, 120, 25, 'sine', 0.55);
        break;
      case 'restore':
        // Ascending chime arpeggio over a soft swell
        [523, 659, 784, 1046, 1318].forEach((f, i) => this.sweep(i * 0.07, 0.6, f, f * 1.01, 'sine', 0.1, 0.01));
        this.noiseSweep(0, 1.0, 1200, 5000, 0.06, 'bandpass');
        break;
      case 'overclock':
        this.sweep(0, 0.5, 110, 880, 'sawtooth', 0.12, 0.02);
        [0.12, 0.2, 0.28, 0.36].forEach((t, i) => this.sweep(t, 0.06, 1200 + i * 300, 1300 + i * 300, 'square', 0.05));
        break;
    }
  }

  public playBuild(): void {
    this.playTone(330, 660, 0.14, 'triangle', 0.15);
  }

  public playBreach(): void {
    this.playTone(130, 42, 0.35, 'sawtooth', 0.24);
  }

  public playBossHorn(): void {
    this.playTone(110, 108, 0.85, 'sawtooth', 0.22);
  }

  public playUiClick(): void {
    this.playTone(760, 920, 0.05, 'sine', 0.09);
  }

  private playTone(
    f0: number,
    f1: number,
    dur: number,
    type: OscillatorType,
    vol: number
  ): void {
    if (!this.ctx || !this.sfxGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(f0, now);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, f1), now + dur);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(this.sfxGain);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  public dispose(): void {
    if (this.musicTimer !== null) {
      clearInterval(this.musicTimer);
      this.musicTimer = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
