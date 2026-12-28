/**
 * Единая точка доступа к слою 2D-рендера, статичных спрайтов и адаптера UnitVisualAdapter.
 */
export {
  UNIT_SPRITE_W,
  UNIT_SPRITE_H,
  UNIT_FOOT_Y,
  SPRITE_PATHS,
  UNIT_SPRITE_ID_MAP,
  SPRITE_TARGET_HEIGHT_SCALE,
  preloadExternalSprites,
  resolveUnitSpriteKey,
  prebakeSprites,
  getUnitSpriteBundle,
  drawUnitShadow,
  drawUnitSprite,
  drawHeroPortraitSprite,
} from './sprites.js';

export {
  UnitVisualAdapter,
  Canvas2DUnitVisualAdapter,
  createUnitVisualAdapter,
} from './unitVisualAdapter.js';

export {
  createCombatAnimator,
  isCombatAnimating,
  enqueueBattleEvents,
  stepCombatAnimator,
} from './combat.js';

export {
  renderMapCanvas,
  renderMapMinimap,
  createTerrainCanvas,
  computeMapMetrics,
  pixelToMapTile,
} from './render/mapRenderer.js';
export {
  prebakeMapSprites,
  loadOptionalMapSprites,
  getMapSprite,
} from './mapSprites.js';
export { renderBattleCanvas, clearArenaCache } from './render/battleRenderer.js';
export {
  SPRITE_SHEET_DEFS,
  onSpriteSheetLoad,
  preloadSpriteSheets,
  resolveUnitSpriteSheetKey,
  getSpriteSheet,
  getSpriteSheetFrame,
  drawSpriteSheetFrame,
} from './spriteSheet.js';
