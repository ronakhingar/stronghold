// @ts-ignore Node built-in in Vitest runtime (project tsconfig omits @types/node)
import fs from 'node:fs';
// @ts-ignore Node built-in in Vitest runtime (project tsconfig omits @types/node)
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ALL_AUDIO_EVENT_KINDS, MedievalAudio } from '../src/audio/sfx';
import { VOICE_CLIP_KEYS } from '../src/audio/voices';
import type { AudioEventKind, VillainId } from '../src/sim/types';
import {
  CAMPAIGN_PROGRESS_KEY,
  getVillainPortraitHtml,
  loadCampaignProgress,
  saveChapterCompleted,
} from '../src/ui/campaignModal';

function createMockStorage(initial: Record<string, string> = {}): Storage {
  const store = new Map<string, string>(Object.entries(initial));
  return {
    get length(): number {
      return store.size;
    },
    clear(): void {
      store.clear();
    },
    getItem(key: string): string | null {
      return store.has(key) ? (store.get(key) ?? null) : null;
    },
    key(index: number): string | null {
      return Array.from(store.keys())[index] ?? null;
    },
    removeItem(key: string): void {
      store.delete(key);
    },
    setItem(key: string, value: string): void {
      store.set(key, value);
    },
  };
}

describe('Phase 12 Story Campaign UI, Progress & Voice Assets', () => {
  const originalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  afterEach(() => {
    if (originalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      (globalThis as { localStorage?: Storage }).localStorage = originalStorage;
    }
  });

  it('safely loads and saves campaign progress in Node and with localStorage', () => {
    // Safe fallback when localStorage is unavailable in Node
    delete (globalThis as { localStorage?: Storage }).localStorage;
    expect(loadCampaignProgress()).toEqual({ unlockedChapter: 1, completedChapters: [] });
    expect(saveChapterCompleted(1)).toEqual({ unlockedChapter: 2, completedChapters: [1] });

    // Full persistence, sorting, deduplication, and chapter-5 clamp with mocked localStorage
    (globalThis as { localStorage?: Storage }).localStorage = createMockStorage();
    expect(loadCampaignProgress()).toEqual({ unlockedChapter: 1, completedChapters: [] });

    expect(saveChapterCompleted(1)).toEqual({ unlockedChapter: 2, completedChapters: [1] });
    expect(saveChapterCompleted(1)).toEqual({ unlockedChapter: 2, completedChapters: [1] });
    expect(saveChapterCompleted(3)).toEqual({ unlockedChapter: 4, completedChapters: [1, 3] });
    expect(saveChapterCompleted(2)).toEqual({ unlockedChapter: 4, completedChapters: [1, 2, 3] });
    expect(saveChapterCompleted(5)).toEqual({ unlockedChapter: 5, completedChapters: [1, 2, 3, 5] });

    // Corrupt JSON fallback
    (globalThis as { localStorage?: Storage }).localStorage?.setItem(
      CAMPAIGN_PROGRESS_KEY,
      '{corrupt-json',
    );
    expect(loadCampaignProgress()).toEqual({ unlockedChapter: 1, completedChapters: [] });
  });

  it('returns crisp portrait markup for all 4 villains and verifies JPG assets on disk', () => {
    const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
    const portraitsDir = path.resolve(cwd, 'public/assets/portraits');

    const imgVillains: readonly VillainId[] = ['rat', 'pig', 'wolf'];
    for (const id of imgVillains) {
      const html = getVillainPortraitHtml(id);
      expect(html).toContain(`/assets/portraits/villain-${id}.jpg`);
      expect(html).toContain('ik-villain-fallback');

      const filePath = path.join(portraitsDir, `villain-${id}.jpg`);
      expect(fs.existsSync(filePath), `Missing portrait: ${filePath}`).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(1000);
    }

    const snakeHtml = getVillainPortraitHtml('snake');
    expect(snakeHtml).toContain('<svg');
    expect(snakeHtml).toContain('ik-villain-svg');
    expect(snakeHtml).toContain('Duc Beauregard');
  });

  it('verifies all 27 VOICE_CLIP_KEYS exist on disk and all 4 voice_taunt_* events play safely', () => {
    expect(VOICE_CLIP_KEYS).toHaveLength(27);

    const cwd = (globalThis as unknown as { process: { cwd: () => string } }).process.cwd();
    const voicesDir = path.resolve(cwd, 'public/audio/voices');
    for (const key of VOICE_CLIP_KEYS) {
      const filePath = path.join(voicesDir, `${key}.mp3`);
      expect(fs.existsSync(filePath), `Missing voice file: ${filePath}`).toBe(true);
      expect(fs.statSync(filePath).size).toBeGreaterThan(5000);
    }

    const tauntEvents: readonly AudioEventKind[] = [
      'voice_taunt_rat',
      'voice_taunt_snake',
      'voice_taunt_pig',
      'voice_taunt_wolf',
    ];
    expect(ALL_AUDIO_EVENT_KINDS).toHaveLength(25);
    const audio = new MedievalAudio();
    for (const kind of tauntEvents) {
      expect(ALL_AUDIO_EVENT_KINDS).toContain(kind);
      expect(() => audio.playEvent(kind)).not.toThrow();
    }
  });
});
