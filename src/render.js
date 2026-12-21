/**
 * Единая точка доступа к слою 2.5D-рендера, предзапечённых спрайтов и боевой арены.
 */
export {
  UNIT_SPRITE_W,
  UNIT_SPRITE_H,
  UNIT_FOOT_Y,
  prebakeSprites,
  getUnitSpriteBundle,
  drawUnitShadow,
  drawUnitSprite,
  drawHeroPortraitSprite,
} from './sprites.js';

export {
  createCombatAnimator,
  isCombatAnimating,
  enqueueBattleEvents,
  stepCombatAnimator,
} from './combat.js';

export { renderMapCanvas, computeMapMetrics, pixelToMapTile } from './render/mapRenderer.js';
export { renderBattleCanvas, clearArenaCache } from './render/battleRenderer.js';
