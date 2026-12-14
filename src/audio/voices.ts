export type VoiceClipKey =
  | 'welcome'
  | 'granary_empty'
  | 'people_leaving'
  | 'gate_closing'
  | 'wall_breached'
  | 'wave_incoming'
  | 'victory'
  | 'defeat'
  | 'cant_place'
  | 'need_resources'
  | 'repair_done'
  | 'archer_ready'
  | 'archer_move'
  | 'archer_attack'
  | 'infantry_ready'
  | 'infantry_move'
  | 'infantry_attack'
  | 'lord_select'
  | 'taunt_rat'
  | 'taunt_snake'
  | 'taunt_pig'
  | 'taunt_wolf'
  | 'brief_ch1'
  | 'brief_ch2'
  | 'brief_ch3'
  | 'brief_ch4'
  | 'brief_ch5';

export const VOICE_CLIP_KEYS: readonly VoiceClipKey[] = [
  'welcome',
  'granary_empty',
  'people_leaving',
  'gate_closing',
  'wall_breached',
  'wave_incoming',
  'victory',
  'defeat',
  'cant_place',
  'need_resources',
  'repair_done',
  'archer_ready',
  'archer_move',
  'archer_attack',
  'infantry_ready',
  'infantry_move',
  'infantry_attack',
  'lord_select',
  'taunt_rat',
  'taunt_snake',
  'taunt_pig',
  'taunt_wolf',
  'brief_ch1',
  'brief_ch2',
  'brief_ch3',
  'brief_ch4',
  'brief_ch5',
] as const;

export type VoicePriority = 'normal' | 'high';

export const GLOBAL_NORMAL_COOLDOWN_MS = 2200;
export const PER_KEY_COOLDOWN_MS = 5000;

const HIGH_PRIORITY_KEYS: ReadonlySet<VoiceClipKey> = new Set<VoiceClipKey>([
  'victory',
  'defeat',
  'wall_breached',
  'wave_incoming',
]);

/**
 * Smart non-overlapping medieval voice announcer & unit bark player.
 * Preloads & decodes pre-generated British neural MP3s from `/audio/voices/${key}.mp3`
 * lazily and safely (complete no-op in headless Node/Vitest without AudioContext).
 */
export class MedievalVoices {
  private ctx: AudioContext | null = null;
  private voiceGain: GainNode | null = null;
  private onSpeakingChange: ((speaking: boolean) => void) | undefined;

  private readonly buffers = new Map<VoiceClipKey, AudioBuffer>();
  private readonly loading = new Map<VoiceClipKey, Promise<AudioBuffer | null>>();

  private activeSource: AudioBufferSourceNode | null = null;
  private activePriority: VoicePriority | null = null;
  private speaking = false;
  private playToken = 0;

  private muted = false;
  private masterMuted = false;

  private lastNormalAt = Number.NEGATIVE_INFINITY;
  private readonly lastKeyAt = new Map<VoiceClipKey, number>();
  private readonly nowProvider: () => number;

  constructor(nowProvider?: () => number) {
    this.nowProvider =
      nowProvider ??
      (() => (typeof performance !== 'undefined' ? performance.now() : Date.now()));
  }

  /**
   * Attaches the Web Audio context and optional music-ducking callback,
   * and quietly preloads the 18 medieval voice clips in the background.
   */
  public attachContext(
    ctx: AudioContext,
    onSpeakingChange?: (speaking: boolean) => void,
  ): void {
    if (onSpeakingChange) {
      this.onSpeakingChange = onSpeakingChange;
    }

    if (this.ctx === ctx) {
      return;
    }

    this.stop();
    this.ctx = ctx;

    try {
      const gain = ctx.createGain();
      gain.gain.value = this.isEffectivelyMuted() ? 0 : 0.92;
      gain.connect(ctx.destination);
      this.voiceGain = gain;
    } catch {
      this.voiceGain = null;
    }

    // Lazily preload all 18 clips in the background without ever throwing
    if (typeof window !== 'undefined' && typeof fetch === 'function') {
      for (let i = 0; i < VOICE_CLIP_KEYS.length; i++) {
        void this.loadClip(VOICE_CLIP_KEYS[i]);
      }
    }
  }

