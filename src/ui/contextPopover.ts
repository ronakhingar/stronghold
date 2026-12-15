import type { IsoCamera } from '../render/camera';
import {
  BUILDING_DEFS,
  canReconstructFromRubble,
  canRepairBuilding,
  getRepairCost,
  getRubbleAt,
} from '../sim/buildings';
import { UNIT_DEFS, type RecruitableUnitType } from '../sim/combat';
import { gridToScreenRotated } from '../sim/iso';
import { getTile } from '../sim/map';
import type { Building, Resources, ResourceType, SimState } from '../sim/types';

export type ContextTarget =
  | { kind: 'building'; buildingId: number }
  | { kind: 'rubble'; tx: number; ty: number }
  | null;

export interface ContextPopoverCallbacks {
  onRepair: (buildingId: number) => void;
  onReconstruct: (tx: number, ty: number) => void;
  onToggleGate: (buildingId: number) => void;
  onAutoGate: (buildingId: number) => void;
  onGarrison: (buildingId: number) => void;
  onRecruit: (type: RecruitableUnitType) => void;
  onDemolish: (buildingId: number) => void;
  onClose: () => void;
}

const RESOURCE_DISPLAY_ORDER: ReadonlyArray<{ key: ResourceType; label: string }> = [
  { key: 'stone', label: 'Stone' },
  { key: 'wood', label: 'Wood' },
  { key: 'gold', label: 'Gold' },
  { key: 'wheat', label: 'Wheat' },
  { key: 'flour', label: 'Flour' },
  { key: 'apples', label: 'Apples' },
  { key: 'bread', label: 'Bread' },
  { key: 'meat', label: 'Meat' },
  { key: 'bows', label: 'Bows' },
  { key: 'crossbows', label: 'Xbows' },
  { key: 'spears', label: 'Spears' },
  { key: 'pikes', label: 'Pikes' },
  { key: 'swords', label: 'Swords' },
  { key: 'maces', label: 'Maces' },
];

const CORE_NON_DEMOLISHABLE = new Set<string>(['keep', 'stockpile', 'granary']);

/**
 * Pure zero-DOM formatter for resource costs (e.g. "4 Stone · 2 Wood", "Free").
 */
