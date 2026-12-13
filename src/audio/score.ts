export type MusicMood = 'peace' | 'siege' | 'ended';

const SCHEDULER_INTERVAL_MS = 180;
const LOOKAHEAD_SEC = 0.42;
const PEACE_STEP_SEC = 60 / 96 / 2; // 96 BPM eighth-note grid (0.3125s per step)
const SIEGE_STEP_SEC = 60 / 120 / 2; // 120 BPM eighth-note grid (0.25s per step)
const SUITE_STEPS = 32;

/**
 * Exact frequencies (Hz) spanning D-Dorian medieval folk scale (D, E, F, G, A, B, C)
 * plus Phrygian/minor accidentals (Eb, Bb) for the Siege suite.
 */
const NOTE = {
  Bb1: 58.27,
  C2: 65.41,
  D2: 73.42,
  Eb2: 77.78,
  E2: 82.41,
  F2: 87.31,
  G2: 98.0,
  A2: 110.0,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  Eb3: 155.56,
  E3: 164.81,
  F3: 174.61,
  G3: 196.0,
  A3: 220.0,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  F4: 349.23,
  G4: 392.0,
  A4: 440.0,
  Bb4: 466.16,
  B4: 493.88,
  C5: 523.25,
  D5: 587.33,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  A5: 880.0,
} as const;

interface ChordDef {
  readonly bass: number;
  readonly harpNotes: readonly number[];
  readonly luteArp: readonly [number, number, number, number];
}

/**
 * Peace Suite (96 BPM — "Under the Valley Oak" / "Courtyard Mandolins")
 * 8-chord D-Dorian progression (4 eighth-note steps per bar = 32 steps total):
 * Dm -> C -> G -> Dm -> F -> C -> Am -> Dm
 */
const PEACE_CHORDS: readonly ChordDef[] = [
  { bass: NOTE.D3, harpNotes: [NOTE.D3, NOTE.A3, NOTE.D4, NOTE.F4], luteArp: [NOTE.D4, NOTE.A3, NOTE.F4, NOTE.D4] },
  { bass: NOTE.C3, harpNotes: [NOTE.C3, NOTE.G3, NOTE.C4, NOTE.E4], luteArp: [NOTE.C4, NOTE.G3, NOTE.E4, NOTE.C4] },
  { bass: NOTE.G2, harpNotes: [NOTE.G3, NOTE.B3, NOTE.D4, NOTE.G4], luteArp: [NOTE.G4, NOTE.D4, NOTE.B3, NOTE.D4] },
  { bass: NOTE.D3, harpNotes: [NOTE.D3, NOTE.A3, NOTE.D4, NOTE.F4], luteArp: [NOTE.D4, NOTE.A3, NOTE.E4, NOTE.F4] },
  { bass: NOTE.F2, harpNotes: [NOTE.F3, NOTE.C4, NOTE.F4, NOTE.A4], luteArp: [NOTE.F4, NOTE.C4, NOTE.A4, NOTE.F4] },
  { bass: NOTE.C3, harpNotes: [NOTE.C3, NOTE.G3, NOTE.C4, NOTE.E4], luteArp: [NOTE.E4, NOTE.C4, NOTE.G4, NOTE.E4] },
  { bass: NOTE.A2, harpNotes: [NOTE.A3, NOTE.E4, NOTE.A4, NOTE.C5], luteArp: [NOTE.A4, NOTE.E4, NOTE.C4, NOTE.E4] },
  { bass: NOTE.D3, harpNotes: [NOTE.D3, NOTE.A3, NOTE.D4, NOTE.F4], luteArp: [NOTE.D4, NOTE.A3, NOTE.F4, NOTE.A3] },
];

interface MelodyNote {
  readonly freq: number;
  readonly steps: number;
  readonly gain?: number;
}

/** Lyrical D-Dorian wooden flute / recorder melody — Phrase A (steps 0..31) */
const PEACE_FLUTE_A: Readonly<Record<number, MelodyNote>> = {
  0: { freq: NOTE.D5, steps: 2, gain: 0.14 },
  2: { freq: NOTE.F5, steps: 1, gain: 0.13 },
  3: { freq: NOTE.E5, steps: 1, gain: 0.12 },
  4: { freq: NOTE.C5, steps: 2, gain: 0.14 },
  6: { freq: NOTE.G4, steps: 2, gain: 0.12 },
  8: { freq: NOTE.B4, steps: 2, gain: 0.14 },
  10: { freq: NOTE.A4, steps: 1, gain: 0.13 },
  11: { freq: NOTE.G4, steps: 1, gain: 0.12 },
  12: { freq: NOTE.A4, steps: 3, gain: 0.14 },
  16: { freq: NOTE.A4, steps: 2, gain: 0.14 },
  18: { freq: NOTE.C5, steps: 2, gain: 0.14 },
  20: { freq: NOTE.E5, steps: 2, gain: 0.15 },
  22: { freq: NOTE.D5, steps: 1, gain: 0.13 },
  23: { freq: NOTE.C5, steps: 1, gain: 0.12 },
  24: { freq: NOTE.A4, steps: 2, gain: 0.14 },
  26: { freq: NOTE.E4, steps: 2, gain: 0.12 },
  28: { freq: NOTE.D4, steps: 3, gain: 0.13 },
};