  /**
   * Plays a voice clip if permitted by mute state, global cooldown (2200ms for normal),
   * and per-key repeat guard (5000ms). High-priority lines stop any active normal line
   * and speak immediately.
   */
  public play(key: VoiceClipKey, priority?: VoicePriority): boolean {
    if (this.isEffectivelyMuted()) {
      return false;
    }

    const effectivePriority: VoicePriority =
      priority ?? (HIGH_PRIORITY_KEYS.has(key) ? 'high' : 'normal');
    const nowMs = this.nowProvider();
    const prevKeyAt = this.lastKeyAt.get(key);

    if (effectivePriority === 'normal') {
      // Never overlap another speaking line or fire inside global cooldown
      if (this.speaking) {
        return false;
      }
      if (nowMs - this.lastNormalAt < GLOBAL_NORMAL_COOLDOWN_MS) {
        return false;
      }
      if (prevKeyAt !== undefined && nowMs - prevKeyAt < PER_KEY_COOLDOWN_MS) {
        return false;
      }
    } else {
      // High-priority guard: prevent identical high-priority line from stuttering within 5s
      if (prevKeyAt !== undefined && nowMs - prevKeyAt < PER_KEY_COOLDOWN_MS) {
        return false;
      }
      // Stop any currently playing line so urgent alerts speak immediately
      if (this.activeSource || this.speaking) {
        this.stop();
      }
    }

    this.lastKeyAt.set(key, nowMs);
    if (effectivePriority === 'normal') {
      this.lastNormalAt = nowMs;
    }

    if (typeof window === 'undefined' || !this.ctx || !this.voiceGain) {
      return true;
    }
    if (this.ctx.state === 'suspended') {
      return true;
    }

    const token = ++this.playToken;
    const cached = this.buffers.get(key);
    if (cached) {
      this.startBuffer(cached, effectivePriority, token);
      return true;
    }

    void this.loadClip(key).then((buffer) => {
      if (!buffer || token !== this.playToken || this.isEffectivelyMuted()) {
        return;
      }
      if (effectivePriority === 'normal' && this.speaking) {
        return;
      }
      this.startBuffer(buffer, effectivePriority, token);
    });

    return true;
  }

  public setMuted(muted: boolean): void {
    const next = Boolean(muted);
    if (this.muted === next) {
      return;
    }
    this.muted = next;
    this.syncGainForMute();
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
    this.syncGainForMute();
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }

  public stop(): void {
    this.playToken++;
    const src = this.activeSource;
    this.activeSource = null;
    this.activePriority = null;
    if (src) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.setSpeaking(false);
  }

  private isEffectivelyMuted(): boolean {
    return this.muted || this.masterMuted;
  }

  private syncGainForMute(): void {
    if (this.isEffectivelyMuted()) {
      this.stop();
    }
    if (this.ctx && this.voiceGain) {
      try {
        const now = this.ctx.currentTime;
        this.voiceGain.gain.setTargetAtTime(this.isEffectivelyMuted() ? 0 : 0.92, now, 0.015);
      } catch {
        // Ignore mocked AudioContext differences
      }
    }
  }

  private setSpeaking(next: boolean): void {
    if (this.speaking === next) {
      return;
    }
    this.speaking = next;
    this.onSpeakingChange?.(next);
  }

  private startBuffer(buffer: AudioBuffer, priority: VoicePriority, token: number): void {
    if (!this.ctx || !this.voiceGain || token !== this.playToken || this.isEffectivelyMuted()) {
      return;
    }
    if (this.activeSource && (priority === 'high' || this.activePriority === 'normal')) {
      try {
        this.activeSource.onended = null;
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // Ignore already-stopped source
      }
      this.activeSource = null;
    }

    try {
      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.connect(this.voiceGain);
      this.activeSource = source;
      this.activePriority = priority;
      this.setSpeaking(true);

      source.onended = () => {
        if (this.activeSource === source) {
          this.activeSource = null;
          this.activePriority = null;
          this.setSpeaking(false);
        }
      };

      source.start(this.ctx.currentTime);
    } catch {
      this.activeSource = null;
      this.activePriority = null;
      this.setSpeaking(false);
    }
  }

  private loadClip(key: VoiceClipKey): Promise<AudioBuffer | null> {
    const existing = this.buffers.get(key);
    if (existing) {
      return Promise.resolve(existing);
    }
    const inflight = this.loading.get(key);
    if (inflight) {
      return inflight;
    }
    if (typeof window === 'undefined' || typeof fetch !== 'function' || !this.ctx) {
      return Promise.resolve(null);
    }

    const ctx = this.ctx;
    const promise = fetch(`/audio/voices/${key}.mp3`)
      .then((res) => {
        if (!res.ok) {
          return null;
        }
        return res.arrayBuffer();
      })
      .then((arr) => {
        if (!arr) {
          return null;
        }
        return ctx.decodeAudioData(arr);
      })
      .then((decoded) => {
        if (decoded) {
          this.buffers.set(key, decoded);
        }
        return decoded ?? null;
      })
      .catch(() => null)
      .finally(() => {
        this.loading.delete(key);
      });

    this.loading.set(key, promise);
    return promise;
  }
}
