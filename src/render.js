/**
 * Единая точка доступа к слою 2.5D-рендера, предзапечённых спрайтов и боевой арены.
 */
export {
  UNIT_SPRITE_W,
  UNIT_SPRITE_H,
  UNIT_FOOT_Y,
  SPRITE_ANIM_FPS,
  BODY_UNARMED_PATHS,
  ARMOR_PATHS,
  HEAD_PATHS,
  HELMET_PATHS,
  WEAPON_PATHS,
  OFFHAND_PATHS,
  MOUNT_PATHS,
  ARMOR_META,
  HELMET_META,
  WEAPON_META,
  OFFHAND_META,
  MOUNT_META,
  HERO_SOCKET_META,
  quantizeAnimTime,
  getLayeredPoseTransforms,
  getMountPoseTransforms,
  getWeaponPoseTransforms,
  computeSocketWorldPoints,
  getUnitTipWorldOffset,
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