/** Gentle ornamented D-Dorian flute variation — Phrase B (steps 0..31) */
const PEACE_FLUTE_B: Readonly<Record<number, MelodyNote>> = {
  0: { freq: NOTE.A4, steps: 1, gain: 0.12 },
  1: { freq: NOTE.D5, steps: 2, gain: 0.14 },
  3: { freq: NOTE.C5, steps: 1, gain: 0.12 },
  4: { freq: NOTE.E5, steps: 2, gain: 0.14 },
  6: { freq: NOTE.C5, steps: 2, gain: 0.13 },
  8: { freq: NOTE.D5, steps: 2, gain: 0.14 },
  10: { freq: NOTE.B4, steps: 2, gain: 0.13 },
  12: { freq: NOTE.A4, steps: 3, gain: 0.13 },
  16: { freq: NOTE.F5, steps: 2, gain: 0.14 },
  18: { freq: NOTE.E5, steps: 1, gain: 0.13 },
  19: { freq: NOTE.D5, steps: 1, gain: 0.13 },
  20: { freq: NOTE.C5, steps: 2, gain: 0.14 },
  22: { freq: NOTE.G4, steps: 2, gain: 0.12 },
  24: { freq: NOTE.A4, steps: 1, gain: 0.13 },
  25: { freq: NOTE.B4, steps: 1, gain: 0.13 },
  26: { freq: NOTE.C5, steps: 2, gain: 0.14 },
  28: { freq: NOTE.D5, steps: 3, gain: 0.14 },
};

interface SiegeBarDef {
  readonly lowRoot: number;
  readonly lowFifth: number;
  readonly ostinato: readonly [number, number, number, number];
}

/**
 * Siege Suite (120 BPM — "Walls of Ironkeep")
 * Urgent D-minor / Phrygian 8-bar progression (32 eighth-note steps):
 * Dm -> Eb/D -> C -> Dm -> Bb -> Am -> Eb -> A5
 */
const SIEGE_BARS: readonly SiegeBarDef[] = [
  { lowRoot: NOTE.D2, lowFifth: NOTE.A2, ostinato: [NOTE.D4, NOTE.A3, NOTE.F4, NOTE.A3] },
  { lowRoot: NOTE.Eb2, lowFifth: NOTE.Bb2, ostinato: [NOTE.Eb4, NOTE.Bb3, NOTE.G4, NOTE.Bb3] },
  { lowRoot: NOTE.C2, lowFifth: NOTE.G2, ostinato: [NOTE.C4, NOTE.G3, NOTE.Eb4, NOTE.G3] },
  { lowRoot: NOTE.D2, lowFifth: NOTE.A2, ostinato: [NOTE.D4, NOTE.A3, NOTE.F4, NOTE.E4] },
  { lowRoot: NOTE.Bb1, lowFifth: NOTE.F2, ostinato: [NOTE.D4, NOTE.Bb3, NOTE.F4, NOTE.Bb3] },
  { lowRoot: NOTE.A2, lowFifth: NOTE.E3, ostinato: [NOTE.C4, NOTE.A3, NOTE.E4, NOTE.A3] },
  { lowRoot: NOTE.Eb2, lowFifth: NOTE.Bb2, ostinato: [NOTE.Eb4, NOTE.Bb3, NOTE.F4, NOTE.Eb4] },
  { lowRoot: NOTE.A2, lowFifth: NOTE.E3, ostinato: [NOTE.E4, NOTE.A3, NOTE.D4, NOTE.A3] },
];

