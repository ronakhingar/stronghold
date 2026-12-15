import { MedievalAudio, type MusicMood, type VoiceClipKey, type VoicePriority } from './audio/sfx';
import { computeEdgeScrollDelta, DEFAULT_ZOOM, IsoCamera } from './render/camera';
import {
  IsoRenderer,
  type BuildTool,
  type OrderMarkerOverlay,
  type SelectionBoxOverlay,
} from './render/renderer';
import { UNIT_WALL_ELEVATION_PX } from './render/unitRenderer';
import {
  BUILDING_DEFS,
  computeWallLineCoords,
  detectPreferredOrientation,
  getBuildingAt,
  getRubbleAt,
  isRotatableBuilding,
  type PlaceBuildingResult,
  type RepairAndRebuildAllResult,
  type RepairBuildingResult,
} from './sim/buildings';
import { UNIT_DEFS, type RecruitableUnitType, type RecruitUnitResult } from './sim/combat';
import { getCampaignChapter } from './sim/campaign';
import { GameEngine } from './sim/engine';
import { gridToScreenRotated, screenToTileRotated } from './sim/iso';
import {
  generateValleyMap,
  getMapStats,
  getTile,
  PLAYABLE_MAP_HEIGHT,
  PLAYABLE_MAP_WIDTH,
} from './sim/map';
import { findNearestWalkableTile } from './sim/pathfinding';
import type {
  Building,
  BuildingOrientation,
  CameraRotation,
  GameStatus,
  MapStats,
  RationLevel,
  Resources,
  ScreenPoint,
  SiegeState,
  SimSpeed,
  SimState,
  TaxLevel,
  TileCoord,
  Unit,
  UnitFaction,
  UnitType,
} from './sim/types';
import { CampaignModal } from './ui/campaignModal';
import { ContextPopover, type ContextTarget } from './ui/contextPopover';
import { MinimapController } from './ui/minimap';
import { ScribeHud, type BuildTab } from './ui/scribeHud';

declare global {
  interface Window {
    __IRONKEEP__?: {
      engine: GameEngine;
      camera: IsoCamera;
      getHoveredTile: () => TileCoord | null;
      getFrameCount: () => number;
      getMapStats: () => MapStats;
      selectBuildTool: (tool: BuildTool) => void;
      getSelectedBuildTool: () => BuildTool;
      rotatePlacement: () => BuildingOrientation;
      getPlacementOrientation: () => BuildingOrientation;
      setPlacementOrientation: (orientation: BuildingOrientation) => void;
      rotateViewCW: () => CameraRotation;
      rotateViewCCW: () => CameraRotation;
      setViewRotation: (rotation: CameraRotation) => CameraRotation;
      getViewRotation: () => CameraRotation;
      setEdgeScrollEnabled: (enabled: boolean) => void;
      isEdgeScrollEnabled: () => boolean;
      zoomIn: () => number;
      zoomOut: () => number;
      placeSelectedAt: (tx: number, ty: number) => PlaceBuildingResult;
      setRationLevel: (level: RationLevel) => void;
      setTaxLevel: (level: TaxLevel) => void;
      panViaMinimap: (tx: number, ty: number) => void;
      setActiveBuildTab: (tab: BuildTab) => void;
      getActiveBuildTab: () => BuildTab;
      placeWallLine: (
        x0: number,
        y0: number,
        x1: number,
        y1: number,
      ) => { placed: Building[]; skipped: number };
      toggleGatehouse: (buildingId: number) => boolean;
      recruitUnit: (type: RecruitableUnitType) => RecruitUnitResult;
      selectUnits: (unitIds: number[]) => void;
      commandSelectedMove: (goal: TileCoord) => number;
      commandSelectedAttack: (targetUnitId: number) => number;
      spawnEnemyUnit: (type: UnitType, x: number, y: number) => Unit;
      getUnits: () => readonly Unit[];
      triggerNextWaveNow: () => boolean;
      resetGame: (seed?: number) => void;
      toggleMute: () => boolean;
      isMuted: () => boolean;
      toggleMusic: () => boolean;
      isMusicMuted: () => boolean;
      toggleVoice: () => boolean;
      isVoiceMuted: () => boolean;
      playVoice: (key: VoiceClipKey, priority?: VoicePriority) => boolean;
      getMusicMood: () => MusicMood;
      getSiegeState: () => Readonly<SiegeState>;
      getGameStatus: () => GameStatus;
      repairBuilding: (buildingId: number) => RepairBuildingResult;
      reconstructFromRubble: (tx: number, ty: number) => PlaceBuildingResult;
      repairAndRebuildAll: () => RepairAndRebuildAllResult;
      setGatehouseAutoMode: (buildingId: number) => boolean;
      openContextAtTile: (tx: number, ty: number) => boolean;
      getContextPopoverState: () => { open: boolean; target: ContextTarget };
      startCampaignChapter: (chapterId: number) => boolean;
      startSkirmish: (seed?: number) => void;
      startSiegeDefense: (seed?: number) => void;
      openCampaignModal: (chapterId?: number) => void;
      closeCampaignModal: () => void;
      isCampaignModalOpen: () => boolean;
    };
  }
}

function formatRotationToast(rotation: CameraRotation): string {
  switch (rotation) {
    case 0:
      return 'View: North (0°)';
    case 1:
      return 'View: East (90°)';
    case 2:
      return 'View: South (180°)';
    case 3:
      return 'View: West (270°)';
  }
}

function formatCostDelta(cost: Partial<Resources>, sign: '-' | '+', multiplier = 1): string {
  const parts: string[] = [];
  if (cost.wood && cost.wood > 0) {
    const amt = Math.floor(cost.wood * multiplier);
    if (amt > 0) parts.push(`${sign}${amt} Wood`);
  }
  if (cost.stone && cost.stone > 0) {
    const amt = Math.floor(cost.stone * multiplier);
    if (amt > 0) parts.push(`${sign}${amt} Stone`);
  }
  if (cost.gold && cost.gold > 0) {
    const amt = Math.floor(cost.gold * multiplier);
    if (amt > 0) parts.push(`${sign}${amt} Gold`);
  }
  if (cost.meat && cost.meat > 0) {
    const amt = Math.floor(cost.meat * multiplier);
    if (amt > 0) parts.push(`${sign}${amt} Meat`);
  }
  return parts.join(', ');
}

function isResourceFailureReason(reason?: string): boolean {
  if (!reason) return false;
  const lower = reason.toLowerCase();
  return (
    lower.includes('not enough') ||
    lower.includes('need ') ||
    lower.includes('gold') ||
    lower.includes('wood') ||
    lower.includes('stone') ||
    lower.includes('bow') ||
    lower.includes('crossbow') ||
    lower.includes('spear') ||
    lower.includes('pike') ||
    lower.includes('sword') ||
    lower.includes('mace') ||
    lower.includes('peasant')
  );
}

function getUnitViewportCenter(
  state: Readonly<SimState>,
  camera: IsoCamera,
  unit: Readonly<Unit>,
  renderer?: IsoRenderer,
): ScreenPoint {
  const pos = renderer
    ? renderer.getInterpolatedEntityPosition(unit.id, unit.x, unit.y)
    : { x: unit.x, y: unit.y };
  const tx = Math.max(0, Math.min(state.map.width - 1, Math.round(pos.x)));
  const ty = Math.max(0, Math.min(state.map.height - 1, Math.round(pos.y)));
  const tile = getTile(state.map, tx, ty);
  const elev = tile ? tile.elevation : 1;
  const world = gridToScreenRotated(
    pos.x,
    pos.y,
    elev,
    camera.rotation,
    state.map.width,
    state.map.height,
  );
  // Center pick point around unit torso, accounting for wall/tower elevation lift
  const liftedY = world.y - Math.max(0, unit.wallHeight) * UNIT_WALL_ELEVATION_PX - 10;
  return camera.worldToViewport(world.x, liftedY);
}

