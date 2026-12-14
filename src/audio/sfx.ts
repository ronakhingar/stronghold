import type { AudioEvent, AudioEventKind } from '../sim/types';
import { MedievalScore, type MusicMood } from './score';
import { MedievalVoices, type VoiceClipKey, type VoicePriority } from './voices';

export type { MusicMood } from './score';
export type { VoiceClipKey, VoicePriority } from './voices';

export const ALL_AUDIO_EVENT_KINDS: readonly AudioEventKind[] = [
  'war_horn',
  'bow_twang',
  'sword_clash',
  'wood_chop',
  'stone_mine',
  'gold_clink',
  'build_place',
  'gate_clang',
  'ram_thud',
  'catapult_launch',
  'wall_collapse',
  'victory_fanfare',
  'defeat_toll',
  'voice_granary_empty',
  'voice_people_leaving',
  'voice_gate_closing',
  'voice_wall_breached',
  'voice_wave_incoming',
  'voice_victory',
  'voice_defeat',
  'voice_repair_done',
  'voice_taunt_rat',
  'voice_taunt_snake',
  'voice_taunt_pig',
  'voice_taunt_wolf',
] as const;

type AudioContextCtor = new () => AudioContext;

function resolveAudioContextCtor(): AudioContextCtor | null {
  if (typeof window === 'undefined') {
    return null;
  }
  const win = window as unknown as {
    AudioContext?: AudioContextCtor;
    webkitAudioContext?: AudioContextCtor;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

/**
 * Pure procedural Web Audio API medieval sound effects synthesizer.
 * Zero external audio assets; safe to instantiate and call in headless Node/Vitest environments.
 */
export class MedievalAudio {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private readonly score = new MedievalScore();
  private readonly voices = new MedievalVoices();
  private welcomed = false;
  private muted = false;
  private readonly throttleMs: number;
  private readonly lastPlayedAt = new Map<AudioEventKind, number>();

  constructor(throttleMs = 60) {
    this.throttleMs = Math.max(0, throttleMs);
  }

  /**
   * Creates or resumes the Web Audio context on the first user gesture,
   * attaches the medieval background score, and begins playback (unless muted).
   * Safe no-op in headless/Node environments without Web Audio.
   */
  public unlock(skipWelcome = false): void {
    const ctx = this.ensureContext();
    if (!ctx) {
      return;
    }
    this.score.attachContext(ctx);
    this.score.setMasterMuted(this.muted);
    this.score.start();
    this.voices.attachContext(ctx, (speaking) => {
      this.score.setDucked(speaking);
    });
    this.voices.setMasterMuted(this.muted);

    if (skipWelcome) {
      this.welcomed = true;
    }

    const playWelcomeOnce = (): void => {
      if (!this.welcomed && !this.muted) {
        this.welcomed = true;
        this.voices.play('welcome', 'normal');
      }
    };

    if (ctx.state === 'suspended' && typeof ctx.resume === 'function') {
      void ctx
        .resume()
        .then(() => {
          if (!this.muted && !this.score.isMuted()) {
            this.score.start();
          }
          playWelcomeOnce();
        })
        .catch(() => {
          // Ignore browser autoplay rejection before a trusted gesture
        });
    } else {
      playWelcomeOnce();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = Boolean(muted);
    this.score.setMasterMuted(this.muted);
    this.voices.setMasterMuted(this.muted);
    if (this.masterGain && this.ctx) {
      const now = this.ctx.currentTime;
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : 0.42, now, 0.015);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public setMusicMuted(muted: boolean): void {
    this.score.setMuted(muted);
    if (!this.score.isMuted() && this.ctx && !this.muted) {
      this.score.start();
    }
  }

  public toggleMusic(): boolean {
    this.setMusicMuted(!this.score.isMuted());
    return this.score.isMuted();
  }

  public isMusicMuted(): boolean {
    return this.score.isMuted();
  }

  public setMusicMood(mood: MusicMood): void {
    this.score.setMood(mood);
  }

  public getMusicMood(): MusicMood {
    return this.score.getMood();
  }

  public playVoice(key: VoiceClipKey, priority?: VoicePriority): boolean {
    if (this.muted) {
      return false;
    }
    return this.voices.play(key, priority);
  }

  public setVoiceMuted(muted: boolean): void {
    this.voices.setMuted(muted);
  }

  public toggleVoice(): boolean {
    this.voices.setMuted(!this.voices.isMuted());
    return this.voices.isMuted();
  }

  public isVoiceMuted(): boolean {
    return this.voices.isMuted();
  }

  public playBatch(events: readonly AudioEvent[]): void {
    if (this.muted || events.length === 0) {
      return;
    }
    for (let i = 0; i < events.length; i++) {
      this.playEvent(events[i].kind);
    }
  }

  public playEvent(kind: AudioEventKind): void {
    if (this.muted) {
      return;
    }

    const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const prevMs = this.lastPlayedAt.get(kind);
    if (prevMs !== undefined && nowMs - prevMs < this.throttleMs) {
      return;
    }
    this.lastPlayedAt.set(kind, nowMs);

    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) {
      return;
    }
    if (ctx.state === 'suspended') {
      return;
    }

    const t = ctx.currentTime;
    switch (kind) {
      case 'war_horn':
        this.playWarHorn(ctx, this.masterGain, t);
        break;
      case 'bow_twang':
        this.playBowTwang(ctx, this.masterGain, t);
        break;
      case 'sword_clash':
        this.playSwordClash(ctx, this.masterGain, t);
        break;
      case 'wood_chop':
        this.playWoodChop(ctx, this.masterGain, t);
        break;
      case 'stone_mine':
        this.playStoneMine(ctx, this.masterGain, t);
        break;
      case 'gold_clink':
        this.playGoldClink(ctx, this.masterGain, t);
        break;
      case 'build_place':
        this.playBuildPlace(ctx, this.masterGain, t);
        break;
      case 'gate_clang':
        this.playGateClang(ctx, this.masterGain, t);
        break;
      case 'ram_thud':
        this.playRamThud(ctx, this.masterGain, t);
        break;
      case 'catapult_launch':
        this.playCatapultLaunch(ctx, this.masterGain, t);
        break;
      case 'wall_collapse':
        this.playWallCollapse(ctx, this.masterGain, t);
        break;
      case 'victory_fanfare':
        this.playVictoryFanfare(ctx, this.masterGain, t);
        break;
      case 'defeat_toll':
        this.playDefeatToll(ctx, this.masterGain, t);
        break;
      case 'voice_granary_empty':
        this.voices.play('granary_empty', 'normal');
        break;
      case 'voice_people_leaving':
        this.voices.play('people_leaving', 'normal');
        break;
      case 'voice_gate_closing':
        this.voices.play('gate_closing', 'normal');
        break;
      case 'voice_wall_breached':
        this.voices.play('wall_breached', 'high');
        break;
      case 'voice_wave_incoming':
        this.voices.play('wave_incoming', 'high');
        break;
      case 'voice_victory':
        this.voices.play('victory', 'high');
        break;
      case 'voice_defeat':
        this.voices.play('defeat', 'high');
        break;
      case 'voice_repair_done':
        this.voices.play('repair_done', 'normal');
        break;
      case 'voice_taunt_rat':
        this.voices.play('taunt_rat', 'high');
        break;
      case 'voice_taunt_snake':
        this.voices.play('taunt_snake', 'high');
        break;
      case 'voice_taunt_pig':
        this.voices.play('taunt_pig', 'high');
        break;
      case 'voice_taunt_wolf':
        this.voices.play('taunt_wolf', 'high');
        break;
      default: {
        const exhaustive: never = kind;
        return exhaustive;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.ctx) {
      return this.ctx;
    }
    const Ctor = resolveAudioContextCtor();
    if (!Ctor) {
      return null;
    }
    try {
      const ctx = new Ctor();
      const master = ctx.createGain();
      master.gain.value = this.muted ? 0 : 0.42;
      master.connect(ctx.destination);
      this.ctx = ctx;
      this.masterGain = master;
      this.noiseBuffer = this.createNoiseBuffer(ctx);
      this.score.attachContext(ctx);
      this.score.setMasterMuted(this.muted);
      this.voices.attachContext(ctx, (speaking) => {
        this.score.setDucked(speaking);
      });
      this.voices.setMasterMuted(this.muted);
      return ctx;
    } catch {
      return null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const length = Math.max(1, Math.floor(ctx.sampleRate * 1.2));
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic pseudo-random white noise buffer
    let seed = 0x1066cafe;
    for (let i = 0; i < length; i++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      data[i] = (seed / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private spawnNoise(
    ctx: AudioContext,
    dest: AudioNode,
    startTime: number,
    duration: number,
    filterType: BiquadFilterType,
    freqStart: number,
    freqEnd: number,
    q: number,
    peakGain: number,
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.Q.value = q;
    filter.frequency.setValueAtTime(Math.max(20, freqStart), startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(20, freqEnd), startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(peakGain, startTime + Math.min(0.018, duration * 0.2));
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);

    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }

  /** Deep resonant medieval brass fifth swell (~0.85s) */
  private playWarHorn(ctx: AudioContext, dest: AudioNode, t: number): void {
    const duration = 0.88;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 3.2;
    filter.frequency.setValueAtTime(210, t);
    filter.frequency.exponentialRampToValueAtTime(920, t + 0.24);
    filter.frequency.exponentialRampToValueAtTime(340, t + duration);

    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, t);
    env.gain.linearRampToValueAtTime(0.36, t + 0.14);
    env.gain.setValueAtTime(0.32, t + 0.56);
    env.gain.exponentialRampToValueAtTime(0.0001, t + duration);

    filter.connect(env);
    env.connect(dest);

    const freqs = [110, 110.7, 164.81]; // A2 unison detune + E3 fifth
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freqs[i] * 0.96, t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i], t + 0.12);
      osc.frequency.setValueAtTime(freqs[i], t + 0.62);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.985, t + duration);
      osc.connect(filter);
      osc.start(t);
      osc.stop(t + duration + 0.02);
    }
  }

  /** Taut string pluck + soft air whoosh */
  private playBowTwang(ctx: AudioContext, dest: AudioNode, t: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(330, t);
    osc.frequency.exponentialRampToValueAtTime(132, t + 0.11);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.22, t + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.13);

    this.spawnNoise(ctx, dest, t + 0.01, 0.13, 'bandpass', 2400, 900, 2.2, 0.14);
  }

  /** Bright metallic dual-inharmonic steel clink */
  private playSwordClash(ctx: AudioContext, dest: AudioNode, t: number): void {
    const partials = [
      { freq: 1480, gain: 0.16, dur: 0.16 },
      { freq: 2295, gain: 0.12, dur: 0.14 },
      { freq: 3410, gain: 0.08, dur: 0.1 },
    ];

    for (let i = 0; i < partials.length; i++) {
      const p = partials[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'square' : 'triangle';
      osc.frequency.setValueAtTime(p.freq, t);
      osc.frequency.exponentialRampToValueAtTime(p.freq * 0.94, t + p.dur);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(p.gain, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + p.dur + 0.02);
    }

    this.spawnNoise(ctx, dest, t, 0.075, 'highpass', 3200, 1800, 1.0, 0.15);
  }

  /** Crisp wooden percussive axe thwack */
  private playWoodChop(ctx: AudioContext, dest: AudioNode, t: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(245, t);
    osc.frequency.exponentialRampToValueAtTime(86, t + 0.09);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.24, t + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.1);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.11);

    this.spawnNoise(ctx, dest, t, 0.06, 'bandpass', 1100, 420, 1.8, 0.22);
  }

  /** Sharp metallic pickaxe clink on limestone */
  private playStoneMine(ctx: AudioContext, dest: AudioNode, t: number): void {
    const freqs = [1920, 2860];
    for (let i = 0; i < freqs.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freqs[i], t);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.97, t + 0.13);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(i === 0 ? 0.16 : 0.1, t + 0.003);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + 0.15);
    }

    this.spawnNoise(ctx, dest, t, 0.08, 'bandpass', 2800, 1400, 2.5, 0.12);
  }

  /** Twin high medieval gold coin chimes */
  private playGoldClink(ctx: AudioContext, dest: AudioNode, t: number): void {
    const notes = [
      { time: t, freq: 2637.02, dur: 0.18 }, // E7
      { time: t + 0.055, freq: 3520.0, dur: 0.22 }, // A7
    ];
    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n.freq, n.time);

      gain.gain.setValueAtTime(0.0001, n.time);
      gain.gain.linearRampToValueAtTime(0.18, n.time + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, n.time + n.dur);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(n.time);
      osc.stop(n.time + n.dur + 0.02);
    }
  }

  /** Solid timber & stone placement thump */
  private playBuildPlace(ctx: AudioContext, dest: AudioNode, t: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.15);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.32, t + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.17);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.18);

    this.spawnNoise(ctx, dest, t, 0.11, 'lowpass', 650, 180, 1.1, 0.24);
  }

  /** Heavy iron chain rattle + portcullis grate slam */
  private playGateClang(ctx: AudioContext, dest: AudioNode, t: number): void {
    // Chain clinks leading into heavy grate slam
    for (let i = 0; i < 3; i++) {
      const ct = t + i * 0.045;
      this.spawnNoise(ctx, dest, ct, 0.04, 'bandpass', 2100 + i * 240, 1200, 4.0, 0.12);
    }

    const slamTime = t + 0.12;
    const ironFreqs = [188, 396, 672];
    for (let i = 0; i < ironFreqs.length; i++) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(ironFreqs[i], slamTime);
      osc.frequency.exponentialRampToValueAtTime(ironFreqs[i] * 0.88, slamTime + 0.24);

      gain.gain.setValueAtTime(0.0001, slamTime);
      gain.gain.linearRampToValueAtTime(0.16 / (i + 1), slamTime + 0.006);
      gain.gain.exponentialRampToValueAtTime(0.0001, slamTime + 0.25);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(slamTime);
      osc.stop(slamTime + 0.27);
    }

    this.spawnNoise(ctx, dest, slamTime, 0.18, 'lowpass', 950, 220, 1.4, 0.22);
  }

  /** Deep sub-bass timber battering ram slam against stone masonry */
  private playRamThud(ctx: AudioContext, dest: AudioNode, t: number): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(98, t);
    osc.frequency.exponentialRampToValueAtTime(32, t + 0.28);

    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(0.46, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.32);

    osc.connect(gain);
    gain.connect(dest);
    osc.start(t);
    osc.stop(t + 0.34);

    // Timber impact crack + stone boom
    this.spawnNoise(ctx, dest, t, 0.22, 'lowpass', 780, 140, 1.2, 0.32);
    this.spawnNoise(ctx, dest, t, 0.07, 'bandpass', 1400, 620, 2.0, 0.18);
  }

  /** Creaking torsion rope snap + heavy stone boulder whoosh */
  private playCatapultLaunch(ctx: AudioContext, dest: AudioNode, t: number): void {
    // Timber tension creak
    const creak = ctx.createOscillator();
    const creakFilter = ctx.createBiquadFilter();
    const creakGain = ctx.createGain();
    creak.type = 'sawtooth';
    creak.frequency.setValueAtTime(115, t);
    creak.frequency.exponentialRampToValueAtTime(220, t + 0.14);
    creakFilter.type = 'bandpass';
    creakFilter.frequency.value = 480;
    creakFilter.Q.value = 4.0;

    creakGain.gain.setValueAtTime(0.0001, t);
    creakGain.gain.linearRampToValueAtTime(0.16, t + 0.04);
    creakGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);

    creak.connect(creakFilter);
    creakFilter.connect(creakGain);
    creakGain.connect(dest);
    creak.start(t);
    creak.stop(t + 0.18);

    // Arm stop-beam thwack + airborne whoosh
    this.spawnNoise(ctx, dest, t + 0.1, 0.09, 'bandpass', 900, 320, 1.6, 0.28);
    this.spawnNoise(ctx, dest, t + 0.13, 0.28, 'bandpass', 1200, 260, 1.5, 0.24);
  }

  /** Filtered noise masonry rumble & falling stone blocks */
  private playWallCollapse(ctx: AudioContext, dest: AudioNode, t: number): void {
    // Deep prolonged masonry rubble roar
    this.spawnNoise(ctx, dest, t, 0.85, 'lowpass', 620, 110, 0.9, 0.38);

    // Staggered heavy stone blocks crashing down
    const thuds = [
      { offset: 0.02, freq: 92, gain: 0.34 },
      { offset: 0.16, freq: 76, gain: 0.28 },
      { offset: 0.34, freq: 64, gain: 0.22 },
      { offset: 0.52, freq: 58, gain: 0.16 },
    ];
    for (let i = 0; i < thuds.length; i++) {
      const th = thuds[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(th.freq, t + th.offset);
      osc.frequency.exponentialRampToValueAtTime(28, t + th.offset + 0.18);

      gain.gain.setValueAtTime(0.0001, t + th.offset);
      gain.gain.linearRampToValueAtTime(th.gain, t + th.offset + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + th.offset + 0.2);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t + th.offset);
      osc.stop(t + th.offset + 0.22);
    }
  }

  /** Triumphant medieval 4-note brass triad fanfare (D4 - F#4 - A4 - D5) */
  private playVictoryFanfare(ctx: AudioContext, dest: AudioNode, t: number): void {
    const notes = [
      { time: 0.0, freq: 293.66, dur: 0.22 }, // D4
      { time: 0.18, freq: 369.99, dur: 0.22 }, // F#4
      { time: 0.36, freq: 440.0, dur: 0.24 }, // A4
      { time: 0.58, freq: 587.33, dur: 0.68 }, // D5
    ];

    for (let i = 0; i < notes.length; i++) {
      const n = notes[i];
      const start = t + n.time;

      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.Q.value = 2.0;
      filter.frequency.setValueAtTime(420, start);
      filter.frequency.exponentialRampToValueAtTime(2100, start + 0.07);
      filter.frequency.exponentialRampToValueAtTime(900, start + n.dur);

      const env = ctx.createGain();
      env.gain.setValueAtTime(0.0001, start);
      env.gain.linearRampToValueAtTime(0.24, start + 0.035);
      env.gain.setValueAtTime(0.2, start + n.dur * 0.7);
      env.gain.exponentialRampToValueAtTime(0.0001, start + n.dur);

      filter.connect(env);
      env.connect(dest);

      const osc1 = ctx.createOscillator();
      osc1.type = 'sawtooth';
      osc1.frequency.setValueAtTime(n.freq, start);
      osc1.connect(filter);
      osc1.start(start);
      osc1.stop(start + n.dur + 0.02);

      // Subtle fifth / octave brass richness on final triumphant chord
      if (i === notes.length - 1) {
        const osc2 = ctx.createOscillator();
        osc2.type = 'sawtooth';
        osc2.frequency.setValueAtTime(293.66, start);
        osc2.connect(filter);
        osc2.start(start);
        osc2.stop(start + n.dur + 0.02);
      }
    }
  }

  /** Solemn low cathedral bell toll */
  private playDefeatToll(ctx: AudioContext, dest: AudioNode, t: number): void {
    const partials = [
      { freq: 110.0, gain: 0.3, dur: 1.7 },
      { freq: 220.0, gain: 0.16, dur: 1.4 },
      { freq: 261.63, gain: 0.12, dur: 1.15 }, // minor third bell hum
      { freq: 329.63, gain: 0.08, dur: 0.9 },
      { freq: 523.25, gain: 0.05, dur: 0.5 },
    ];

    for (let i = 0; i < partials.length; i++) {
      const p = partials[i];
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = i === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(p.freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(p.gain, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + p.dur);

      osc.connect(gain);
      gain.connect(dest);
      osc.start(t);
      osc.stop(t + p.dur + 0.03);
    }
  }
}
