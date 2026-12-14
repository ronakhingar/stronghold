import { CAMPAIGN_CHAPTERS, getCampaignChapter } from '../sim/campaign';
import type { CampaignChapter, CampaignGoal, VillainId } from '../sim/types';

export const CAMPAIGN_PROGRESS_KEY = 'ironkeep_campaign_v1';
const MAX_CAMPAIGN_CHAPTER = 5;

export interface CampaignProgress {
  unlockedChapter: number;
  completedChapters: number[];
}

export interface CampaignModalCallbacks {
  onStartChapter: (chapterId: number) => void;
  onStartSkirmish: () => void;
  onStartSiegeDefense?: () => void;
  onPlayBriefing?: (chapterId: number) => void;
}

const DEFAULT_PROGRESS: CampaignProgress = {
  unlockedChapter: 1,
  completedChapters: [],
};

function sanitizeProgress(raw: unknown): CampaignProgress {
  if (!raw || typeof raw !== 'object') {
    return { ...DEFAULT_PROGRESS, completedChapters: [] };
  }
  const obj = raw as { unlockedChapter?: unknown; completedChapters?: unknown };
  const rawUnlocked =
    typeof obj.unlockedChapter === 'number' && Number.isFinite(obj.unlockedChapter)
      ? Math.floor(obj.unlockedChapter)
      : 1;
  const unlockedChapter = Math.max(1, Math.min(MAX_CAMPAIGN_CHAPTER, rawUnlocked));

  const completedSet = new Set<number>();
  if (Array.isArray(obj.completedChapters)) {
    for (let i = 0; i < obj.completedChapters.length; i++) {
      const val = obj.completedChapters[i];
      if (typeof val === 'number' && Number.isInteger(val) && val >= 1 && val <= MAX_CAMPAIGN_CHAPTER) {
        completedSet.add(val);
      }
    }
  }
  const completedChapters = Array.from(completedSet).sort((a, b) => a - b);
  return { unlockedChapter, completedChapters };
}

function getSafeStorage(): Storage | null {
  try {
    if (typeof globalThis === 'undefined') return null;
    const storage = (globalThis as { localStorage?: Storage }).localStorage;
    if (!storage || typeof storage.getItem !== 'function' || typeof storage.setItem !== 'function') {
      return null;
    }
    return storage;
  } catch {
    return null;
  }
}

/**
 * Loads saved story campaign progression from `localStorage['ironkeep_campaign_v1']`.
 * Safe in headless Node/Vitest or when storage is missing/corrupt.
 */
export function loadCampaignProgress(): CampaignProgress {
  const storage = getSafeStorage();
  if (!storage) {
    return { unlockedChapter: 1, completedChapters: [] };
  }
  try {
    const raw = storage.getItem(CAMPAIGN_PROGRESS_KEY);
    if (!raw) {
      return { unlockedChapter: 1, completedChapters: [] };
    }
    return sanitizeProgress(JSON.parse(raw));
  } catch {
    return { unlockedChapter: 1, completedChapters: [] };
  }
}

/**
 * Records a completed campaign chapter and unlocks the next chapter (up to 5).
 */
export function saveChapterCompleted(chapterId: number): CampaignProgress {
  const current = loadCampaignProgress();
  if (!Number.isInteger(chapterId) || chapterId < 1 || chapterId > MAX_CAMPAIGN_CHAPTER) {
    return current;
  }

  const completedSet = new Set<number>(current.completedChapters);
  completedSet.add(chapterId);
  const completedChapters = Array.from(completedSet).sort((a, b) => a - b);
  const unlockedChapter = Math.min(
    MAX_CAMPAIGN_CHAPTER,
    Math.max(current.unlockedChapter, chapterId + 1),
  );
  const next: CampaignProgress = { unlockedChapter, completedChapters };

  const storage = getSafeStorage();
  if (storage) {
    try {
      storage.setItem(CAMPAIGN_PROGRESS_KEY, JSON.stringify(next));
    } catch {
      // Ignore storage quota / privacy mode errors
    }
  }
  return next;
}

const VILLAIN_META: Record<VillainId, { name: string; title: string; glyph: string }> = {
  rat: { name: 'The Rat', title: 'Duc de Puce', glyph: '🐀' },
  snake: { name: 'The Snake', title: 'Duc Beauregard', glyph: '🐍' },
  pig: { name: 'The Pig', title: 'Duke Truffe', glyph: '🐗' },
  wolf: { name: 'The Wolf', title: 'Duc Volpe', glyph: '🐺' },
};