const SIEGE_HORN_CALLS: Readonly<Record<number, MelodyNote>> = {
  0: { freq: NOTE.D4, steps: 3, gain: 0.18 },
  4: { freq: NOTE.Eb4, steps: 2, gain: 0.17 },
  6: { freq: NOTE.D4, steps: 2, gain: 0.16 },
  8: { freq: NOTE.C4, steps: 3, gain: 0.17 },
  12: { freq: NOTE.D4, steps: 4, gain: 0.19 },
  16: { freq: NOTE.F4, steps: 2, gain: 0.18 },
  18: { freq: NOTE.G4, steps: 2, gain: 0.19 },
  20: { freq: NOTE.A4, steps: 3, gain: 0.2 },
  24: { freq: NOTE.Eb4, steps: 3, gain: 0.18 },
  28: { freq: NOTE.A3, steps: 4, gain: 0.18 },
};

interface ContinuousVoices {
  readonly droneOsc1: OscillatorNode;
  readonly droneOsc2: OscillatorNode;
  readonly droneFilter: BiquadFilterNode;
  readonly droneGain: GainNode;
  readonly breezeSource: AudioBufferSourceNode;
  readonly breezeFilter: BiquadFilterNode;
  readonly breezeLfo: OscillatorNode;
  readonly breezeLfoGain: GainNode;
  readonly breezeGain: GainNode;
}

/**
 * Pure Web Audio API Medieval Background Score & Woodland Ambience Synthesizer.
 * Inspired by Robert Euvino's Stronghold (2001) acoustic soundtrack.
 * Safe in headless Node/Vitest environments when AudioContext is unavailable.
 */
export class MedievalScore {
  private ctx: AudioContext | null = null;
  private musicBus: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private continuous: ContinuousVoices | null = null;

  private mood: MusicMood = 'peace';
  private muted = false;
  private masterMuted = false;
  private ducked = false;
  private running = false;

  private schedulerTimer: ReturnType<typeof setInterval> | null = null;
  private nextStepTime = 0;
  private stepIndex = 0;
  private phraseCount = 0;
  private birdSeed = 0x51a7c0de;

  public attachContext(ctx: AudioContext): void {
    if (this.ctx === ctx) {
      return;
    }

    this.stopScheduler();
    this.teardownContinuousVoices();

    this.ctx = ctx;
    this.noiseBuffer = this.createNoiseBuffer(ctx);

    const bus = ctx.createGain();
    bus.gain.value = this.getTargetBusGain();
    bus.connect(ctx.destination);
    this.musicBus = bus;

    if (this.running && !this.isEffectivelyMuted() && this.mood !== 'ended') {
      this.ensureContinuousVoices();
      this.updateAmbienceLevels();
      this.startScheduler();
    }
  }

  public start(): void {
    this.running = true;
    if (!this.ctx || !this.musicBus) {
      return;
    }

    if (this.isEffectivelyMuted() || this.mood === 'ended') {
      this.rampBusGain(0.0001, 0.12);
      this.stopScheduler();
      return;
    }

    this.ensureContinuousVoices();
    this.updateAmbienceLevels();
    this.rampBusGain(this.getTargetBusGain(), 0.25);
    this.startScheduler();
  }

  public stop(): void {
    this.running = false;
    this.stopScheduler();
    if (this.ctx && this.musicBus) {
      this.rampBusGain(0.0001, 0.12);
    }
    this.teardownContinuousVoices();
  }

  public setMood(mood: MusicMood): void {
    if (this.mood === mood) {
      return;
    }

    const prevMood = this.mood;
    this.mood = mood;

    if (mood === 'ended') {
      // Gently fade music out so Victory Fanfare / Defeat Bell rings cleanly
      this.stopScheduler();
      if (this.ctx && this.musicBus) {
        this.rampBusGain(0.0001, 0.28);
        this.updateAmbienceLevels();
      }
      return;
    }

    // Reset step phase cleanly on mood transition so the new suite enters promptly
    this.stepIndex = 0;
    if (this.ctx) {
      this.nextStepTime = this.ctx.currentTime + (prevMood === 'ended' ? 0.08 : 0.06);
    }

    if (this.running && this.ctx && this.musicBus && !this.isEffectivelyMuted()) {
      this.ensureContinuousVoices();
      this.updateAmbienceLevels();
      this.rampBusGain(this.getTargetBusGain(), 0.28);
      this.startScheduler();
      this.tickScheduler();
    }
  }

  public getMood(): MusicMood {
    return this.mood;
  }

