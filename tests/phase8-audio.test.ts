import { describe, expect, it } from 'vitest';
import { MedievalScore, type MusicMood } from '../src/audio/score';
import { MedievalAudio } from '../src/audio/sfx';
import { GameEngine } from '../src/sim/engine';
import { generateValleyMap } from '../src/sim/map';
import { createInitialSiegeState, SIEGE_WAVES } from '../src/sim/waves';
import { formatCountdown } from '../src/ui/scribeHud';

function createMockAudioContext() {
  let oscCount = 0;
  let bufferSrcCount = 0;
  let gainCount = 0;
  let filterCount = 0;

  const makeParam = (initial = 0) => ({
    value: initial,
    setValueAtTime: () => {},
    linearRampToValueAtTime: () => {},
    exponentialRampToValueAtTime: () => {},
    setTargetAtTime: () => {},
  });

  const ctx = {
    state: 'running' as AudioContextState,
    sampleRate: 44100,
    currentTime: 1.0,
    destination: {},
    createGain: () => {
      gainCount++;
      return {
        gain: makeParam(1),
        connect: () => {},
        disconnect: () => {},
      };
    },
    createOscillator: () => {
      oscCount++;
      return {
        type: 'sine' as OscillatorType,
        frequency: makeParam(440),
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      };
    },
    createBiquadFilter: () => {
      filterCount++;
      return {
        type: 'lowpass' as BiquadFilterType,
        frequency: makeParam(1000),
        Q: makeParam(1),
        connect: () => {},
        disconnect: () => {},
      };
    },
    createBuffer: (_channels: number, length: number) => {
      const data = new Float32Array(length);
      return {
        getChannelData: () => data,
      };
    },
    createBufferSource: () => {
      bufferSrcCount++;
      return {
        buffer: null,
        loop: false,
        connect: () => {},
        disconnect: () => {},
        start: () => {},
        stop: () => {},
      };
    },
    resume: () => Promise.resolve(),
  };

  return {
    ctx: ctx as unknown as AudioContext,
    getCounts: () => ({ oscCount, bufferSrcCount, gainCount, filterCount }),
  };
}

describe('Phase 8 — 90-Second Skirmish Wave Prep Intervals', () => {
  it('sets prepSeconds to 90 (01:30) for all 5 siege waves and initializes countdown at 90', () => {
    expect(SIEGE_WAVES).toHaveLength(5);
    for (const wave of SIEGE_WAVES) {
      expect(wave.prepSeconds).toBe(90);
    }

    const initialSiege = createInitialSiegeState();
    expect(initialSiege.phase).toBe('prep');
    expect(initialSiege.countdownSeconds).toBe(90);
    expect(formatCountdown(initialSiege.countdownSeconds)).toBe('01:30');

    const engine = new GameEngine(generateValleyMap(48, 48, 1066));
    const state = engine.getState();
    expect(state.siege.countdownSeconds).toBe(90);

    // Trigger Wave 1, defeat all enemies, and verify Wave 2 prep resets cleanly to 90s
    expect(engine.triggerNextWaveNow()).toBe(true);
    expect(state.siege.phase).toBe('active');
    for (const u of state.units) {
      if (u.faction === 'enemy') {
        u.hp = 0;
      }
    }
    engine.step(0.05);

    expect(state.siege.phase).toBe('prep');
    expect(state.siege.countdownSeconds).toBe(90);
  });
});

describe('Phase 8 — MedievalScore & MedievalAudio Background Music Integration', () => {
  it('switches moods cleanly (peace -> siege -> ended -> peace) and runs throw-free in headless Node', () => {
    const score = new MedievalScore();

    expect(score.getMood()).toBe('peace');
    expect(score.isMuted()).toBe(false);

    // Without AudioContext attached (headless Node), all calls must be safe no-ops
    expect(() => score.start()).not.toThrow();
    expect(() => score.setMood('siege')).not.toThrow();
    expect(score.getMood()).toBe('siege');
    expect(() => score.setMood('ended')).not.toThrow();
    expect(score.getMood()).toBe('ended');
    expect(() => score.setMood('peace')).not.toThrow();
    expect(score.getMood()).toBe('peace');

    score.setMuted(true);
    expect(score.isMuted()).toBe(true);
    score.setMuted(false);
    expect(score.isMuted()).toBe(false);

    expect(() => score.setMasterMuted(true)).not.toThrow();
    expect(() => score.setMasterMuted(false)).not.toThrow();
    expect(() => score.stop()).not.toThrow();
  });

  it('synthesizes medieval peace & siege suites when an AudioContext is attached and cleans up cleanly on stop/ended', () => {
    const score = new MedievalScore();
    const { ctx, getCounts } = createMockAudioContext();

    expect(() => score.attachContext(ctx)).not.toThrow();
    expect(() => score.start()).not.toThrow();

    const peaceCounts = getCounts();
    // Should schedule lute, harp, flute, bodhran, drone, and woodland breeze nodes
    expect(peaceCounts.oscCount).toBeGreaterThan(4);
    expect(peaceCounts.filterCount).toBeGreaterThan(2);
    expect(peaceCounts.bufferSrcCount).toBeGreaterThanOrEqual(1);

    // Switch to urgent siege suite
    expect(() => score.setMood('siege')).not.toThrow();
    expect(score.getMood()).toBe('siege');
    const siegeCounts = getCounts();
    expect(siegeCounts.oscCount).toBeGreaterThan(peaceCounts.oscCount);

    // Transition to ended cleanly fades out & stops scheduler without throwing
    expect(() => score.setMood('ended')).not.toThrow();
    expect(score.getMood()).toBe('ended');

    // Clean stop tears down continuous voices cleanly
    expect(() => score.stop()).not.toThrow();
  });

  it('integrates MedievalScore into MedievalAudio with independent toggleMusic vs master toggleMute', () => {
    const audio = new MedievalAudio();

    expect(audio.isMuted()).toBe(false);
    expect(audio.isMusicMuted()).toBe(false);
    expect(audio.getMusicMood()).toBe('peace');

    expect(() => audio.unlock()).not.toThrow();

    // Independent music mute does NOT mute master SFX
    expect(audio.toggleMusic()).toBe(true);
    expect(audio.isMusicMuted()).toBe(true);
    expect(audio.isMuted()).toBe(false);

    expect(audio.toggleMusic()).toBe(false);
    expect(audio.isMusicMuted()).toBe(false);

    audio.setMusicMuted(true);
    expect(audio.isMusicMuted()).toBe(true);
    audio.setMusicMuted(false);
    expect(audio.isMusicMuted()).toBe(false);

    // Master toggleMute mutes overall audio without overwriting the user's independent music preference
    expect(audio.toggleMute()).toBe(true);
    expect(audio.isMuted()).toBe(true);
    expect(audio.isMusicMuted()).toBe(false);

    expect(audio.toggleMute()).toBe(false);
    expect(audio.isMuted()).toBe(false);

    // Mood switching through MedievalAudio
    const moods: readonly MusicMood[] = ['peace', 'siege', 'ended', 'peace'];
    for (const m of moods) {
      expect(() => audio.setMusicMood(m)).not.toThrow();
      expect(audio.getMusicMood()).toBe(m);
    }
  });
});