/**
 * Returns crisp medieval portrait HTML for a Stronghold Warlord:
 * - `'rat'`, `'pig'`, `'wolf'`: `/assets/portraits/villain-${id}.jpg` with clean fallback crest
 * - `'snake'`: bespoke inline medieval SVG portrait (aristocrat with eyepatch, goatee & emerald cloak)
 */
export function getVillainPortraitHtml(villainId: VillainId): string {
  const meta = VILLAIN_META[villainId];
  if (villainId === 'snake') {
    return `
      <svg class="ik-villain-svg" viewBox="0 0 96 96" role="img" aria-label="${meta.name} (${meta.title})">
        <defs>
          <radialGradient id="ik-snake-bg" cx="50%" cy="32%" r="65%">
            <stop offset="0%" stop-color="#225243" />
            <stop offset="65%" stop-color="#112822" />
            <stop offset="100%" stop-color="#091512" />
          </radialGradient>
          <linearGradient id="ik-snake-cloak" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stop-color="#256d53" />
            <stop offset="100%" stop-color="#0d3225" />
          </linearGradient>
        </defs>
        <rect width="96" height="96" rx="6" fill="url(#ik-snake-bg)" />
        <path d="M12 96 L12 28 Q48 6 84 28 L84 96" fill="none" stroke="#c89f48" stroke-width="1.5" opacity="0.45" />
        <!-- Emerald Velvet High-Collar Cloak -->
        <path d="M10 96 L18 66 L34 54 L62 54 L78 66 L86 96 Z" fill="url(#ik-snake-cloak)" stroke="#081c15" stroke-width="1.5" />
        <path d="M24 59 L35 72 L48 68 L61 72 L72 59 L64 49 L32 49 Z" fill="#184e3b" stroke="#d4af37" stroke-width="1.2" />
        <!-- Dark Noble Doublet & Gold Serpent Clasp -->
        <path d="M36 62 L48 96 L60 62 Z" fill="#161b19" />
        <circle cx="48" cy="68" r="4.5" fill="#d9b24c" stroke="#5e4512" stroke-width="1" />
        <path d="M46 68 Q48 65 50 68 Q48 71 46 68" fill="#163c2e" />
        <!-- Neck & Gaunt Aristocratic Face -->
        <rect x="42" y="48" width="12" height="12" rx="3" fill="#cfa582" />
        <path d="M33 27 Q48 18 63 27 L61 46 Q55 57 48 58 Q41 57 35 46 Z" fill="#dfb895" stroke="#543825" stroke-width="1.2" />
        <!-- Slick Dark Hair & Widow's Peak -->
        <path d="M32 34 Q31 18 48 16 Q65 18 64 34 Q61 24 53 23 L48 28 L43 23 Q35 24 32 34 Z" fill="#1b1817" />
        <!-- Sharp Brow & Piercing Right Eye -->
        <path d="M52 33 L60 31" stroke="#1c1614" stroke-width="2" stroke-linecap="round" />
        <ellipse cx="56" cy="36" rx="3.2" ry="1.9" fill="#f7f4eb" />
        <circle cx="56" cy="36" r="1.4" fill="#2c5f48" />
        <!-- Eyepatch & Diagonal Strap -->
        <line x1="33" y1="26" x2="62" y2="41" stroke="#181513" stroke-width="2" />
        <path d="M36 33 Q41 31 45 34 L44 39 Q40 42 36 39 Z" fill="#141210" stroke="#a68438" stroke-width="0.9" />
        <!-- Aquiline Nose, Smirk & Pointed Goatee -->
        <path d="M48 34 L47 43 L50 44" fill="none" stroke="#8a6245" stroke-width="1.2" stroke-linecap="round" />
        <path d="M43 48 Q48 50 54 47" fill="none" stroke="#6c4230" stroke-width="1.4" stroke-linecap="round" />
        <path d="M43 51 L48 54 L53 51 L48 61 Z" fill="#1b1817" />
      </svg>
    `;
  }

  return `
    <img
      class="ik-villain-img"
      src="/assets/portraits/villain-${villainId}.jpg"
      alt="${meta.name} (${meta.title})"
      onerror="this.style.display='none';if(this.nextElementSibling){this.nextElementSibling.style.display='grid';}"
    />
    <span class="ik-villain-fallback" style="display:none" aria-hidden="true">${meta.glyph}</span>
  `;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function formatGoalChips(chapter: CampaignChapter): string {
  const g: CampaignGoal = chapter.goal;
  const chips: string[] = [];
  if (g.minWood !== undefined) chips.push(`<span class="ik-camp-goal-chip">🪵 ${g.minWood} Wood</span>`);
  if (g.minFood !== undefined) chips.push(`<span class="ik-camp-goal-chip">🍎 ${g.minFood} Food</span>`);
  if (g.minPop !== undefined) chips.push(`<span class="ik-camp-goal-chip">👥 ${g.minPop} Population</span>`);
  if (g.minPopularity !== undefined) {
    chips.push(`<span class="ik-camp-goal-chip">👑 ${g.minPopularity}+ Popularity</span>`);
  }
  if (g.surviveWaves) {
    chips.push(`<span class="ik-camp-goal-chip">⚔ Survive ${chapter.waves.length} Waves</span>`);
  }
  return chips.join('');
}

/**
 * Stronghold (2001) Medieval Story Campaign Map & Wax-Seal Briefing Modal.
 */
export class CampaignModal {
  private readonly modalEl: HTMLDivElement;
  private readonly trailEl: HTMLDivElement;
  private readonly detailEl: HTMLDivElement;
  private readonly callbacks: CampaignModalCallbacks;

  private progress: CampaignProgress;
  private selectedChapterId: number;

  constructor(hudRoot: HTMLElement, callbacks: CampaignModalCallbacks) {
    this.callbacks = callbacks;
    this.progress = loadCampaignProgress();
    this.selectedChapterId = this.progress.unlockedChapter;

    const modal = document.createElement('div');
    modal.id = 'ik-campaign-modal';
    modal.className = 'ik-campaign-modal hidden';
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'ik-campaign-heading');

    modal.innerHTML = `
      <div class="ik-campaign-card">
        <header class="ik-campaign-header">
          <div class="ik-campaign-title-group">
            <span class="ik-campaign-seal" aria-hidden="true">⚜</span>
            <div>
              <h2 id="ik-campaign-heading" class="ik-campaign-title">THE REALM OF IRONKEEP — Story Campaign</h2>
              <p class="ik-campaign-sub">Unite the northern shires and break the four Warlords of the Realm</p>
            </div>
          </div>
          <div class="ik-campaign-header-actions">
            <button class="ik-camp-siege-btn" type="button" data-campaign-action="siege-defense">🏰 Castle Siege</button>
            <button class="ik-camp-skirmish-btn" type="button" data-campaign-action="skirmish">Free Play (Skirmish)</button>
            <button class="ik-camp-close-btn" type="button" data-campaign-action="close" aria-label="Close Campaign Map">✕</button>
          </div>
        </header>

        <div class="ik-campaign-body">
          <aside class="ik-campaign-trail" id="ik-campaign-trail" aria-label="Warlord Campaign Trail"></aside>
          <section class="ik-campaign-briefing" id="ik-campaign-briefing" aria-live="polite"></section>
        </div>
      </div>
    `;

    hudRoot.appendChild(modal);
    this.modalEl = modal;
    this.trailEl = modal.querySelector('#ik-campaign-trail') as HTMLDivElement;
    this.detailEl = modal.querySelector('#ik-campaign-briefing') as HTMLDivElement;

    this.bindEvents();
    this.render();
  }

  private bindEvents(): void {
    this.modalEl.addEventListener('click', (e) => {
      const target = e.target as HTMLElement | null;
      if (!target) return;

      if (target === this.modalEl) {
        this.close();
        return;
      }

      const btn = target.closest<HTMLElement>('[data-campaign-action], [data-chapter-id]');
      if (!btn) return;

      const action = btn.dataset.campaignAction;
      if (action === 'close') {
        this.close();
        return;
      }
      if (action === 'skirmish') {
        this.callbacks.onStartSkirmish();
        return;
      }
      if (action === 'siege-defense') {
        this.callbacks.onStartSiegeDefense?.();
        return;
      }
      if (action === 'start-chapter') {
        if (this.selectedChapterId <= this.progress.unlockedChapter) {
          this.callbacks.onStartChapter(this.selectedChapterId);
        }
        return;
      }
      if (action === 'play-briefing') {
        this.callbacks.onPlayBriefing?.(this.selectedChapterId);
        return;
      }

      const rawId = btn.dataset.chapterId;
      if (rawId) {
        const id = Number(rawId);
        if (Number.isInteger(id) && id >= 1 && id <= MAX_CAMPAIGN_CHAPTER) {
          if (id <= this.progress.unlockedChapter) {
            this.selectedChapterId = id;
            this.render();
          }
        }
      }
    });
  }

  public open(chapterId?: number): void {
    this.progress = loadCampaignProgress();
    if (
      chapterId !== undefined &&
      Number.isInteger(chapterId) &&
      chapterId >= 1 &&
      chapterId <= this.progress.unlockedChapter
    ) {
      this.selectedChapterId = chapterId;
    } else if (this.selectedChapterId > this.progress.unlockedChapter) {
      this.selectedChapterId = this.progress.unlockedChapter;
    }
    this.render();
    this.modalEl.classList.remove('hidden');
  }

  public close(): void {
    this.modalEl.classList.add('hidden');
  }

  public isOpen(): boolean {
    return !this.modalEl.classList.contains('hidden');
  }

  public markChapterWon(chapterId: number): CampaignProgress {
    this.progress = saveChapterCompleted(chapterId);
    this.render();
    return this.progress;
  }

  private render(): void {
    const completedSet = new Set(this.progress.completedChapters);

    this.trailEl.innerHTML = CAMPAIGN_CHAPTERS.map((ch) => {
      const unlocked = ch.id <= this.progress.unlockedChapter;
      const completed = completedSet.has(ch.id);
      const selected = ch.id === this.selectedChapterId;
      const statusBadge = completed
        ? '<span class="ik-trail-badge won">✓ Conquered</span>'
        : unlocked
          ? '<span class="ik-trail-badge ready">⚔ Ready</span>'
          : '<span class="ik-trail-badge locked">🔒 Locked</span>';

      return `
        <button
          type="button"
          class="ik-trail-node${selected ? ' selected' : ''}${completed ? ' completed' : ''}${unlocked ? '' : ' locked'}"
          data-chapter-id="${ch.id}"
          ${unlocked ? '' : 'disabled aria-disabled="true"'}
        >
          <div class="ik-trail-top">
            <span class="ik-trail-act">${escapeHtml(ch.act)} · Ch ${ch.id}</span>
            ${statusBadge}
          </div>
          <div class="ik-trail-title">Ch ${ch.id}: ${escapeHtml(ch.title)}</div>
          <div class="ik-trail-warlord">Warlord: <strong>${escapeHtml(ch.villainName)}</strong> (${escapeHtml(ch.villainTitle)})</div>
        </button>
      `;
    }).join('');

    const chapter = getCampaignChapter(this.selectedChapterId) ?? CAMPAIGN_CHAPTERS[0];
    const isUnlocked = chapter.id <= this.progress.unlockedChapter;
    const isCompleted = completedSet.has(chapter.id);

    this.detailEl.innerHTML = `
      <div class="ik-brief-hero">
        <div class="ik-brief-portrait-frame">
          ${getVillainPortraitHtml(chapter.villainId)}
        </div>
        <div class="ik-brief-hero-info">
          <div class="ik-brief-kicker">${escapeHtml(chapter.act)} · Chapter ${chapter.id} of ${MAX_CAMPAIGN_CHAPTER}${isCompleted ? ' · ✓ Conquered' : ''}</div>
          <h3 class="ik-brief-chapter-title">${escapeHtml(chapter.title)}</h3>
          <div class="ik-brief-warlord-tag">Enemy Warlord: <strong>${escapeHtml(chapter.villainName)}</strong> — ${escapeHtml(chapter.villainTitle)}</div>
          <blockquote class="ik-brief-taunt">“${escapeHtml(chapter.briefing.villainTaunt)}”</blockquote>
        </div>
      </div>

      <div class="ik-brief-advisors">
        <div class="ik-advisor-card">
          <div class="ik-advisor-name">🛡 Sir Longarm</div>
          <p class="ik-advisor-text">${escapeHtml(chapter.briefing.longarm)}</p>
        </div>
        <div class="ik-advisor-card">
          <div class="ik-advisor-name">📜 Lord Woolsack</div>
          <p class="ik-advisor-text">${escapeHtml(chapter.briefing.woolsack)}</p>
        </div>
      </div>

      <div class="ik-brief-objectives">
        <span class="ik-brief-obj-label">Mission Objectives</span>
        <div class="ik-brief-obj-chips">${formatGoalChips(chapter)}</div>
      </div>

      <div class="ik-brief-actions">
        <button
          type="button"
          class="ik-camp-march-btn"
          data-campaign-action="start-chapter"
          ${isUnlocked ? '' : 'disabled'}
        >⚔ March to Battle</button>
        <button
          type="button"
          class="ik-camp-voice-btn"
          data-campaign-action="play-briefing"
        >🔊 Hear Briefing</button>
      </div>
    `;
  }
}
