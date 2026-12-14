// @ts-ignore Node built-in in Vitest runtime (project tsconfig omits @types/node)
import fs from 'node:fs';
// @ts-ignore Node built-in in Vitest runtime (project tsconfig omits @types/node)
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MedievalScore } from '../src/audio/score';
import { ALL_AUDIO_EVENT_KINDS, MedievalAudio } from '../src/audio/sfx';
import {
  GLOBAL_NORMAL_COOLDOWN_MS,
  MedievalVoices,
  PER_KEY_COOLDOWN_MS,
  VOICE_CLIP_KEYS,
} from '../src/audio/voices';
import type { AudioEvent, AudioEventKind } from '../src/sim/types';

describe('Phase 11 Voices — Pre-generated British Neural Voice Integration', () => {
  it('verifies all 18 voice MP3 files exist on disk with non-zero byte size (> 5000 bytes)', () => {
    expect(VOICE_CLIP_KEYS.length).toBeGreaterThanOrEqual(18);

    const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
    const voicesDir = path.resolve(cwd, 'public/audio/voices');
    for (const key of VOICE_CLIP_KEYS) {
      const filePath = path.join(voicesDir, `${key}.mp3`);
      expect(fs.existsSync(filePath), `Missing voice file: ${filePath}`).toBe(true);
      const stat = fs.statSync(filePath);
      expect(stat.isFile()).toBe(true);
      expect(stat.size).toBeGreaterThan(5000);
    }
  });

  it('handles MedievalVoices, MedievalAudio, and MedievalScore.setDucked safely in headless Node', () => {
    const score = new MedievalScore();
    expect(() => score.setDucked(true)).not.toThrow();
    expect(() => score.setDucked(false)).not.toThrow();

    const audio = new MedievalAudio();
    expect(audio.isVoiceMuted()).toBe(false);
    expect(() => audio.unlock()).not.toThrow();

    expect(audio.toggleVoice()).toBe(true);
    expect(audio.isVoiceMuted()).toBe(true);
    expect(audio.playVoice('welcome')).toBe(false);

    expect(audio.toggleVoice()).toBe(false);
    expect(audio.isVoiceMuted()).toBe(false);
    expect(() => audio.playVoice('archer_ready')).not.toThrow();

    // Master mute silences voices too
    audio.setMuted(true);
    expect(audio.playVoice('victory', 'high')).toBe(false);
    audio.setMuted(false);

    // All 21 AudioEventKinds (13 SFX + 8 voice_*) play cleanly without throwing
    const voiceKinds: readonly AudioEventKind[] = [
      'voice_granary_empty',
      'voice_people_leaving',
      'voice_gate_closing',
      'voice_wall_breached',
      'voice_wave_incoming',
      'voice_victory',
      'voice_defeat',
      'voice_repair_done',
    ];
    expect(ALL_AUDIO_EVENT_KINDS.length).toBeGreaterThanOrEqual(21);
    for (const kind of voiceKinds) {
      expect(ALL_AUDIO_EVENT_KINDS).toContain(kind);
    }

    const batch: AudioEvent[] = ALL_AUDIO_EVENT_KINDS.map((kind, idx) => ({
      id: idx + 1,
      kind,
      tick: idx + 1,
    }));
    expect(() => audio.playBatch(batch)).not.toThrow();
    for (const kind of ALL_AUDIO_EVENT_KINDS) {
      expect(() => audio.playEvent(kind)).not.toThrow();
    }
  });

  it('enforces deterministic global cooldown (2200ms), per-key repeat guard (5000ms), and high-priority preemption', () => {
    let fakeNowMs = 10_000;
    const voices = new MedievalVoices(() => fakeNowMs);

    // First normal line plays
    expect(voices.play('archer_ready', 'normal')).toBe(true);

    // Inside global 2200ms cooldown -> blocked for another normal line
    fakeNowMs += 500;
    expect(voices.play('archer_move', 'normal')).toBe(false);

    // Past global 2200ms cooldown, still inside 5000ms per-key guard for 'archer_ready'
    fakeNowMs += GLOBAL_NORMAL_COOLDOWN_MS;
    expect(voices.play('archer_ready', 'normal')).toBe(false);
    // Different normal key is allowed after 2200ms global cooldown
    expect(voices.play('archer_move', 'normal')).toBe(true);

    // High-priority line bypasses global normal cooldown immediately
    fakeNowMs += 100;
    expect(voices.play('wall_breached', 'high')).toBe(true);

    // Same high-priority key cannot stutter within 5000ms per-key guard
    fakeNowMs += 400;
    expect(voices.play('wall_breached', 'high')).toBe(false);

    // Different high-priority key speaks immediately
    expect(voices.play('victory', 'high')).toBe(true);

    // After 5000ms per-key guard expires, 'archer_ready' can play again
    fakeNowMs += PER_KEY_COOLDOWN_MS;
    expect(voices.play('archer_ready', 'normal')).toBe(true);

    // Muting stops playback and rejects play()
    voices.setMuted(true);
    expect(voices.isMuted()).toBe(true);
    fakeNowMs += PER_KEY_COOLDOWN_MS;
    expect(voices.play('lord_select', 'normal')).toBe(false);

    // Master mute also blocks even if voice mute is off
    voices.setMuted(false);
    voices.setMasterMuted(true);
    expect(voices.play('victory', 'high')).toBe(false);
  });
});
