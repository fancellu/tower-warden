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