  public setMuted(muted: boolean): void {
    const next = Boolean(muted);
    if (this.muted === next) {
      return;
    }
    this.muted = next;
    this.syncPlaybackForMuteChange();
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMasterMuted(muted: boolean): void {
    const next = Boolean(muted);
    if (this.masterMuted === next) {
      return;
    }
    this.masterMuted = next;
    this.syncPlaybackForMuteChange();
  }

  public setDucked(ducked: boolean): void {
    const next = Boolean(ducked);
    if (this.ducked === next) {
      return;
    }
    this.ducked = next;
    if (this.ctx && this.musicBus && this.running && !this.isEffectivelyMuted() && this.mood !== 'ended') {
      this.rampBusGain(this.getTargetBusGain(), next ? 0.08 : 0.22);
    }
  }

  private isEffectivelyMuted(): boolean {
    return this.muted || this.masterMuted;
  }

  private getTargetBusGain(): number {
    if (!this.running || this.isEffectivelyMuted() || this.mood === 'ended') {
      return 0.0001;
    }
    const base = this.mood === 'siege' ? 0.28 : 0.24;
    return this.ducked ? base * 0.38 : base;
  }

  private syncPlaybackForMuteChange(): void {
    if (!this.ctx || !this.musicBus) {
      return;
    }

    if (this.isEffectivelyMuted() || !this.running || this.mood === 'ended') {
      this.rampBusGain(0.0001, 0.06);
      this.stopScheduler();
      this.updateAmbienceLevels();
    } else {
      this.ensureContinuousVoices();
      this.updateAmbienceLevels();
      this.rampBusGain(this.getTargetBusGain(), 0.16);
      this.startScheduler();
    }
  }

  private rampBusGain(target: number, timeConstant: number): void {
    if (!this.ctx || !this.musicBus) {
      return;
    }
    try {
      const now = this.ctx.currentTime;
      this.musicBus.gain.setTargetAtTime(target, now, timeConstant);
    } catch {
      // Safe guard for partially mocked AudioContext implementations
    }
  }

  private startScheduler(): void {
    if (this.schedulerTimer !== null || !this.ctx || !this.running) {
      return;
    }
    if (this.isEffectivelyMuted() || this.mood === 'ended') {
      return;
    }

    this.nextStepTime = Math.max(this.nextStepTime, this.ctx.currentTime + 0.06);
    this.schedulerTimer = globalThis.setInterval(() => {
      this.tickScheduler();
    }, SCHEDULER_INTERVAL_MS);
    this.tickScheduler();
  }

  private stopScheduler(): void {
    if (this.schedulerTimer !== null) {
      globalThis.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
  }

  private tickScheduler(): void {
    if (!this.ctx || !this.musicBus || !this.running || this.isEffectivelyMuted() || this.mood === 'ended') {
      this.stopScheduler();
      return;
    }

    if (this.ctx.state === 'suspended') {
      return;
    }

    const now = this.ctx.currentTime;
    // Recover gracefully if tab was backgrounded and clock jumped forward
    if (this.nextStepTime < now - 0.15) {
      this.nextStepTime = now + 0.05;
    }

    const stepDur = this.mood === 'siege' ? SIEGE_STEP_SEC : PEACE_STEP_SEC;
    let guard = 0;
    while (this.nextStepTime < now + LOOKAHEAD_SEC && guard < 12) {
      if (this.mood === 'peace') {
        this.schedulePeaceStep(this.stepIndex, this.nextStepTime, stepDur);
      } else if (this.mood === 'siege') {
        this.scheduleSiegeStep(this.stepIndex, this.nextStepTime, stepDur);
      }

      this.nextStepTime += stepDur;
      this.stepIndex = (this.stepIndex + 1) % SUITE_STEPS;
      if (this.stepIndex === 0) {
        this.phraseCount++;
      }
      guard++;
    }
  }

  /**
   * "Under the Valley Oak" / "Courtyard Mandolins" — 96 BPM D-Dorian medieval folk suite.
   */
  private schedulePeaceStep(step: number, t: number, stepDur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const bar = Math.floor(step / 4);
    const beatInBar = step % 4;
    const chord = PEACE_CHORDS[bar];

    // 1. Plucked Lute / Mandolin arpeggio across every eighth note
    const luteFreq = chord.luteArp[beatInBar];
    const luteVel = beatInBar === 0 ? 0.19 : beatInBar === 2 ? 0.15 : 0.12;
    this.playLute(this.ctx, this.musicBus, luteFreq, t, stepDur * 1.85, luteVel);

    // 2. Celtic Harp bass root + gentle shimmering upper bloom at bar start
    if (beatInBar === 0) {
      this.playHarp(this.ctx, this.musicBus, chord.bass, t, stepDur * 4.2, 0.18);
      for (let i = 1; i < chord.harpNotes.length; i++) {
        this.playHarp(
          this.ctx,
          this.musicBus,
          chord.harpNotes[i],
          t + i * 0.042,
          stepDur * 3.4,
          0.085,
        );
      }
    } else if (beatInBar === 2 && bar % 2 === 1) {
      // Soft half-bar harp shimmer answer
      this.playHarp(this.ctx, this.musicBus, chord.harpNotes[2], t, stepDur * 2.2, 0.065);
    }

    // 3. Breathy Wooden Flute / Recorder melody (alternating phrases + occasional quiet lute-only bar)
    const fluteSilentCycle = this.phraseCount % 4 === 3 && bar < 2;
    if (!fluteSilentCycle) {
      const table = this.phraseCount % 2 === 0 ? PEACE_FLUTE_A : PEACE_FLUTE_B;
      const mel = table[step];
      if (mel) {
        this.playFlute(
          this.ctx,
          this.musicBus,
          mel.freq,
          t,
          mel.steps * stepDur * 0.94,
          mel.gain ?? 0.13,
        );
      }
    }

    // 4. Gentle Bodhrán pulse (traditional medieval lilt)
    if (beatInBar === 0) {
      this.playDrum(this.ctx, this.musicBus, t, 108, 56, 0.16, 0.14);
    } else if (beatInBar === 3) {
      this.playDrum(this.ctx, this.musicBus, t, 142, 82, 0.1, 0.08);
    }

    // 5. Sporadic woodland birdsong chirps during peaceful courtyard music
    if (beatInBar === 1 && (bar === 1 || bar === 5 || bar === 7)) {
      if (this.nextRandom() < 0.42) {
        this.playBirdsong(this.ctx, this.musicBus, t + 0.06);
      }
    }
  }

  /**
   * "Walls of Ironkeep" — 120 BPM urgent D-minor/Phrygian siege suite.
   */
  private scheduleSiegeStep(step: number, t: number, stepDur: number): void {
    if (!this.ctx || !this.musicBus) return;
    const bar = Math.floor(step / 4);
    const beatInBar = step % 4;
    const barDef = SIEGE_BARS[bar];

    // 1. Tense fast plucked lute ostinato
    const ostFreq = barDef.ostinato[beatInBar];
    this.playLute(
      this.ctx,
      this.musicBus,
      ostFreq,
      t,
      stepDur * 1.25,
      beatInBar === 0 ? 0.2 : 0.14,
    );

    // 2. Driving medieval war drums (heavy skin boom + urgent syncopated slaps)
    if (beatInBar === 0) {
      this.playDrum(this.ctx, this.musicBus, t, 96, 40, 0.24, 0.3);
    } else if (beatInBar === 2) {
      this.playDrum(this.ctx, this.musicBus, t, 118, 52, 0.18, 0.22);
    } else if (beatInBar === 3) {
      this.playDrum(this.ctx, this.musicBus, t, 152, 74, 0.12, 0.16);
      // Occasional double-time war drum roll leading into next bar
      if (bar % 2 === 1) {
        this.playDrum(this.ctx, this.musicBus, t + stepDur * 0.5, 134, 62, 0.11, 0.15);
      }
    }

    // 3. Dark low brass / bowed string open fifths on bar downbeats
    if (beatInBar === 0) {
      this.playLowBrassFifth(
        this.ctx,
        this.musicBus,
        barDef.lowRoot,
        barDef.lowFifth,
        t,
        stepDur * 3.8,
        0.16,
      );
    }

    // 4. Dramatic medieval horn calls soaring over the siege rhythm
    const horn = SIEGE_HORN_CALLS[step];
    if (horn) {
      this.playSiegeHorn(
        this.ctx,
        this.musicBus,
        horn.freq,
        t,
        horn.steps * stepDur * 0.92,
        horn.gain ?? 0.18,
      );
    }
  }

  // ==========================================================================
  // Authentic Medieval Synthesized Instruments
  // ==========================================================================

  /**
   * Plucked Lute / Mandolin: triangle + slight sawtooth detune through a
   * resonant wooden-body lowpass filter with a crisp pluck transient.
   */
  private playLute(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    duration: number,
    peakGain: number,
  ): void {
    const bodyFilter = ctx.createBiquadFilter();
    bodyFilter.type = 'lowpass';
    bodyFilter.Q.value = 2.6;
    bodyFilter.frequency.setValueAtTime(Math.min(4200, freq * 6.5), t);
    bodyFilter.frequency.exponentialRampToValueAtTime(Math.max(320, freq * 1.9), t + duration * 0.75);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peakGain, t + 0.008);
    env.gain.exponentialRampToValueAtTime(peakGain * 0.34, t + duration * 0.32);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    const oscTri = ctx.createOscillator();
    oscTri.type = 'triangle';
    oscTri.frequency.setValueAtTime(freq, t);

    const oscSaw = ctx.createOscillator();
    oscSaw.type = 'sawtooth';
    oscSaw.frequency.setValueAtTime(freq * 1.003, t); // Warm mandolin double-course shimmer

    const sawMix = ctx.createGain();
    sawMix.gain.value = 0.32;

    oscTri.connect(bodyFilter);
    oscSaw.connect(sawMix);
    sawMix.connect(bodyFilter);
    bodyFilter.connect(env);
    env.connect(dest);

    oscTri.start(t);
    oscSaw.start(t);
    oscTri.stop(t + duration + 0.03);
    oscSaw.stop(t + duration + 0.03);
  }

  /**
   * Celtic Harp: shimmering soft chord pluck with gentle high-end overtone bloom.
   */
  private playHarp(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    duration: number,
    peakGain: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.2;
    filter.frequency.setValueAtTime(Math.min(4800, freq * 4.2), t);
    filter.frequency.exponentialRampToValueAtTime(Math.min(5400, freq * 5.2), t + 0.06);
    filter.frequency.exponentialRampToValueAtTime(Math.max(260, freq * 1.6), t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peakGain, t + 0.014);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    const fundamental = ctx.createOscillator();
    fundamental.type = 'sine';
    fundamental.frequency.setValueAtTime(freq, t);

    const shimmer = ctx.createOscillator();
    shimmer.type = 'triangle';
    shimmer.frequency.setValueAtTime(freq * 2, t);
    const shimmerGain = ctx.createGain();
    shimmerGain.gain.value = 0.24;

    fundamental.connect(filter);
    shimmer.connect(shimmerGain);
    shimmerGain.connect(filter);
    filter.connect(env);
    env.connect(dest);

    fundamental.start(t);
    shimmer.start(t);
    fundamental.stop(t + duration + 0.04);
    shimmer.stop(t + duration + 0.04);
  }

  /**
   * Breathy Wooden Flute / Recorder: mellow sine + triangle voice with gentle
   * LFO vibrato and subtle filtered breath noise envelope.
   */
  private playFlute(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    duration: number,
    peakGain: number,
  ): void {
    const safeDur = Math.max(0.14, duration);

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(Math.min(3600, freq * 3.4), t);
    filter.Q.value = 0.9;

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peakGain, t + 0.055);
    env.gain.setValueAtTime(peakGain * 0.88, t + Math.max(0.06, safeDur - 0.07));
    env.gain.exponentialRampToValueAtTime(0.0001, t + safeDur);

    const sineOsc = ctx.createOscillator();
    sineOsc.type = 'sine';
    sineOsc.frequency.setValueAtTime(freq * 0.992, t);
    sineOsc.frequency.exponentialRampToValueAtTime(freq, t + 0.035);

    const triOsc = ctx.createOscillator();
    triOsc.type = 'triangle';
    triOsc.frequency.setValueAtTime(freq, t);
    const triMix = ctx.createGain();
    triMix.gain.value = 0.24;

    // Gentle wooden recorder vibrato LFO
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(5.2, t);
    lfoGain.gain.setValueAtTime(0.0001, t);
    lfoGain.gain.linearRampToValueAtTime(freq * 0.007, t + Math.min(0.18, safeDur * 0.45));
    lfo.connect(lfoGain);
    lfoGain.connect(sineOsc.frequency);
    lfoGain.connect(triOsc.frequency);

    sineOsc.connect(filter);
    triOsc.connect(triMix);
    triMix.connect(filter);
    filter.connect(env);
    env.connect(dest);

    sineOsc.start(t);
    triOsc.start(t);
    lfo.start(t);
    sineOsc.stop(t + safeDur + 0.04);
    triOsc.stop(t + safeDur + 0.04);
    lfo.stop(t + safeDur + 0.04);

    // Subtle breathy chiff on recorder attack
    if (this.noiseBuffer) {
      const breath = ctx.createBufferSource();
      breath.buffer = this.noiseBuffer;

      const breathFilter = ctx.createBiquadFilter();
      breathFilter.type = 'bandpass';
      breathFilter.frequency.setValueAtTime(Math.min(3400, freq * 2.3), t);
      breathFilter.Q.value = 3.2;

      const breathEnv = ctx.createGain();
      breathEnv.gain.setValueAtTime(0.0001, t);
      breathEnv.gain.linearRampToValueAtTime(peakGain * 0.22, t + 0.03);
      breathEnv.gain.exponentialRampToValueAtTime(0.0001, t + Math.min(0.14, safeDur * 0.6));

      breath.connect(breathFilter);
      breathFilter.connect(breathEnv);
      breathEnv.connect(dest);

      breath.start(t);
      breath.stop(t + Math.min(0.16, safeDur) + 0.02);
    }
  }