function pickUnitAtViewport(
  state: Readonly<SimState>,
  camera: IsoCamera,
  vx: number,
  vy: number,
  faction: UnitFaction,
  maxRadiusPx = 24,
  renderer?: IsoRenderer,
): Unit | null {
  let best: Unit | null = null;
  let bestDist = maxRadiusPx;

  for (let i = 0; i < state.units.length; i++) {
    const u = state.units[i];
    if (u.faction !== faction || u.state === 'dead' || u.hp <= 0) continue;
    const pt = getUnitViewportCenter(state, camera, u, renderer);
    const d = Math.hypot(pt.x - vx, pt.y - vy);
    if (d <= bestDist) {
      bestDist = d;
      best = u;
    }
  }

  return best;
}

function boot(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement | null;
  const hudRoot = document.getElementById('hud-root') as HTMLDivElement | null;

  if (!canvas || !hudRoot) {
    throw new Error('Missing #game-canvas or #hud-root in index.html');
  }

  // Initialize deterministic valley map (80x80, seed 1066) & headless sim engine.
  const initialMap = generateValleyMap(PLAYABLE_MAP_WIDTH, PLAYABLE_MAP_HEIGHT, 1066);
  const engine = new GameEngine(initialMap, 1);
  const audio = new MedievalAudio();
  const camera = new IsoCamera(window.innerWidth, window.innerHeight, DEFAULT_ZOOM);

  const unlockAudio = (): void => {
    audio.unlock();
  };
  window.addEventListener('pointerdown', unlockAudio, { passive: true });
  window.addEventListener('keydown', unlockAudio, { passive: true });

  const centerOnKeep = (): void => {
    const activeMap = engine.getState().map;
    const kTile = getTile(activeMap, activeMap.keepSite.x, activeMap.keepSite.y);
    const kElev = kTile ? kTile.elevation : 1;
    camera.centerOnTile(activeMap.keepSite.x, activeMap.keepSite.y, kElev, activeMap);
    camera.clampToMap(activeMap);
  };

  centerOnKeep();

  const renderer = new IsoRenderer(canvas, camera, initialMap);
  const handleResize = (): void => {
    renderer.resize(window.innerWidth, window.innerHeight, window.devicePixelRatio || 1);
    camera.clampToMap(engine.getState().map);
  };
  handleResize();
  window.addEventListener('resize', handleResize);

  let hoveredTile: TileCoord | null = null;
  let lastMousePos: { x: number; y: number } | null = null;
  let mouseX = 0;
  let mouseY = 0;
  let pointerInsideCanvas = false;
  let edgeScrollEnabled = true;
  let frameCount = 0;
  let selectedBuildTool: BuildTool = null;
  let repairToolActive = false;
  let selectedBuildingId: number | null = null;
  let placementOrientation: BuildingOrientation = 'ew';
  let manualOrientationLocked = false;
  let displayedFps = 60;

  // Phase 4 overlay interaction states
  let wallDragStart: TileCoord | null = null;
  let wallDragCoords: TileCoord[] = [];
  let selectionBox: SelectionBoxOverlay | null = null;
  let orderMarker: OrderMarkerOverlay | null = null;

  let hud: ScribeHud;
  let minimap: MinimapController;
  let contextPopover: ContextPopover;
  let campaignModal: CampaignModal;
  let recordedCampaignVictoryChapter: number | null = null;

  const updateAutoOrientationFromHover = (): void => {
    if (
      !manualOrientationLocked &&
      hoveredTile &&
      selectedBuildTool &&
      selectedBuildTool !== 'demolish' &&
      isRotatableBuilding(selectedBuildTool)
    ) {
      const detected = detectPreferredOrientation(
        engine.getState(),
        selectedBuildTool,
        hoveredTile.x,
        hoveredTile.y,
      );
      if (detected !== placementOrientation) {
        placementOrientation = detected;
        if (hud) {
          hud.syncToolSelection(selectedBuildTool, engine.getState(), placementOrientation);
        }
      }
    }
  };

  const updateHoveredFromMouse = (): void => {
    if (!lastMousePos) return;
    const world = camera.viewportToWorld(lastMousePos.x, lastMousePos.y);
    hoveredTile = screenToTileRotated(world.x, world.y, engine.getState().map, camera.rotation);
    updateAutoOrientationFromHover();
  };

  const syncHudNow = (): void => {
    hud.sync(
      engine.getState(),
      {
        fps: displayedFps,
        zoom: camera.zoom,
        rotation: camera.rotation,
        edgeScrollEnabled,
      },
      selectedBuildTool,
      placementOrientation,
      repairToolActive,
    );
  };

  const rotateViewCW = (): CameraRotation => {
    const next = camera.rotateCW(engine.getState().map);
    hud.syncCompass(next);
    hud.showToast(formatRotationToast(next), 'info');
    updateHoveredFromMouse();
    return next;
  };

  const rotateViewCCW = (): CameraRotation => {
    const next = camera.rotateCCW(engine.getState().map);
    hud.syncCompass(next);
    hud.showToast(formatRotationToast(next), 'info');
    updateHoveredFromMouse();
    return next;
  };

  const setViewRotation = (rotation: CameraRotation): CameraRotation => {
    const next = camera.setRotation(rotation, engine.getState().map);
    hud.syncCompass(next);
    updateHoveredFromMouse();
    return next;
  };

  const zoomIn = (): number => {
    camera.zoomAt(camera.viewportWidth * 0.5, camera.viewportHeight * 0.5, 1.18);
    camera.clampToMap(engine.getState().map);
    updateHoveredFromMouse();
    syncHudNow();
    return camera.zoom;
  };

  const zoomOut = (): number => {
    camera.zoomAt(camera.viewportWidth * 0.5, camera.viewportHeight * 0.5, 0.85);
    camera.clampToMap(engine.getState().map);
    updateHoveredFromMouse();
    syncHudNow();
    return camera.zoom;
  };

  const setEdgeScrollEnabled = (enabled: boolean): void => {
    edgeScrollEnabled = enabled;
    hud.syncEdgeScrollButton(edgeScrollEnabled);
  };

  const handleToggleEdgeScroll = (): void => {
    setEdgeScrollEnabled(!edgeScrollEnabled);
    hud.showToast(
      edgeScrollEnabled ? 'Mouse Edge-Scrolling Enabled' : 'Mouse Edge-Scrolling Disabled',
      'info',
    );
  };

  const rotatePlacement = (): BuildingOrientation => {
    placementOrientation = placementOrientation === 'ew' ? 'ns' : 'ew';
    manualOrientationLocked = true;
    if (selectedBuildTool === 'stone_stairs') {
      hud.showToast(
        placementOrientation === 'ns'
          ? 'Stone Stairs rotated: N-S Wall (Passage E-W)'
          : 'Stone Stairs rotated: E-W Wall (Passage N-S)',
        'info',
      );
    } else {
      hud.showToast(
        placementOrientation === 'ns'
          ? 'Gatehouse rotated: N-S Wall (Passage E-W)'
          : 'Gatehouse rotated: E-W Wall (Passage N-S)',
        'info',
      );
    }
    hud.syncToolSelection(selectedBuildTool, engine.getState(), placementOrientation);
    return placementOrientation;
  };

  const setPlacementOrientation = (orientation: BuildingOrientation): void => {
    placementOrientation = orientation;
    manualOrientationLocked = true;
    hud.syncToolSelection(selectedBuildTool, engine.getState(), placementOrientation);
  };

  const setRepairToolActive = (active: boolean): void => {
    repairToolActive = active;
    if (active) {
      selectedBuildTool = null;
      wallDragStart = null;
      wallDragCoords = [];
      selectionBox = null;
      contextPopover.close();
      canvas.style.cursor = 'crosshair';
    } else {
      canvas.style.cursor = selectedBuildTool ? 'crosshair' : 'default';
    }
    hud.syncToolSelection(selectedBuildTool, engine.getState(), placementOrientation, repairToolActive);
  };

  const selectBuildTool = (tool: BuildTool): void => {
    selectedBuildTool = tool;
    if (tool !== null) {
      repairToolActive = false;
      contextPopover.close();
    }
    manualOrientationLocked = false;
    placementOrientation =
      tool && tool !== 'demolish' && isRotatableBuilding(tool) && hoveredTile
        ? detectPreferredOrientation(engine.getState(), tool, hoveredTile.x, hoveredTile.y)
        : 'ew';
    wallDragStart = null;
    wallDragCoords = [];
    selectionBox = null;
    if (tool !== null) {
      selectedBuildingId = null;
      engine.selectUnits([]);
    }
    canvas.style.cursor = selectedBuildTool || repairToolActive ? 'crosshair' : 'default';
    hud.syncToolSelection(selectedBuildTool, engine.getState(), placementOrientation, repairToolActive);
  };

  const setRationLevel = (level: RationLevel): void => {
    engine.setRationLevel(level);
    syncHudNow();
  };

  const setTaxLevel = (level: TaxLevel): void => {
    engine.setTaxLevel(level);
    syncHudNow();
  };

  const setActiveBuildTab = (tab: BuildTab): void => {
    hud.setActiveBuildTab(tab);
    hud.syncToolSelection(selectedBuildTool, engine.getState(), placementOrientation);
  };

  const playUnitSelectVoice = (units: readonly Unit[]): void => {
    if (units.length === 0) return;
    if (units.some((u) => u.type === 'lord')) {
      audio.playVoice('lord_select');
    } else if (units.some((u) => u.type === 'archer' || u.type === 'crossbowman')) {
      audio.playVoice('archer_ready');
    } else {
      audio.playVoice('infantry_ready');
    }
  };

  const playUnitOrderVoice = (units: readonly Unit[], order: 'move' | 'attack'): void => {
    if (units.length === 0) return;
    const hasArcher = units.some((u) => u.type === 'archer' || u.type === 'crossbowman');
    if (order === 'attack') {
      audio.playVoice(hasArcher ? 'archer_attack' : 'infantry_attack');
    } else {
      audio.playVoice(hasArcher ? 'archer_move' : 'infantry_move');
    }
  };

  const handleRecruitUnit = (type: RecruitableUnitType): RecruitUnitResult => {
    const res = engine.recruitUnit(type);
    if (res.ok && res.unit) {
      const def = UNIT_DEFS[type];
      hud.showToast(`Recruited ${def.name} at Stone Barracks`, 'success');
      syncHudNow();
    } else {
      hud.showToast(res.reason ?? 'Unable to recruit unit', 'error');
      audio.playVoice(isResourceFailureReason(res.reason) ? 'need_resources' : 'cant_place');
    }
    return res;
  };

  const handleToggleGatehouse = (buildingId: number): boolean => {
    const isOpen = engine.toggleGatehouse(buildingId);
    hud.showToast(isOpen ? 'Gatehouse opened — portcullis raised' : 'Gatehouse sealed — portcullis lowered', 'info');
    syncHudNow();
    return isOpen;
  };

  const handleSetGatehouseAutoMode = (buildingId: number): boolean => {
    const ok = engine.setGatehouseAutoMode(buildingId);
    if (ok) {
      hud.showToast('Gatehouse returned to Auto Proximity mode', 'info');
      syncHudNow();
    }
    return ok;
  };

  const handleRepairBuilding = (buildingId: number): RepairBuildingResult => {
    const res = engine.repairBuilding(buildingId);
    if (res.ok) {
      const b = engine.getState().buildings.find((item) => item.id === buildingId);
      const name = b ? BUILDING_DEFS[b.type].name : 'Structure';
      const costSummary = formatCostDelta(res.cost, '-', 1);
      hud.showToast(
        `Repaired ${name}${costSummary ? ` (${costSummary})` : ''}`,
        'success',
      );
      syncHudNow();
    } else {
      hud.showToast(res.reason ?? 'Unable to repair structure', 'error');
    }
    return res;
  };

  const handleReconstructFromRubble = (tx: number, ty: number): PlaceBuildingResult => {
    const res = engine.reconstructFromRubble(tx, ty);
    if (res.ok && res.building) {
      const def = BUILDING_DEFS[res.building.type];
      const costSummary = formatCostDelta(def.cost, '-', 1);
      hud.showToast(
        `Rebuilt ${def.name}${costSummary ? ` (${costSummary})` : ''}`,
        'success',
      );
      selectedBuildingId = res.building.id;
      if (contextPopover.isOpen()) {
        contextPopover.openBuilding(res.building.id);
      }
      syncHudNow();
    } else {
      hud.showToast(res.reason ?? 'Unable to reconstruct from rubble', 'error');
    }
    return res;
  };

  const handleRepairAll = (): RepairAndRebuildAllResult => {
    const res = engine.repairAndRebuildAll();
    if (res.repairedCount > 0 || res.rebuiltCount > 0) {
      const parts: string[] = [];
      if (res.repairedCount > 0) {
        parts.push(`Repaired ${res.repairedCount} structure${res.repairedCount === 1 ? '' : 's'}`);
      }
      if (res.rebuiltCount > 0) {
        parts.push(`Rebuilt ${res.rebuiltCount} breach${res.rebuiltCount === 1 ? '' : 'es'}`);
      }
      hud.showToast(parts.join(' · '), 'success');
      syncHudNow();
    } else {
      hud.showToast('No repairs or reconstructions could be completed (check resources)', 'info');
    }
    return res;
  };

  const handleGarrisonBuilding = (buildingId: number): void => {
    const state = engine.getState();
    const b = state.buildings.find((item) => item.id === buildingId);
    if (!b) return;

    const selectedUnits = state.units.filter(
      (u) => u.selected && u.faction === 'player' && u.state !== 'dead' && u.hp > 0,
    );
    if (selectedUnits.length === 0) {
      const archers = state.units
        .filter((u) => u.faction === 'player' && u.type === 'archer' && u.state !== 'dead' && u.hp > 0)
        .map((u) => u.id);
      if (archers.length > 0) {
        engine.selectUnits(archers);
      } else {
        hud.showToast('Recruit or select troops first to garrison fortifications', 'info');
        return;
      }
    }

    const goal = { x: b.x, y: b.y };
    const count = engine.commandSelectedMove(goal, true);
    if (count > 0) {
      orderMarker = { x: goal.x, y: goal.y, kind: 'move', age: 0 };
      const movingUnits = engine
        .getState()
        .units.filter((u) => u.selected && u.faction === 'player' && u.state !== 'dead' && u.hp > 0);
      playUnitOrderVoice(movingUnits, 'move');
      hud.showToast(`Ordered ${count} troop${count === 1 ? '' : 's'} to garrison ${BUILDING_DEFS[b.type].name}`, 'success');
    } else {
      hud.showToast('No path to wall — build Stone Stairs adjacent to walls', 'error');
    }
  };

  const handleDemolishBuildingById = (buildingId: number): void => {
    const b = engine.getState().buildings.find((item) => item.id === buildingId);
    if (!b) return;
    const def = BUILDING_DEFS[b.type];
    const ok = engine.demolishAt(b.x, b.y);
    if (ok) {
      const refundSummary = formatCostDelta(def.cost, '+', 0.5);
      const suffix = refundSummary ? ` (${refundSummary} refunded)` : '';
      hud.showToast(`Demolished ${def.name}${suffix}`, 'success');
      if (selectedBuildingId === buildingId) {
        selectedBuildingId = null;
      }
      contextPopover.close();
      syncHudNow();
    } else {
      hud.showToast(`${def.name} cannot be demolished`, 'error');
    }
  };

  const openContextAtTile = (tx: number, ty: number): boolean => {
    const state = engine.getState();
    const b = getBuildingAt(state, tx, ty);
    if (b) {
      selectedBuildingId = b.id;
      contextPopover.openBuilding(b.id);
      contextPopover.sync(state, camera);
      return true;
    }
    const r = getRubbleAt(state, tx, ty);
    if (r && r.collapsedBuilding) {
      selectedBuildingId = null;
      contextPopover.openRubble(r.x, r.y);
      contextPopover.sync(state, camera);
      return true;
    }
    contextPopover.close();
    return false;
  };

  let skirmishCounter = 0;
  const handleSpawnSkirmish = (): void => {
    const state = engine.getState();
    const offsets: ReadonlyArray<readonly [number, number]> = [
      [11, 8],
      [-11, 9],
      [12, -9],
      [-12, -8],
    ];
    const [ox, oy] = offsets[skirmishCounter % offsets.length];
    skirmishCounter++;

    const activeMap = state.map;
    const anchorX = Math.max(2, Math.min(activeMap.width - 3, activeMap.keepSite.x + ox));
    const anchorY = Math.max(2, Math.min(activeMap.height - 3, activeMap.keepSite.y + oy));

    const raidTypes: UnitType[] = ['spearman', 'spearman', 'archer'];
    let spawned = 0;
    for (let i = 0; i < raidTypes.length; i++) {
      const spot = findNearestWalkableTile(state, anchorX + i, anchorY + (i % 2), 10);
      if (spot) {
        engine.spawnEnemyUnit(raidTypes[i], spot.x, spot.y);
        spawned++;
      }
    }

    if (spawned > 0) {
      hud.showToast(`Enemy Skirmish Raid spotted! (${spawned} raiders approaching)`, 'error');
      syncHudNow();
    } else {
      hud.showToast('No open approach available for skirmish raiders', 'error');
    }
  };

  const placeSelectedAt = (tx: number, ty: number): PlaceBuildingResult => {
    if (selectedBuildTool === null) {
      return { ok: false, reason: 'No build tool selected' };
    }

    if (selectedBuildTool === 'demolish') {
      const target = getBuildingAt(engine.getState(), tx, ty);
      if (!target) {
        hud.showToast('No building on that tile to demolish', 'error');
        return { ok: false, reason: 'No building at tile' };
      }
      const def = BUILDING_DEFS[target.type];
      const ok = engine.demolishAt(tx, ty);
      if (ok) {
        const refundSummary = formatCostDelta(def.cost, '+', 0.5);
        const suffix = refundSummary ? ` (${refundSummary} refunded)` : '';
        hud.showToast(`Demolished ${def.name}${suffix}`, 'success');
        if (selectedBuildingId === target.id) {
          selectedBuildingId = null;
        }
        syncHudNow();
        return { ok: true };
      }
      hud.showToast(`${def.name} is a core castle building and cannot be demolished`, 'error');
      return { ok: false, reason: `${def.name} cannot be demolished` };
    }

    const orientArg = isRotatableBuilding(selectedBuildTool)
      ? manualOrientationLocked
        ? placementOrientation
        : detectPreferredOrientation(engine.getState(), selectedBuildTool, tx, ty)
      : undefined;
    const result = engine.placeBuilding(selectedBuildTool, tx, ty, orientArg);
    if (result.ok && result.building) {
      const def = BUILDING_DEFS[selectedBuildTool];
      const costSummary = formatCostDelta(def.cost, '-', 1);
      const suffix = costSummary ? ` (${costSummary})` : '';
      hud.showToast(`Constructed ${def.name}${suffix}`, 'success');
      updateAutoOrientationFromHover();
      syncHudNow();
    } else {
      hud.showToast(result.reason ?? 'Cannot build here', 'error');
      audio.playVoice(isResourceFailureReason(result.reason) ? 'need_resources' : 'cant_place');
    }
    return result;
  };

  const handleSendWaveNow = (): boolean => {
    const launched = engine.triggerNextWaveNow();
    if (launched) {
      const s = engine.getState().siege;
      hud.showToast(`Wave ${s.currentWave}/${s.totalWaves}: ${s.activeWaveTitle} approaches!`, 'error');
      audio.playBatch(engine.drainAudioEvents());
      syncHudNow();
    }
    return launched;
  };

  const resetUiAfterModeStart = (): void => {
    engine.drainAudioEvents();
    audio.setMusicMood('peace');
    selectedBuildTool = null;
    repairToolActive = false;
    selectedBuildingId = null;
    recordedCampaignVictoryChapter = null;
    contextPopover.close();
    placementOrientation = 'ew';
    manualOrientationLocked = false;
    wallDragStart = null;
    wallDragCoords = [];
    selectionBox = null;
    orderMarker = null;
    canvas.style.cursor = 'default';

    const freshState = engine.getState();
    camera.rotation = 0;
    minimap.refreshTerrain(freshState.map);
    centerOnKeep();
    updateHoveredFromMouse();
    hud.syncCompass(0);
    hud.syncToolSelection(null, freshState, placementOrientation);
    syncHudNow();
    hud.updateInspector(freshState, hoveredTile, selectedBuildingId, selectedBuildTool);
    minimap.render(freshState);
  };

  const handleRestartGame = (seed?: number): void => {
    engine.resetGame(seed);
    resetUiAfterModeStart();
    hud.showToast('A fresh battle begins at Ironkeep!', 'info');
  };

  const handleStartCampaignChapter = (chapterId: number): boolean => {
    const chapter = engine.startCampaignChapter(chapterId);
    if (!chapter) {
      return false;
    }
    resetUiAfterModeStart();
    campaignModal.close();
    audio.unlock(true);
    audio.playVoice(`brief_ch${chapter.id}` as VoiceClipKey, 'high');
    hud.showToast(`Chapter ${chapter.id}: ${chapter.title}`, 'info');
    return true;
  };

  const handleStartSkirmish = (seed?: number): void => {
    engine.startSkirmish(seed);
    resetUiAfterModeStart();
    campaignModal.close();
    hud.showToast('Skirmish mode started at Ironkeep!', 'info');
  };

  const handleStartSiegeDefense = (seed?: number): void => {
    engine.startSiegeDefense(seed);
    resetUiAfterModeStart();
    campaignModal.close();
    hud.showToast('Castle Siege Defense — Man the walls!', 'info');
  };

  const handleToggleMute = (): boolean => {
    const muted = audio.toggleMute();
    hud.syncMuteButton(muted);
    return muted;
  };

  const handleToggleMusic = (): boolean => {
    const muted = audio.toggleMusic();
    hud.syncMusicButton(muted);
    hud.showToast(muted ? 'Medieval Music Muted' : 'Medieval Music Playing', 'info');
    return muted;
  };

  const handleToggleVoice = (): boolean => {
    const muted = audio.toggleVoice();
    hud.syncVoiceButton(muted);
    hud.showToast(muted ? 'Medieval Voices Muted' : 'Medieval Voices Enabled', 'info');
    return muted;
  };

  // Mount Stronghold (2001) Bottom Wood-and-Stone Control Bar & Scribe Book (all 5 tabs live)
  hud = new ScribeHud(hudRoot, initialMap, {
    onTogglePause: () => {
      engine.togglePause();
      syncHudNow();
    },
    onSetSpeed: (speed: SimSpeed) => {
      engine.setSpeed(speed);
      syncHudNow();
    },
    onCenterKeep: () => {
      centerOnKeep();
      updateHoveredFromMouse();
    },
    onSelectBuildTool: (tool: BuildTool) => {
      selectBuildTool(selectedBuildTool === tool ? null : tool);
    },
    onRotatePlacement: () => {
      rotatePlacement();
    },
    onToggleRepairTool: () => {
      setRepairToolActive(!repairToolActive);
    },
    onRepairAll: () => {
      handleRepairAll();
    },
    onRotateViewCW: () => {
      rotateViewCW();
    },
    onRotateViewCCW: () => {
      rotateViewCCW();
    },
    onZoomIn: () => {
      zoomIn();
    },
    onZoomOut: () => {
      zoomOut();
    },
    onToggleEdgeScroll: handleToggleEdgeScroll,
    onSetRationLevel: setRationLevel,
    onSetTaxLevel: setTaxLevel,
    onRecruitUnit: handleRecruitUnit,
    onToggleGatehouse: handleToggleGatehouse,
    onSpawnSkirmish: handleSpawnSkirmish,
    onSendWaveNow: () => {
      handleSendWaveNow();
    },
    onRestartGame: () => {
      handleRestartGame();
    },
    onOpenCampaign: () => {
      const curId = engine.getState().campaign.chapterId;
      campaignModal.open(curId ?? undefined);
    },
    onStartSiegeDefense: () => {
      handleStartSiegeDefense();
    },
    onNextChapter: () => {
      const curId = engine.getState().campaign.chapterId;
      if (curId !== null && curId < 5) {
        const nextChapter = getCampaignChapter(curId + 1);
        if (nextChapter) {
          handleStartCampaignChapter(nextChapter.id);
        }
      }
    },
    onToggleMute: handleToggleMute,
    onToggleMusic: () => {
      handleToggleMusic();
    },
    onToggleVoice: () => {
      handleToggleVoice();
    },
  });

  minimap = new MinimapController(hud.getMinimapCanvas(), initialMap, camera, () => {
    updateHoveredFromMouse();
  });

  contextPopover = new ContextPopover(hudRoot, {
    onRepair: (buildingId) => {
      handleRepairBuilding(buildingId);
    },
    onReconstruct: (tx, ty) => {
      handleReconstructFromRubble(tx, ty);
    },
    onToggleGate: (buildingId) => {
      handleToggleGatehouse(buildingId);
    },
    onAutoGate: (buildingId) => {
      handleSetGatehouseAutoMode(buildingId);
    },
    onGarrison: (buildingId) => {
      handleGarrisonBuilding(buildingId);
    },
    onRecruit: (type) => {
      handleRecruitUnit(type);
    },
    onDemolish: (buildingId) => {
      handleDemolishBuildingById(buildingId);
    },
    onClose: () => {
      selectedBuildingId = null;
    },
  });

  // Input state
  const pressedKeys = new Set<string>();
  let isCameraDragging = false;
  let cameraDragButton = -1;
  let camDragStartX = 0;
  let camDragStartY = 0;
  let camDragLastX = 0;
  let camDragLastY = 0;
  let camDragTotalDist = 0;

  let isRotateDragging = false;
  let rotateDragButton = -1;
  let rotateDragLastX = 0;
  let dragRotateAccum = 0;

  let isLeftPointerDown = false;
  let leftStartVx = 0;
  let leftStartVy = 0;
  let leftShiftHeld = false;

  // Canvas pointer controls:
  // - Alt + Left-Drag OR Ctrl/Shift + Right-Drag: rotate isometric map view 90° per 65px horizontal drag
  // - Left click/drag with stone_wall: continuous drag-build wall line
  // - Left click with other build tool: place building / demolish
  // - Left click/drag with no build tool: select player unit(s) via click or emerald box, or inspect building
  // - Middle click (short, < 6px) with rotatable building: rotate Gatehouse / Stone Stairs
  // - Right click (short, < 6px): cancel build tool OR issue RTS Move/Wall-Garrison/Attack order
  // - Right/Middle drag (> 6px): pan camera smoothly
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
  });

  canvas.addEventListener('mousedown', (e) => {
    const rect = canvas.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;
    mouseX = vx;
    mouseY = vy;
    pointerInsideCanvas = true;
    lastMousePos = { x: vx, y: vy };
    updateHoveredFromMouse();

    // Mouse Map Rotation drag: Alt + Left-Drag OR Ctrl/Shift + Right-Drag
    if ((e.button === 0 && e.altKey) || (e.button === 2 && (e.ctrlKey || e.shiftKey))) {
      e.preventDefault();
      isRotateDragging = true;
      rotateDragButton = e.button;
      rotateDragLastX = e.clientX;
      dragRotateAccum = 0;
      canvas.style.cursor = 'ew-resize';
      return;
    }

    if (e.button === 1 || e.button === 2) {
      e.preventDefault();
      isCameraDragging = true;
      cameraDragButton = e.button;
      camDragStartX = e.clientX;
      camDragStartY = e.clientY;
      camDragLastX = e.clientX;
      camDragLastY = e.clientY;
      camDragTotalDist = 0;
      canvas.style.cursor = 'grabbing';
      return;
    }

    if (e.button === 0) {
      if (repairToolActive) {
        if (hoveredTile) {
          const state = engine.getState();
          const b = getBuildingAt(state, hoveredTile.x, hoveredTile.y);
          if (b) {
            if (b.hp < b.maxHp) {
              handleRepairBuilding(b.id);
            } else {
              hud.showToast(`${BUILDING_DEFS[b.type].name} is already at full health`, 'info');
            }
          } else {
            const rubble = getRubbleAt(state, hoveredTile.x, hoveredTile.y);
            if (rubble && rubble.collapsedBuilding) {
              handleReconstructFromRubble(hoveredTile.x, hoveredTile.y);
            } else {
              hud.showToast('Click a damaged building or breached rubble to repair', 'info');
            }
          }
        }
        return;
      }

      if (selectedBuildTool === 'stone_wall') {
        if (hoveredTile) {
          wallDragStart = { ...hoveredTile };
          wallDragCoords = [{ ...hoveredTile }];
        }
        return;
      }

      if (selectedBuildTool !== null) {
        if (hoveredTile) {
          placeSelectedAt(hoveredTile.x, hoveredTile.y);
        }
        return;
      }

      // RTS unit selection / building click start
      isLeftPointerDown = true;
      leftStartVx = vx;
      leftStartVy = vy;
      leftShiftHeld = e.shiftKey;
      selectionBox = null;
    }
  });

  window.addEventListener('mousemove', (e) => {
    const rect = canvas.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;
    const target = e.target as HTMLElement | null;
    const overHudControl = target !== null && target !== canvas && hudRoot.contains(target);
    const inCanvasRect = vx >= 0 && vy >= 0 && vx <= rect.width && vy <= rect.height;

    mouseX = vx;
    mouseY = vy;
    pointerInsideCanvas = inCanvasRect && !overHudControl;

    if (isRotateDragging) {
      dragRotateAccum += e.clientX - rotateDragLastX;
      rotateDragLastX = e.clientX;
      while (dragRotateAccum >= 65) {
        rotateViewCW();
        dragRotateAccum -= 65;
      }
      while (dragRotateAccum <= -65) {
        rotateViewCCW();
        dragRotateAccum += 65;
      }
    }

    if (isCameraDragging) {
      const dx = e.clientX - camDragLastX;
      const dy = e.clientY - camDragLastY;
      camDragLastX = e.clientX;
      camDragLastY = e.clientY;
      camDragTotalDist = Math.max(
        camDragTotalDist,
        Math.hypot(e.clientX - camDragStartX, e.clientY - camDragStartY),
      );
      camera.pan(-dx, -dy);
      camera.clampToMap(engine.getState().map);
    }

    if (inCanvasRect) {
      lastMousePos = { x: vx, y: vy };
      updateHoveredFromMouse();
    } else {
      lastMousePos = null;
      hoveredTile = null;
    }

    // Live wall line drag preview
    if (wallDragStart && selectedBuildTool === 'stone_wall' && hoveredTile) {
      wallDragCoords = computeWallLineCoords(
        wallDragStart.x,
        wallDragStart.y,
        hoveredTile.x,
        hoveredTile.y,
      );
    }

    // Live RTS emerald selection box
    if (isLeftPointerDown && selectedBuildTool === null && !repairToolActive) {
      const clampedVx = Math.max(0, Math.min(rect.width, vx));
      const clampedVy = Math.max(0, Math.min(rect.height, vy));
      if (Math.hypot(clampedVx - leftStartVx, clampedVy - leftStartVy) > 6) {
        selectionBox = {
          x0: leftStartVx,
          y0: leftStartVy,
          x1: clampedVx,
          y1: clampedVy,
        };
      }
    }
  });

  document.addEventListener('mouseleave', () => {
    pointerInsideCanvas = false;
  });
  window.addEventListener('mouseout', (e) => {
    if (e.relatedTarget === null) {
      pointerInsideCanvas = false;
    }
  });

  const handleMouseUp = (e: MouseEvent): void => {
    const rect = canvas.getBoundingClientRect();
    const vx = e.clientX - rect.left;
    const vy = e.clientY - rect.top;

    // 0. Complete Alt+Left-Drag / Ctrl+Right-Drag / Shift+Right-Drag map rotation
    if (isRotateDragging && (e.button === rotateDragButton || rotateDragButton === -1)) {
      isRotateDragging = false;
      rotateDragButton = -1;
      dragRotateAccum = 0;
      canvas.style.cursor = selectedBuildTool ? 'crosshair' : 'default';
      return;
    }

    // 1. Complete wall line drag construction
    if (e.button === 0 && wallDragStart && selectedBuildTool === 'stone_wall') {
      const endTile =
        wallDragCoords.length > 0 ? wallDragCoords[wallDragCoords.length - 1] : wallDragStart;
      const { placed, skipped } = engine.placeWallLine(
        wallDragStart.x,
        wallDragStart.y,
        endTile.x,
        endTile.y,
      );
      wallDragStart = null;
      wallDragCoords = [];

      if (placed.length > 0) {
        const stoneCost = placed.length * (BUILDING_DEFS.stone_wall.cost.stone ?? 2);
        const skippedNote = skipped > 0 ? ` (${skipped} blocked)` : '';
        hud.showToast(
          `Constructed ${placed.length} Stone Wall${placed.length === 1 ? '' : 's'} (-${stoneCost} Stone)${skippedNote}`,
          'success',
        );
        syncHudNow();
      } else {
        hud.showToast('Cannot construct Stone Wall here (blocked or out of stone)', 'error');
        const wallStoneCost = BUILDING_DEFS.stone_wall.cost.stone ?? 2;
        audio.playVoice(engine.getState().resources.stone < wallStoneCost ? 'need_resources' : 'cant_place');
      }
      return;
    }

    // 2. Complete RTS left-click or drag-box selection
    if (e.button === 0 && isLeftPointerDown) {
      isLeftPointerDown = false;
      const state = engine.getState();

      if (selectionBox) {
        const minX = Math.min(selectionBox.x0, selectionBox.x1);
        const maxX = Math.max(selectionBox.x0, selectionBox.x1);
        const minY = Math.min(selectionBox.y0, selectionBox.y1);
        const maxY = Math.max(selectionBox.y0, selectionBox.y1);

        const boxedIds: number[] = [];
        for (let i = 0; i < state.units.length; i++) {
          const u = state.units[i];
          if (u.faction !== 'player' || u.state === 'dead' || u.hp <= 0) continue;
          const pt = getUnitViewportCenter(state, camera, u, renderer);
          if (pt.x >= minX && pt.x <= maxX && pt.y >= minY && pt.y <= maxY) {
            boxedIds.push(u.id);
          }
        }

        if (leftShiftHeld) {
          const existing = state.units
            .filter((u) => u.selected && u.faction === 'player')
            .map((u) => u.id);
          engine.selectUnits([...new Set([...existing, ...boxedIds])]);
        } else {
          engine.selectUnits(boxedIds);
        }

        if (boxedIds.length > 0) {
          selectedBuildingId = null;
          contextPopover.close();
          const nowSelected = engine
            .getState()
            .units.filter((u) => u.selected && u.faction === 'player' && u.state !== 'dead' && u.hp > 0);
          playUnitSelectVoice(nowSelected);
        }
        selectionBox = null;
      } else {
        // Short left-click: prioritize player military unit, else building/rubble context popover
        const clickedUnit = pickUnitAtViewport(state, camera, vx, vy, 'player', 24, renderer);
        if (clickedUnit) {
          if (leftShiftHeld) {
            const existing = state.units
              .filter((u) => u.selected && u.faction === 'player')
              .map((u) => u.id);
            const next = existing.includes(clickedUnit.id)
              ? existing.filter((id) => id !== clickedUnit.id)
              : [...existing, clickedUnit.id];
            engine.selectUnits(next);
          } else {
            engine.selectUnits([clickedUnit.id]);
          }
          selectedBuildingId = null;
          contextPopover.close();
          playUnitSelectVoice([clickedUnit]);
        } else {
          engine.selectUnits([]);
          const clickedBuilding = hoveredTile
            ? getBuildingAt(state, hoveredTile.x, hoveredTile.y)
            : null;
          if (clickedBuilding) {
            selectedBuildingId = clickedBuilding.id;
            contextPopover.openBuilding(clickedBuilding.id);
          } else {
            selectedBuildingId = null;
            const clickedRubble = hoveredTile
              ? getRubbleAt(state, hoveredTile.x, hoveredTile.y)
              : null;
            if (clickedRubble && clickedRubble.collapsedBuilding) {
              contextPopover.openRubble(clickedRubble.x, clickedRubble.y);
            } else {
              contextPopover.close();
            }
          }
        }
      }
      return;
    }

    // 3. Complete right/middle camera drag, short middle-click building rotate, OR short right-click RTS order / cancel
    if (isCameraDragging) {
      const wasShortMiddleClick = cameraDragButton === 1 && camDragTotalDist < 6;
      const wasShortRightClick = cameraDragButton === 2 && camDragTotalDist < 6;
      isCameraDragging = false;
      cameraDragButton = -1;

      if (wasShortMiddleClick) {
        if (
          selectedBuildTool &&
          selectedBuildTool !== 'demolish' &&
          isRotatableBuilding(selectedBuildTool)
        ) {
          rotatePlacement();
        }
      } else if (wasShortRightClick) {
        if (repairToolActive) {
          setRepairToolActive(false);
        } else if (selectedBuildTool !== null) {
          selectBuildTool(null);
        } else {
          const state = engine.getState();
          const selectedUnits = state.units.filter(
            (u) => u.selected && u.faction === 'player' && u.state !== 'dead' && u.hp > 0,
          );

          if (selectedUnits.length > 0) {
            // Check enemy target under cursor first, else move / garrison wall order
            const enemy = pickUnitAtViewport(state, camera, vx, vy, 'enemy', 26, renderer);
            if (enemy) {
              const count = engine.commandSelectedAttack(enemy.id);
              if (count > 0) {
                orderMarker = { x: enemy.x, y: enemy.y, kind: 'attack', age: 0 };
                playUnitOrderVoice(selectedUnits, 'attack');
              }
            } else if (hoveredTile) {
              const targetBuilding = getBuildingAt(state, hoveredTile.x, hoveredTile.y);
              const preferElevated =
                targetBuilding !== null &&
                (targetBuilding.type === 'stone_wall' ||
                  targetBuilding.type === 'gatehouse' ||
                  targetBuilding.type === 'square_tower' ||
                  targetBuilding.type === 'great_tower');
              const count = engine.commandSelectedMove(hoveredTile, preferElevated);
              if (count > 0) {
                orderMarker = { x: hoveredTile.x, y: hoveredTile.y, kind: 'move', age: 0 };
                playUnitOrderVoice(selectedUnits, 'move');
              } else {
                hud.showToast('No path to destination (build Stone Stairs to climb walls)', 'error');
              }
            }
          } else if (selectedBuildingId !== null || contextPopover.isOpen()) {
            selectedBuildingId = null;
            contextPopover.close();
          }
        }
      }

      canvas.style.cursor = selectedBuildTool || repairToolActive ? 'crosshair' : 'default';
    }
  };

  window.addEventListener('mouseup', handleMouseUp);
  window.addEventListener('blur', () => {
    isCameraDragging = false;
    cameraDragButton = -1;
    isRotateDragging = false;
    rotateDragButton = -1;
    dragRotateAccum = 0;
    pointerInsideCanvas = false;
    isLeftPointerDown = false;
    wallDragStart = null;
    wallDragCoords = [];
    selectionBox = null;
    canvas.style.cursor = selectedBuildTool ? 'crosshair' : 'default';
    pressedKeys.clear();
  });

  canvas.addEventListener(
    'wheel',
    (e) => {
      e.preventDefault();
      // Shift + Mouse Wheel rotates Gatehouse / Stone Stairs placement instead of zooming
      if (
        e.shiftKey &&
        selectedBuildTool &&
        selectedBuildTool !== 'demolish' &&
        isRotatableBuilding(selectedBuildTool)
      ) {
        if (e.deltaY !== 0 || e.deltaX !== 0) {
          rotatePlacement();
        }
        return;
      }

      const rect = canvas.getBoundingClientRect();
      const vx = e.clientX - rect.left;
      const vy = e.clientY - rect.top;
      const clampedDelta = Math.max(-180, Math.min(180, e.deltaY));
      const zoomFactor = Math.exp(-clampedDelta * 0.0014);
      camera.zoomAt(vx, vy, zoomFactor);
      camera.clampToMap(engine.getState().map);
      mouseX = vx;
      mouseY = vy;
      lastMousePos = { x: vx, y: vy };
      updateHoveredFromMouse();
    },
    { passive: false },
  );

  // Keyboard controls: WASD/Arrows pan + Q/E rotate map + Space / 1 / 2 / H / Home / Esc / R / X / M
  window.addEventListener('keydown', (e) => {
    const target = e.target as HTMLElement | null;
    const isInteractiveFocus =
      target !== null &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable);
    if (isInteractiveFocus) return;

    const code = e.code;
    if (
      code === 'KeyW' ||
      code === 'KeyA' ||
      code === 'KeyS' ||
      code === 'KeyD' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      pressedKeys.add(code);
      return;
    }

    if (code === 'Space') {
      e.preventDefault();
      engine.togglePause();
      syncHudNow();
    } else if (code === 'Digit1') {
      engine.setSpeed(1);
      syncHudNow();
    } else if (code === 'Digit2') {
      engine.setSpeed(2);
      syncHudNow();
    } else if (code === 'KeyH' || code === 'Home') {
      e.preventDefault();
      centerOnKeep();
      updateHoveredFromMouse();
    } else if (code === 'KeyQ') {
      rotateViewCCW();
    } else if (code === 'KeyE') {
      rotateViewCW();
    } else if (code === 'Escape') {
      if (contextPopover.isOpen()) {
        contextPopover.close();
        selectedBuildingId = null;
      } else if (repairToolActive) {
        setRepairToolActive(false);
      } else if (selectedBuildTool !== null) {
        selectBuildTool(null);
      } else if (selectedBuildingId !== null) {
        selectedBuildingId = null;
      } else {
        engine.selectUnits([]);
      }
    } else if (code === 'KeyT') {
      setRepairToolActive(!repairToolActive);
    } else if (code === 'KeyR') {
      if (selectedBuildTool === 'gatehouse' || selectedBuildTool === 'stone_stairs') {
        rotatePlacement();
      }
    } else if (code === 'KeyX') {
      selectBuildTool(selectedBuildTool === 'demolish' ? null : 'demolish');
    } else if (code === 'KeyM') {
      handleToggleMute();
    }
  });

  window.addEventListener('keyup', (e) => {
    pressedKeys.delete(e.code);
  });

  syncHudNow();
  hud.syncMuteButton(audio.isMuted());
  hud.syncMusicButton(audio.isMusicMuted());
  hud.syncVoiceButton(audio.isVoiceMuted());
  hud.updateInspector(engine.getState(), hoveredTile, selectedBuildingId, selectedBuildTool);
  minimap.render(engine.getState());

  campaignModal = new CampaignModal(hudRoot, {
    onStartChapter: (chapterId) => {
      handleStartCampaignChapter(chapterId);
    },
    onStartSkirmish: () => {
      handleStartSkirmish();
    },
    onStartSiegeDefense: () => {
      handleStartSiegeDefense();
    },
    onPlayBriefing: (chapterId) => {
      audio.unlock(true);
      audio.playVoice(`brief_ch${chapterId}` as VoiceClipKey, 'high');
    },
  });
  campaignModal.open(1);

  // Expose live inspection & automation handle (Phases 1–7 hooks).
  window.__IRONKEEP__ = {
    engine,
    camera,
    getHoveredTile: () => (hoveredTile ? { ...hoveredTile } : null),
    getFrameCount: () => frameCount,
    getMapStats: () => getMapStats(engine.getState().map),
    selectBuildTool,
    getSelectedBuildTool: () => selectedBuildTool,
    rotatePlacement,
    getPlacementOrientation: () => placementOrientation,
    setPlacementOrientation,
    rotateViewCW,
    rotateViewCCW,
    setViewRotation,
    getViewRotation: () => camera.rotation,
    setEdgeScrollEnabled,
    isEdgeScrollEnabled: () => edgeScrollEnabled,
    zoomIn,
    zoomOut,
    placeSelectedAt,
    setRationLevel,
    setTaxLevel,
    panViaMinimap: (tx: number, ty: number) => minimap.panToTile(tx, ty),
    setActiveBuildTab,
    getActiveBuildTab: () => hud.getActiveBuildTab(),
    placeWallLine: (x0: number, y0: number, x1: number, y1: number) => {
      const res = engine.placeWallLine(x0, y0, x1, y1);
      syncHudNow();
      return res;
    },
    toggleGatehouse: handleToggleGatehouse,
    recruitUnit: handleRecruitUnit,
    selectUnits: (unitIds: number[]) => {
      engine.selectUnits(unitIds);
      if (unitIds.length > 0) {
        selectedBuildingId = null;
      }
    },
    commandSelectedMove: (goal: TileCoord) => {
      const count = engine.commandSelectedMove(goal);
      if (count > 0) {
        orderMarker = { x: goal.x, y: goal.y, kind: 'move', age: 0 };
      }
      return count;
    },
    commandSelectedAttack: (targetUnitId: number) => {
      const target = engine.getState().units.find((u) => u.id === targetUnitId);
      const count = engine.commandSelectedAttack(targetUnitId);
      if (count > 0 && target) {
        orderMarker = { x: target.x, y: target.y, kind: 'attack', age: 0 };
      }
      return count;
    },
    spawnEnemyUnit: (type: UnitType, x: number, y: number) => {
      const unit = engine.spawnEnemyUnit(type, x, y);
      syncHudNow();
      return unit;
    },
    getUnits: () => engine.getState().units,
    triggerNextWaveNow: handleSendWaveNow,
    resetGame: handleRestartGame,
    toggleMute: handleToggleMute,
    isMuted: () => audio.isMuted(),
    toggleMusic: handleToggleMusic,
    isMusicMuted: () => audio.isMusicMuted(),
    toggleVoice: handleToggleVoice,
    isVoiceMuted: () => audio.isVoiceMuted(),
    playVoice: (key: VoiceClipKey, priority?: VoicePriority) => audio.playVoice(key, priority),
    getMusicMood: () => audio.getMusicMood(),
    getSiegeState: () => engine.getState().siege,
    getGameStatus: () => engine.getState().gameStatus,
    repairBuilding: handleRepairBuilding,
    reconstructFromRubble: handleReconstructFromRubble,
    repairAndRebuildAll: handleRepairAll,
    setGatehouseAutoMode: handleSetGatehouseAutoMode,
    openContextAtTile,
    getContextPopoverState: () => ({
      open: contextPopover.isOpen(),
      target: contextPopover.getTarget(),
    }),
    startCampaignChapter: handleStartCampaignChapter,
    startSkirmish: handleStartSkirmish,
    startSiegeDefense: handleStartSiegeDefense,
    openCampaignModal: (chapterId?: number) => campaignModal.open(chapterId),
    closeCampaignModal: () => campaignModal.close(),
    isCampaignModalOpen: () => campaignModal.isOpen(),
  };

  // Main requestAnimationFrame loop.
  const PAN_SPEED_PX = 540;
  const EDGE_SCROLL_SPEED_PX = 520;
  let lastTimestamp = performance.now();
  let fpsAccumTime = 0;
  let fpsAccumFrames = 0;
  let lastHudSyncTime = 0;
  let uiAnimTime = 0;

  const loop = (now: number): void => {
    const rawDt = (now - lastTimestamp) / 1000;
    lastTimestamp = now;
    const dt = Number.isFinite(rawDt) && rawDt > 0 ? Math.min(rawDt, 0.1) : 0;
    uiAnimTime += dt;

    if (orderMarker) {
      orderMarker.age += dt;
      if (orderMarker.age >= 0.7) {
        orderMarker = null;
      }
    }

    // Smooth frame-rate independent keyboard camera panning.
    let panX = 0;
    let panY = 0;
    if (pressedKeys.has('KeyA') || pressedKeys.has('ArrowLeft')) panX -= 1;
    if (pressedKeys.has('KeyD') || pressedKeys.has('ArrowRight')) panX += 1;
    if (pressedKeys.has('KeyW') || pressedKeys.has('ArrowUp')) panY -= 1;
    if (pressedKeys.has('KeyS') || pressedKeys.has('ArrowDown')) panY += 1;

    const isDragging =
      isCameraDragging || isRotateDragging || isLeftPointerDown || wallDragStart !== null;

    if (panX !== 0 || panY !== 0) {
      const norm = Math.hypot(panX, panY);
      camera.pan((panX / norm) * PAN_SPEED_PX * dt, (panY / norm) * PAN_SPEED_PX * dt);
      camera.clampToMap(engine.getState().map);
      updateHoveredFromMouse();
    } else if (
      edgeScrollEnabled &&
      pointerInsideCanvas &&
      !isDragging &&
      engine.getState().gameStatus === 'playing'
    ) {
      const edge = computeEdgeScrollDelta(
        mouseX,
        mouseY,
        camera.viewportWidth,
        camera.viewportHeight,
        28,
      );
      if (edge.dx !== 0 || edge.dy !== 0) {
        camera.pan(edge.dx * EDGE_SCROLL_SPEED_PX * dt, edge.dy * EDGE_SCROLL_SPEED_PX * dt);
        camera.clampToMap(engine.getState().map);
        updateHoveredFromMouse();
      }
    }

    // Advance headless fixed-timestep simulation and play procedural medieval SFX + dynamic score.
    const { alpha } = engine.step(dt);
    audio.playBatch(engine.drainAudioEvents());
    const state = engine.getState();
    if (
      state.gameStatus === 'victory' &&
      state.campaign.active &&
      state.campaign.chapterId !== null &&
      recordedCampaignVictoryChapter !== state.campaign.chapterId
    ) {
      recordedCampaignVictoryChapter = state.campaign.chapterId;
      campaignModal.markChapterWon(state.campaign.chapterId);
    }
    const desiredMood: MusicMood =
      state.gameStatus !== 'playing'
        ? 'ended'
        : state.siege.phase === 'active'
          ? 'siege'
          : 'peace';
    audio.setMusicMood(desiredMood);

    // Clear selected building if demolished externally
    if (
      selectedBuildingId !== null &&
      !state.buildings.some((b) => b.id === selectedBuildingId)
    ) {
      selectedBuildingId = null;
    }

    // Evaluate live placement check if hovering with a building tool active.
    const placementCheck =
      hoveredTile && selectedBuildTool && selectedBuildTool !== 'demolish'
        ? engine.canPlaceBuilding(selectedBuildTool, hoveredTile.x, hoveredTile.y)
        : null;

    // Render 2.5D Stronghold valley, fortifications, 8-dir units, parabolic arrows, effects & RTS overlays.
    renderer.render(
      state,
      dt,
      hoveredTile,
      {
        selectedBuildTool,
        placementCheck,
        placementOrientation,
        selectedBuildingId,
        wallDragCoords,
        selectionBox,
        orderMarker,
      },
      alpha,
    );
    minimap.render(state);
    contextPopover.sync(state, camera);
    hud.renderScribePortrait(state.popularity.scribeMood, uiAnimTime);
    frameCount++;

    // Smooth FPS calculation + lightweight throttled DOM HUD updates.
    fpsAccumTime += dt;
    fpsAccumFrames++;
    if (fpsAccumTime >= 0.4) {
      displayedFps = Math.round(fpsAccumFrames / fpsAccumTime);
      fpsAccumTime = 0;
      fpsAccumFrames = 0;
    }

    if (now - lastHudSyncTime >= 90) {
      lastHudSyncTime = now;
      syncHudNow();
    }

    hud.updateInspector(state, hoveredTile, selectedBuildingId, selectedBuildTool);
    requestAnimationFrame(loop);
  };

  requestAnimationFrame(loop);
}

boot();
