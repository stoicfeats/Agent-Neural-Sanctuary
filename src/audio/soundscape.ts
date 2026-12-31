/**
 * Procedural Web Audio API Japanese Lofi / Pentatonic Ambient Soundscape.
 * Zero external assets — synthesizes Hirajoshi/Yo pentatonic koto/piano notes,
 * warm dusk pad drones, gentle filtered breeze/rain texture, and bamboo chime SFX.
 */

// Yo / Japanese Pentatonic scale frequencies (D4 -> A5)
const PENTATONIC_MELODY = [
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  493.88, // B4
  587.33, // D5
  659.25, // E5
  783.99, // G5
];

const BASS_PROGRESSION = [
  146.83, // D3
  123.47, // B2
  110.0,  // A2
  130.81, // C3
];

export type ChimeKind = 'select' | 'approve' | 'pulse' | 'spawn';

export class KoyoSoundscape {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private sfxGain: GainNode | null = null;
  private delayNode: DelayNode | null = null;
  private noiseSource: AudioBufferSourceNode | null = null;
  private schedulerId: number | null = null;
  private isPlaying = false;
  private volume = 0.45;
  private muteSfx = false;
  private chordStep = 0;

  private ensureContext(): AudioContext {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      return this.ctx;
    }

    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.value = this.volume;
    master.connect(ctx.destination);
    this.masterGain = master;

    const musicBus = ctx.createGain();
    musicBus.gain.value = 0.9;
    musicBus.connect(master);
    this.musicGain = musicBus;

    const sfxBus = ctx.createGain();
    sfxBus.gain.value = this.muteSfx ? 0 : 0.7;
    sfxBus.connect(master);
    this.sfxGain = sfxBus;

    // Gentle stereo-ish feedback delay for warm temple reverb tail
    const delay = ctx.createDelay(1.2);
    delay.delayTime.value = 0.42;
    const feedback = ctx.createGain();
    feedback.gain.value = 0.34;
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.value = 1400;

    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(musicBus);
    this.delayNode = delay;

    return ctx;
  }

  private startAmbientNoise(ctx: AudioContext): void {
    if (this.noiseSource || !this.musicGain) return;
    const length = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Soft pink-ish filtered breeze / distant rain texture
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.01) * 0.14;
    }

    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 620;

    const gain = ctx.createGain();
    gain.gain.value = 0.0;
    gain.gain.linearRampToValueAtTime(0.32, ctx.currentTime + 1.8);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(this.musicGain);
    src.start();
    this.noiseSource = src;
  }

  private playKotoNote(freq: number, time: number, duration: number, velocity: number): void {
    if (!this.ctx || !this.musicGain || !this.delayNode) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, time);

    const harmonic = ctx.createOscillator();
    harmonic.type = 'sine';
    harmonic.frequency.setValueAtTime(freq * 2, time);

    const hGain = ctx.createGain();
    hGain.gain.value = 0.14;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 4.2, time);
    filter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.15), time + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(velocity, time + 0.035);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    harmonic.connect(hGain);
    hGain.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);
    env.connect(this.delayNode);

    osc.start(time);
    harmonic.start(time);
    osc.stop(time + duration + 0.1);
    harmonic.stop(time + duration + 0.1);
  }

  private playWarmPad(freq: number, time: number, duration: number): void {
    if (!this.ctx || !this.musicGain) return;
    const ctx = this.ctx;

    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, time);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 460;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, time);
    env.gain.linearRampToValueAtTime(0.11, time + 1.4);
    env.gain.linearRampToValueAtTime(0.08, time + duration - 1.2);
    env.gain.exponentialRampToValueAtTime(0.0001, time + duration);

    osc.connect(filter);
    filter.connect(env);
    env.connect(this.musicGain);

    osc.start(time);
    osc.stop(time + duration + 0.1);
  }

  private schedulePhrase = (): void => {
    if (!this.isPlaying || !this.ctx) return;
    const now = this.ctx.currentTime;
    const bassFreq = BASS_PROGRESSION[this.chordStep % BASS_PROGRESSION.length];
    this.chordStep += 1;

    // Slow warm bass pad
    this.playWarmPad(bassFreq, now, 5.4);
    this.playWarmPad(bassFreq * 1.5, now + 0.25, 5.1);

    // Sparse slow lofi koto melody notes
    const noteCount = 2 + Math.floor(Math.random() * 2);
    for (let i = 0; i < noteCount; i++) {
      const idx = Math.floor(Math.random() * PENTATONIC_MELODY.length);
      const offset = 0.3 + i * (1.25 + Math.random() * 0.45);
      this.playKotoNote(
        PENTATONIC_MELODY[idx],
        now + offset,
        2.6 + Math.random() * 1.0,
        0.13 + Math.random() * 0.05,
      );
    }
  };

  public togglePlay(): boolean {
    if (this.isPlaying) {
      this.pause();
      return false;
    }
    this.play();
    return true;
  }

  public play(): void {
    const ctx = this.ensureContext();
    this.isPlaying = true;
    this.startAmbientNoise(ctx);
    if (this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(ctx.currentTime);
      this.musicGain.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 0.6);
    }
    this.schedulePhrase();
    if (this.schedulerId !== null) window.clearInterval(this.schedulerId);
    this.schedulerId = window.setInterval(this.schedulePhrase, 4800);
  }

  public pause(): void {
    this.isPlaying = false;
    if (this.schedulerId !== null) {
      window.clearInterval(this.schedulerId);
      this.schedulerId = null;
    }
    if (this.ctx && this.musicGain) {
      this.musicGain.gain.cancelScheduledValues(this.ctx.currentTime);
      this.musicGain.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.4);
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
    }
  }

  public setMuteSfx(muted: boolean): void {
    this.muteSfx = muted;
    if (this.ctx && this.sfxGain) {
      this.sfxGain.gain.setTargetAtTime(muted ? 0 : 0.7, this.ctx.currentTime, 0.03);
    }
  }

  /**
   * Subtle wooden wind-chime / bamboo clack when selecting an agent or acting.
   */
  public playChime(kind: ChimeKind = 'select'): void {
    if (this.muteSfx) return;
    if (!this.ctx) {
      // Only create AudioContext on direct user gesture
      this.ensureContext();
    }
    const ctx = this.ctx;
    if (!ctx || !this.sfxGain) return;
    const now = ctx.currentTime;

    const freqs =
      kind === 'approve'
        ? [587.33, 783.99, 987.77]
        : kind === 'spawn'
          ? [440, 587.33, 880]
          : kind === 'pulse'
            ? [523.25, 659.25]
            : [659.25];

    freqs.forEach((f, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(f, now + i * 0.065);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, now + i * 0.065);
      env.gain.linearRampToValueAtTime(0.11, now + i * 0.065 + 0.01);
      env.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.065 + 0.52);

      osc.connect(env);
      env.connect(this.sfxGain!);
      osc.start(now + i * 0.065);
      osc.stop(now + i * 0.065 + 0.6);
    });
  }

  public dispose(): void {
    this.pause();
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
      } catch {
        // already stopped
      }
      this.noiseSource = null;
    }
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