export function formatResourceCost(cost: Partial<Resources>): string {
  const parts: string[] = [];
  for (let i = 0; i < RESOURCE_DISPLAY_ORDER.length; i++) {
    const { key, label } = RESOURCE_DISPLAY_ORDER[i];
    const amt = cost[key];
    if (typeof amt === 'number' && Number.isFinite(amt) && amt > 0) {
      parts.push(`${Math.ceil(amt)} ${label}`);
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'Free';
}

/**
 * Pure zero-DOM viewport clamping helper.
 * Anchors the popover neatly above the clicked structure (x, y) while keeping it
 * inside [12, viewportW - popW - 12] horizontally and [54, viewportH - 180 - popH] vertically.
 */
export function clampPopoverPosition(
  x: number,
  y: number,
  popW: number,
  popH: number,
  viewportW: number,
  viewportH: number,
): { left: number; top: number } {
  const safeW = Number.isFinite(popW) && popW > 0 ? popW : 0;
  const safeH = Number.isFinite(popH) && popH > 0 ? popH : 0;
  const safeVw = Number.isFinite(viewportW) && viewportW > 0 ? viewportW : 1280;
  const safeVh = Number.isFinite(viewportH) && viewportH > 0 ? viewportH : 720;
  const safeX = Number.isFinite(x) ? x : safeVw * 0.5;
  const safeY = Number.isFinite(y) ? y : safeVh * 0.5;

  const minLeft = 12;
  const maxLeft = Math.max(minLeft, safeVw - safeW - 12);
  const rawLeft = safeX - safeW * 0.5;
  const left = Math.round(Math.min(maxLeft, Math.max(minLeft, rawLeft)));

  const minTop = 54;
  const maxTop = Math.max(minTop, safeVh - 180 - safeH);
  const rawTop = safeY - safeH - 18;
  const top = Math.round(Math.min(maxTop, Math.max(minTop, rawTop)));

  return { left, top };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function countIdleCampfirePeasants(state: Readonly<SimState>): number {
  let count = 0;
  for (let i = 0; i < state.peasants.length; i++) {
    const p = state.peasants[i];
    if (p.role === 'idle' && p.assignedBuildingId === null) {
      count++;
    }
  }
  return count;
}

function canRecruit(state: Readonly<SimState>, type: RecruitableUnitType): boolean {
  const def = UNIT_DEFS[type];
  if (countIdleCampfirePeasants(state) < 1) return false;
  if (state.resources.gold < def.goldCost) return false;
  if (def.weaponCost && state.resources[def.weaponCost] < 1) return false;
  return true;
}

/**
 * Floating on-canvas medieval context action menu anchored above clicked buildings or rubble.
 */
export class ContextPopover {
  private readonly el: HTMLDivElement;
  private readonly callbacks: ContextPopoverCallbacks;
  private target: ContextTarget = null;
  private lastRenderKey = '';

  constructor(hudRoot: HTMLElement, callbacks: ContextPopoverCallbacks) {
    this.callbacks = callbacks;
    this.el = document.createElement('div');
    this.el.id = 'ik-context-popover';
    this.el.className = 'ik-panel ik-context-popover hidden';
    this.el.setAttribute('role', 'dialog');
    this.el.setAttribute('aria-label', 'Structure Context Actions');
    hudRoot.appendChild(this.el);

    this.el.addEventListener('mousedown', (e) => {
      e.stopPropagation();
    });

    this.el.addEventListener('click', (e) => {
      e.stopPropagation();
      const targetEl = e.target as HTMLElement | null;
      const btn = targetEl?.closest<HTMLButtonElement>('[data-ctx-action]');
      if (!btn) return;
      this.handleAction(btn.dataset.ctxAction ?? '');
    });
  }

  public openBuilding(buildingId: number): void {
    this.target = { kind: 'building', buildingId };
    this.lastRenderKey = '';
  }

  public openRubble(tx: number, ty: number): void {
    this.target = { kind: 'rubble', tx, ty };
    this.lastRenderKey = '';
  }

  public close(): void {
    if (this.target === null && this.el.classList.contains('hidden')) {
      return;
    }
    this.target = null;
    this.lastRenderKey = '';
    this.el.classList.add('hidden');
    this.el.innerHTML = '';
  }

  public getTarget(): ContextTarget {
    if (!this.target) return null;
    return this.target.kind === 'building'
      ? { kind: 'building', buildingId: this.target.buildingId }
      : { kind: 'rubble', tx: this.target.tx, ty: this.target.ty };
  }

  public isOpen(): boolean {
    return this.target !== null;
  }

  private handleAction(action: string): void {
    if (action === 'close') {
      this.close();
      this.callbacks.onClose();
      return;
    }

    if (!this.target) return;

    if (this.target.kind === 'rubble') {
      if (action === 'reconstruct') {
        this.callbacks.onReconstruct(this.target.tx, this.target.ty);
      }
      return;
    }

    const bid = this.target.buildingId;
    switch (action) {
      case 'repair':
        this.callbacks.onRepair(bid);
        break;
      case 'toggle-gate':
        this.callbacks.onToggleGate(bid);
        break;
      case 'auto-gate':
        this.callbacks.onAutoGate(bid);
        break;
      case 'garrison':
        this.callbacks.onGarrison(bid);
        break;
      case 'recruit-archer':
        this.callbacks.onRecruit('archer');
        break;
      case 'recruit-crossbowman':
        this.callbacks.onRecruit('crossbowman');
        break;
      case 'recruit-spearman':
        this.callbacks.onRecruit('spearman');
        break;
      case 'recruit-pikeman':
        this.callbacks.onRecruit('pikeman');
        break;
      case 'recruit-swordsman':
        this.callbacks.onRecruit('swordsman');
        break;
      case 'recruit-maceman':
        this.callbacks.onRecruit('maceman');
        break;
      case 'demolish':
        this.callbacks.onDemolish(bid);
        break;
    }
  }

  public sync(state: Readonly<SimState>, camera: IsoCamera): void {
    const target = this.target;
    if (!target) {
      this.el.classList.add('hidden');
      return;
    }

    if (target.kind === 'building') {
      const building = state.buildings.find((b) => b.id === target.buildingId);
      if (!building) {
        this.close();
        return;
      }

      const key = this.buildBuildingKey(state, building);
      if (key !== this.lastRenderKey) {
        this.lastRenderKey = key;
        this.el.innerHTML = this.renderBuildingHtml(state, building);
      }
      this.el.classList.remove('hidden');

      const cx = building.x + (building.width - 1) * 0.5;
      const cy = building.y + (building.height - 1) * 0.5;
      const tile = getTile(state.map, Math.round(cx), Math.round(cy));
      const elev = tile ? tile.elevation : 1;
      const world = gridToScreenRotated(
        cx,
        cy,
        elev,
        camera.rotation,
        state.map.width,
        state.map.height,
      );
      const vp = camera.worldToViewport(world.x, world.y - 26);
      const pos = clampPopoverPosition(
        vp.x,
        vp.y,
        this.el.offsetWidth || 236,
        this.el.offsetHeight || 130,
        camera.viewportWidth,
        camera.viewportHeight,
      );
      this.el.style.left = `${pos.left}px`;
      this.el.style.top = `${pos.top}px`;
      return;
    }

    const rubble = getRubbleAt(state, target.tx, target.ty);
    if (!rubble || !rubble.collapsedBuilding) {
      this.close();
      return;
    }

    const bp = rubble.collapsedBuilding;
    const key = `r:${rubble.x},${rubble.y}:${bp.type}:${state.resources.wood}:${state.resources.stone}:${state.resources.gold}`;
    if (key !== this.lastRenderKey) {
      this.lastRenderKey = key;
      this.el.innerHTML = this.renderRubbleHtml(state, rubble.x, rubble.y);
    }
    this.el.classList.remove('hidden');

    const cx = bp.originX + (bp.width - 1) * 0.5;
    const cy = bp.originY + (bp.height - 1) * 0.5;
    const tile = getTile(state.map, rubble.x, rubble.y);
    const elev = tile ? tile.elevation : 1;
    const world = gridToScreenRotated(
      cx,
      cy,
      elev,
      camera.rotation,
      state.map.width,
      state.map.height,
    );
    const vp = camera.worldToViewport(world.x, world.y - 16);
    const pos = clampPopoverPosition(
      vp.x,
      vp.y,
      this.el.offsetWidth || 236,
      this.el.offsetHeight || 110,
      camera.viewportWidth,
      camera.viewportHeight,
    );
    this.el.style.left = `${pos.left}px`;
    this.el.style.top = `${pos.top}px`;
  }

  private buildBuildingKey(state: Readonly<SimState>, b: Readonly<Building>): string {
    const idle = b.type === 'barracks' ? countIdleCampfirePeasants(state) : 0;
    return [
      'b',
      b.id,
      b.hp,
      b.maxHp,
      b.gateOpen === false ? 0 : 1,
      b.gateManualLock ? 1 : 0,
      b.gateAutoClosed ? 1 : 0,
      b.orientation ?? 'ew',
      b.trapCharges ?? 3,
      idle,
      state.resources.wood,
      state.resources.stone,
      state.resources.gold,
      state.resources.bows,
      state.resources.crossbows,
      state.resources.spears,
      state.resources.pikes,
      state.resources.swords,
      state.resources.maces,
    ].join(':');
  }

  private renderBuildingHtml(state: Readonly<SimState>, b: Readonly<Building>): string {
    const def = BUILDING_DEFS[b.type];
    const damaged = b.hp < b.maxHp;
    const actions: string[] = [];

    if (damaged) {
      const cost = getRepairCost(b);
      const check = canRepairBuilding(state, b.id);
      const costLabel = formatResourceCost(cost);
      actions.push(`
        <button
          class="ik-ctx-btn ik-ctx-repair${check.ok ? '' : ' unaffordable'}"
          type="button"
          data-ctx-action="repair"
          title="${escapeHtml(check.ok ? `Repair ${def.name} to full HP` : (check.reason ?? 'Cannot repair'))}"
        >🔨 Repair (${escapeHtml(costLabel)})</button>
      `);
    }

    if (b.type === 'gatehouse') {
      const isOpen = b.gateOpen !== false;
      const orientTag = b.orientation === 'ns' ? 'N-S Wall' : 'E-W Wall';
      const autoStatus = b.gateManualLock
        ? `<button class="ik-ctx-btn ik-ctx-auto" type="button" data-ctx-action="auto-gate" title="Restore automatic enemy-proximity gate sealing">Auto Proximity</button>`
        : `<span class="ik-ctx-chip${b.gateAutoClosed ? ' sealed' : ''}">${b.gateAutoClosed ? 'Auto-Sealed' : 'Auto Proximity ON'}</span>`;

      actions.push(`
        <div class="ik-ctx-row">
          <button
            class="ik-ctx-btn ik-ctx-gate"
            type="button"
            data-ctx-action="toggle-gate"
          >${isOpen ? '🔒 Close Gate' : '🔓 Open Gate'}</button>
          <span class="ik-ctx-orient">${orientTag}</span>
        </div>
        <div class="ik-ctx-row">
          ${autoStatus}
          <button
            class="ik-ctx-btn ik-ctx-garrison"
            type="button"
            data-ctx-action="garrison"
          >🛡 Garrison Gate</button>
        </div>
      `);
    } else if (
      b.type === 'stone_wall' ||
      b.type === 'square_tower' ||
      b.type === 'great_tower' ||
      b.type === 'stone_stairs'
    ) {
      const garrisonLabel =
        b.type === 'great_tower'
          ? '🛡 Garrison Great Tower'
          : b.type === 'square_tower'
            ? '🛡 Garrison Tower'
            : b.type === 'stone_stairs'
              ? '🛡 Climb Stairs'
              : '🛡 Garrison Wall';
      actions.push(`
        <button
          class="ik-ctx-btn ik-ctx-garrison"
          type="button"
          data-ctx-action="garrison"
        >${garrisonLabel}</button>
      `);
    } else if (b.type === 'barracks') {
      const units: Array<{ type: RecruitableUnitType; label: string; weapon: string }> = [
        { type: 'archer', label: 'Archer', weapon: 'Bow' },
        { type: 'crossbowman', label: 'Crossbow', weapon: 'Xbow' },
        { type: 'spearman', label: 'Spear', weapon: 'Spear' },
        { type: 'pikeman', label: 'Pike', weapon: 'Pike' },
        { type: 'swordsman', label: 'Sword', weapon: 'Sword' },
        { type: 'maceman', label: 'Mace', weapon: 'Mace' },
      ];
      const recruitBtns = units
        .map((u) => {
          const ok = canRecruit(state, u.type);
          const uDef = UNIT_DEFS[u.type];
          return `
            <button
              class="ik-ctx-btn ik-ctx-recruit${ok ? '' : ' unaffordable'}"
              type="button"
              data-ctx-action="recruit-${u.type}"
              title="Recruit ${u.label} (${uDef.goldCost}g + 1 ${u.weapon})"
            >${u.label} (${uDef.goldCost}g)</button>
          `;
        })
        .join('');
      actions.push(`<div class="ik-ctx-recruit-grid">${recruitBtns}</div>`);
    } else if (b.type === 'kill_pit') {
      const charges = b.trapCharges ?? 3;
      actions.push(`
        <div class="ik-ctx-row">
          <span class="ik-ctx-chip${charges <= 0 ? ' sealed' : ''}">⚔ Trap Charges: ${charges}/3</span>
        </div>
      `);
    } else if (b.type === 'brazier') {
      actions.push(`
        <div class="ik-ctx-row">
          <span class="ik-ctx-chip">🔥 Fire Arrows: 3.5 Tiles (+5 Dmg)</span>
        </div>
      `);
    }

    if (!CORE_NON_DEMOLISHABLE.has(b.type)) {
      actions.push(`
        <button
          class="ik-ctx-btn ik-ctx-demolish"
          type="button"
          data-ctx-action="demolish"
          title="Demolish ${escapeHtml(def.name)} (50% resource refund)"
        >✕ Demolish</button>
      `);
    }

    const hpClass = damaged ? 'damaged' : 'healthy';
    return `
      <div class="ik-ctx-head">
        <div class="ik-ctx-title-group">
          <span class="ik-ctx-name">${escapeHtml(def.name)}</span>
          <span class="ik-ctx-hp ${hpClass}">${b.hp}/${b.maxHp} HP</span>
        </div>
        <button class="ik-ctx-close" type="button" data-ctx-action="close" aria-label="Close">×</button>
      </div>
      <div class="ik-ctx-actions">
        ${actions.join('')}
      </div>
    `;
  }

  private renderRubbleHtml(state: Readonly<SimState>, tx: number, ty: number): string {
    const check = canReconstructFromRubble(state, tx, ty);
    const bp = check.blueprint;
    const name = bp ? BUILDING_DEFS[bp.type].name : 'Structure';
    const costLabel = formatResourceCost(check.cost);

    return `
      <div class="ik-ctx-head">
        <div class="ik-ctx-title-group">
          <span class="ik-ctx-name">Breached ${escapeHtml(name)}</span>
          <span class="ik-ctx-hp breached">Ruins</span>
        </div>
        <button class="ik-ctx-close" type="button" data-ctx-action="close" aria-label="Close">×</button>
      </div>
      <div class="ik-ctx-actions">
        <button
          class="ik-ctx-btn ik-ctx-reconstruct${check.ok ? '' : ' unaffordable'}"
          type="button"
          data-ctx-action="reconstruct"
          title="${escapeHtml(check.ok ? `Reconstruct ${name}` : (check.reason ?? 'Cannot reconstruct'))}"
        >🏗 Reconstruct (${escapeHtml(costLabel)})</button>
      </div>
    `;
  }
}