  /**
   * Bodhrán / Medieval War Drum: resonant skin thump (pitch-dropping sine) +
   * short filtered noise palm/stick slap.
   */
  private playDrum(
    ctx: AudioContext,
    dest: AudioNode,
    t: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    peakGain: number,
  ): void {
    const osc = ctx.createOscillator();
    const env = ctx.createGain();

    osc.type = 'sine';
    osc.frequency.setValueAtTime(startFreq, t);
    osc.frequency.exponentialRampToValueAtTime(Math.max(24, endFreq), t + duration);

    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peakGain, t + 0.006);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    osc.connect(env);
    env.connect(dest);
    osc.start(t);
    osc.stop(t + duration + 0.03);

    if (this.noiseBuffer) {
      const slap = ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(740, t);
      filter.Q.value = 1.6;

      const slapGain = ctx.createGain();
      slapGain.gain.setValueAtTime(0.0001, t);
      slapGain.gain.linearRampToValueAtTime(peakGain * 0.34, t + 0.004);
      slapGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);

      slap.connect(filter);
      filter.connect(slapGain);
      slapGain.connect(dest);

      slap.start(t);
      slap.stop(t + 0.07);
    }
  }

  /**
   * Dark Low Brass / Bowed String Open Fifth for Siege bars.
   */
  private playLowBrassFifth(
    ctx: AudioContext,
    dest: AudioNode,
    rootFreq: number,
    fifthFreq: number,
    t: number,
    duration: number,
    peakGain: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 1.8;
    filter.frequency.setValueAtTime(220, t);
    filter.frequency.exponentialRampToValueAtTime(520, t + 0.14);
    filter.frequency.exponentialRampToValueAtTime(260, t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peakGain, t + 0.08);
    env.gain.setValueAtTime(peakGain * 0.78, t + Math.max(0.1, duration - 0.14));
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    const oscRoot = ctx.createOscillator();
    oscRoot.type = 'sawtooth';
    oscRoot.frequency.setValueAtTime(rootFreq, t);

    const oscFifth = ctx.createOscillator();
    oscFifth.type = 'sawtooth';
    oscFifth.frequency.setValueAtTime(fifthFreq, t);

    oscRoot.connect(filter);
    oscFifth.connect(filter);
    filter.connect(env);
    env.connect(dest);

    oscRoot.start(t);
    oscFifth.start(t);
    oscRoot.stop(t + duration + 0.03);
    oscFifth.stop(t + duration + 0.03);
  }

  /**
   * Dramatic Medieval Siege Horn Call.
   */
  private playSiegeHorn(
    ctx: AudioContext,
    dest: AudioNode,
    freq: number,
    t: number,
    duration: number,
    peakGain: number,
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2.4;
    filter.frequency.setValueAtTime(340, t);
    filter.frequency.exponentialRampToValueAtTime(1450, t + 0.11);
    filter.frequency.exponentialRampToValueAtTime(620, t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(peakGain, t + 0.07);
    env.gain.setValueAtTime(peakGain * 0.82, t + Math.max(0.08, duration - 0.1));
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    const osc1 = ctx.createOscillator();
    osc1.type = 'sawtooth';
    osc1.frequency.setValueAtTime(freq * 0.985, t);
    osc1.frequency.exponentialRampToValueAtTime(freq, t + 0.045);

    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.setValueAtTime(freq * 1.004, t);

    osc1.connect(filter);
    osc2.connect(filter);
    filter.connect(env);
    env.connect(dest);

    osc1.start(t);
    osc2.start(t);
    osc1.stop(t + duration + 0.03);
    osc2.stop(t + duration + 0.03);
  }

  /**
   * Woodland Valley Ambience: realistic two-note meadow birdsong chirp during Peace mode.
   */
  private playBirdsong(ctx: AudioContext, dest: AudioNode, t: number): void {
    const base = 2450 + this.nextRandom() * 950;
    const notes = [
      { offset: 0, startFreq: base, endFreq: base * 1.24, dur: 0.085 },
      { offset: 0.11, startFreq: base * 1.32, endFreq: base * 0.94, dur: 0.11 },
    ];

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const start = t + n.offset;
      const osc = ctx.createOscillator();
      const env = ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.startFreq, start);
      osc.frequency.exponentialRampToValueAtTime(n.endFreq, start + n.dur);

      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.045, start + 0.018);
      env.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      osc.connect(env);
      env.connect(dest);
      osc.start(start);
      osc.stop(start + n.dur + 0.02);
    }
  }

  // ==========================================================================
  // Continuous Warm Medieval Drone Pad (D2+A2) & Woodland Breeze
  // ==========================================================================

  private ensureContinuousVoices(): void {
    if (this.continuous || !this.ctx || !this.musicBus || !this.noiseBuffer) {
      return;
    }

    try {
      const ctx = this.ctx;
      const now = ctx.currentTime;

      // Subtle D2 + A2 open-fifth bowed-string / hurdy-gurdy medieval drone pad
      const droneFilter = ctx.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.setValueAtTime(340, now);
      droneFilter.Q.value = 1.4;

      const droneGain = ctx.createGain();
      droneGain.gain.setValueAtTime(0.0001, now);

      const droneOsc1 = ctx.createOscillator();
      droneOsc1.type = 'sawtooth';
      droneOsc1.frequency.setValueAtTime(NOTE.D2, now);

      const droneOsc2 = ctx.createOscillator();
      droneOsc2.type = 'triangle';
      droneOsc2.frequency.setValueAtTime(NOTE.A2, now);

      droneOsc1.connect(droneFilter);
      droneOsc2.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(this.musicBus);

      droneOsc1.start(now);
      droneOsc2.start(now);

      // Soft distant woodland valley breeze (filtered looping noise + slow sway LFO)
      const breezeSource = ctx.createBufferSource();
      breezeSource.buffer = this.noiseBuffer;
      breezeSource.loop = true;

      const breezeFilter = ctx.createBiquadFilter();
      breezeFilter.type = 'bandpass';
      breezeFilter.frequency.setValueAtTime(420, now);
      breezeFilter.Q.value = 0.85;

      const breezeLfo = ctx.createOscillator();
      breezeLfo.type = 'sine';
      breezeLfo.frequency.setValueAtTime(0.16, now);

      const breezeLfoGain = ctx.createGain();
      breezeLfoGain.gain.setValueAtTime(140, now);

      const breezeGain = ctx.createGain();
      breezeGain.gain.setValueAtTime(0.0001, now);

      breezeLfo.connect(breezeLfoGain);
      breezeLfoGain.connect(breezeFilter.frequency);
      breezeSource.connect(breezeFilter);
      breezeFilter.connect(breezeGain);
      breezeGain.connect(this.musicBus);

      breezeSource.start(now);
      breezeLfo.start(now);

      this.continuous = {
        droneOsc1,
        droneOsc2,
        droneFilter,
        droneGain,
        breezeSource,
        breezeFilter,
        breezeLfo,
        breezeLfoGain,
        breezeGain,
      };
    } catch {
      this.continuous = null;
    }
  }

  private updateAmbienceLevels(): void {
    if (!this.continuous || !this.ctx) {
      return;
    }
    try {
      const now = this.ctx.currentTime;
      const silent = !this.running || this.isEffectivelyMuted() || this.mood === 'ended';
      const targetDrone = silent ? 0.0001 : this.mood === 'siege' ? 0.075 : 0.055;
      const targetBreeze = silent || this.mood !== 'peace' ? 0.0001 : 0.036;

      this.continuous.droneGain.gain.setTargetAtTime(targetDrone, now, 0.25);
      this.continuous.breezeGain.gain.setTargetAtTime(targetBreeze, now, 0.35);
    } catch {
      // Safe guard for mocked AudioContext
    }
  }

  private teardownContinuousVoices(): void {
    if (!this.continuous) {
      return;
    }
    const c = this.continuous;
    this.continuous = null;
    try {
      c.droneOsc1.stop();
      c.droneOsc2.stop();
      c.breezeSource.stop();
      c.breezeLfo.stop();
      c.droneGain.disconnect();
      c.breezeGain.disconnect();
    } catch {
      // Ignore already-stopped nodes
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 2.0));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Warm pink-tinted noise for realistic wooden breath and woodland breeze
    let seed = 0x1066babe;
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = (seed / 0xffffffff) * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.95 * b2 + white * 0.048;
      data[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + white * 0.18) * 1.4));
    }
    return buffer;
  }

  private nextRandom(): number {
    this.birdSeed = (Math.imul(this.birdSeed, 1664525) + 1013904223) >>> 0;
    return this.birdSeed / 0xffffffff;
  }
}
