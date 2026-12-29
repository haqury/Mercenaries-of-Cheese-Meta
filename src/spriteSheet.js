/**
 * Модуль 2D-анимации по спрайт-листам на HTML5 Canvas.
 * - Загрузка .jpg/.png листов и чистка пурпурного фона #FF00FF с учётом артефактов JPEG
 *   (мягкая альфа на границе и цветовой деспилл без повреждения красного плюмажа и золотого свечения).
 * - Поддержка двух форматов сетки:
 *   1) Новый компактный 4×3 (12 квадратных ячеек, все заполнены):
 *      - Ряд 0: idle (0), hit (1), walk A (2), walk B (3)
 *      - Ряд 1 (4..7): attack (4 кадра, удар на кадре 6 / r2c3)
 *      - Ряд 2 (8..11): cast (4 кадра, выпуск эффекта на кадре 10 / r3c3)
 *   2) Прежний 5×4 (17 рабочих ячеек; 17..19 пустые):
 *      - Ряд 0 (0..4): walk, Ряд 1 (5..9): attack, Ряд 2 (10..14): cast,
 *        Ряд 3: idle (15), hit (16)
 * - Автовыравнивание стоп и горизонтального центра опоры корпуса по bounding box
 *   непрозрачных пикселей каждого кадра.
 */

export const SPRITE_SHEET_DEFS = {
  // ── Герои в новом формате 4×3 (12 кадров) ──────────────────────────────
  swordman: {
    url: 'assets/animation/swordman-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.08,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  archer: {
    url: 'assets/animation/archer-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.06,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  mage: {
    url: 'assets/animation/mage-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.06,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  buffer: {
    url: 'assets/animation/buffer-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.1,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  axe: {
    url: 'assets/animation/axe-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.12,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  rogue: {
    url: 'assets/animation/rogue-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.06,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  mount_horse: {
    url: 'assets/animation/mount-horse-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.32,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  mount_wolf: {
    url: 'assets/animation/mount-wolf-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.24,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  mount_bear: {
    url: 'assets/animation/mount-bear-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.32,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  // ── Существа и юниты (assets/animation/unit/) ──────────────────────────
  militia: {
    url: 'assets/animation/unit/militia-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.02,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  royal_griffin: {
    url: 'assets/animation/unit/royal_griffin-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.18,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  swordsman: {
    url: 'assets/animation/unit/swordsman-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.08,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  chaplain: {
    url: 'assets/animation/unit/chaplain-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.06,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  paladin: {
    url: 'assets/animation/unit/paladin-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.28,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  archangel: {
    url: 'assets/animation/unit/archangel-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.24,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  seraph: {
    url: 'assets/animation/unit/seraph-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.28,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  goblin: {
    url: 'assets/animation/unit/goblin-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 0.88,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  orc: {
    url: 'assets/animation/unit/orc-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.16,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  captain: {
    url: 'assets/animation/unit/captain-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.14,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  elder_dragon: {
    url: 'assets/animation/unit/elder_dragon-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.36,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_skeleton: {
    url: 'assets/animation/unit/ud_skeleton-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.0,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_zombie: {
    url: 'assets/animation/unit/ud_zombie-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.02,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_wraith: {
    url: 'assets/animation/unit/ud_wraith-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.08,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_vampire: {
    url: 'assets/animation/unit/ud_vampire-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.1,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_lich: {
    url: 'assets/animation/unit/ud_lich-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.12,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_dread_knight: {
    url: 'assets/animation/unit/ud_dread_knight-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.24,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_bone_dragon: {
    url: 'assets/animation/unit/ud_bone_dragon-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.32,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  ud_reaper: {
    url: 'assets/animation/unit/ud_reaper-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.22,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_pixie: {
    url: 'assets/animation/unit/el_pixie-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 0.94,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_air: {
    url: 'assets/animation/unit/el_air-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.1,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_water: {
    url: 'assets/animation/unit/el_water-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.1,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_earth: {
    url: 'assets/animation/unit/el_earth-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.18,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_fire: {
    url: 'assets/animation/unit/el_fire-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.14,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_energy: {
    url: 'assets/animation/unit/el_energy-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.14,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_storm: {
    url: 'assets/animation/unit/el_storm-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.18,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  el_phoenix: {
    url: 'assets/animation/unit/el_phoenix-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.3,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  void_behemoth: {
    url: 'assets/animation/unit/void_behemoth-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.34,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
  archer_servant: {
    url: 'assets/animation/unit/archer_servant-animation.jpg',
    cols: 4,
    rows: 3,
    usedCount: 12,
    nativeFacing: 1,
    targetHeightScale: 1.0,
    clips: {
      idle: { frames: [0], fps: 1, loop: true },
      hit: { frames: [1], fps: 1, loop: false },
      walk: { frames: [2, 3], fps: 6, loop: true },
      attack: { frames: [4, 5, 6, 7], fps: 8, loop: false, hitFrameOffset: 2 },
      cast: { frames: [8, 9, 10, 11], fps: 8, loop: false, releaseFrameOffset: 2 },
    },
  },
};

const HERO_ROLES = new Set(['warrior', 'healer', 'archer', 'buffer']);

/** @type {Map<string, object>} */
const sheetCache = new Map();
/** @type {Set<Function>} */
const loadListeners = new Set();

export function onSpriteSheetLoad(listener) {
  if (typeof listener !== 'function') return () => {};
  loadListeners.add(listener);
  return () => {
    loadListeners.delete(listener);
  };
}

function notifySheetListeners(sheetKey, status) {
  for (const fn of [...loadListeners]) {
    try {
      fn(sheetKey, status);
    } catch {
      // ignore listener errors
    }
  }
}

function createCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  const ctx = c.getContext('2d', { willReadFrequently: true });
  return { c, ctx };
}

/**
 * Очистка пурпурного фона #FF00FF для .jpg спрайт-листов:
 * - Не трогает красный плюмаж/ткань (высокий R, низкий B) и золотое свечение (высокие R и G, низкий B).
 * - Убирает розовый ореол сжатия JPEG с мягким сглаживанием альфа-канала и деспиллом на границе.
 */
export function cleanMagentaBackground(imageData, w, h) {
  const d = imageData.data;
  const total = w * h;

  // Проход 1: жёсткое удаление пурпурного фона + мягкая переходная зона + начальный деспилл
  for (let i = 0; i < total; i++) {
    const p = i * 4;
    const r = d[p];
    const g = d[p + 1];
    const b = d[p + 2];
    const a = d[p + 3];
    if (a === 0) continue;

    const rbMin = r < b ? r : b;
    const magExcess = rbMin - g; // высокий только у пурпурного/фиолетового, низкий у красного и золота
    const distMag = Math.hypot(255 - r, g, 255 - b);

    // Полностью фоновый пиксель (чистый #FF00FF и типичные JPEG-артефакты рядом с ним)
    if (
      (magExcess > 68 && rbMin > 108 && g < 135) ||
      distMag < 118 ||
      (g < 92 && r > 120 && b > 108 && b >= r * 0.62 && magExcess > 38)
    ) {
      d[p + 3] = 0;
      continue;
    }

    // Полупрозрачная переходная кайма вокруг контура брони/плюмажа/свечения
    if (magExcess > 18 && b > 68 && r > 76 && g < 168 && b >= r * 0.48) {
      const t = Math.max(0, Math.min(1, (magExcess - 18) / 50));
      const newA = Math.round(a * (1 - t * t));
      d[p + 3] = newA;

      if (newA > 0) {
        // Цветовой деспилл: гасим пурпурный оттенок (избыток B и R относительно G)
        const despill = Math.min(1, t * 1.15);
        const neutral = Math.max(g, Math.round(rbMin * 0.42 + g * 0.58));
        d[p] = Math.round(r - (r - neutral) * despill * 0.85);
        d[p + 2] = Math.round(b - (b - neutral) * despill * 0.95);
      }
    }
  }

  // Проход 2: добиваем тонкий розовый ореол на пикселях, непосредственно граничащих с фоном
  const alphaCopy = new Uint8Array(total);
  for (let i = 0; i < total; i++) alphaCopy[i] = d[i * 4 + 3];

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const idx = rowOff + x;
      const p = idx * 4;
      const a = alphaCopy[idx];
      if (a === 0) continue;

      const nearBg =
        (x > 0 && alphaCopy[idx - 1] === 0) ||
        (x + 1 < w && alphaCopy[idx + 1] === 0) ||
        (y > 0 && alphaCopy[idx - w] === 0) ||
        (y + 1 < h && alphaCopy[idx + w] === 0);
      if (!nearBg) continue;

      const r = d[p];
      const g = d[p + 1];
      const b = d[p + 2];
      const rbMin = r < b ? r : b;
      const magExcess = rbMin - g;

      // Если край всё ещё розоватый — нейтрализуем синий и избыточный красный канал, слегка смягчаем альфу
      if (magExcess > 6 && b > 58 && b >= r * 0.42) {
        const strength = Math.max(0, Math.min(1, (magExcess - 6) / 36));
        const targetB = Math.min(b, Math.round(g + Math.max(0, 14 - strength * 12)));
        const targetR = r > b + 45 ? r : Math.min(r, Math.round(g + (r - g) * (1 - strength * 0.72)));
        d[p] = Math.max(0, targetR);
        d[p + 2] = Math.max(0, targetB);
        if (magExcess > 24) {
          d[p + 3] = Math.round(a * Math.max(0.2, 1 - strength * 0.78));
        }
      }
    }
  }
}

/**
 * Вычисляет bounding box непрозрачных пикселей кадра и точку опоры стоп.
 * Горизонтальный центр берётся по полосе ног/опоры корпуса, чтобы кадр не «прыгал»
 * влево/вправо при взмахе меча или вспышке каста.
 */
function measureFrameAnchor(imageData, w, h) {
  const d = imageData.data;
  let minX = w;
  let maxX = -1;
  let minY = h;
  let maxY = -1;

  for (let y = 0; y < h; y++) {
    const rowOff = y * w;
    for (let x = 0; x < w; x++) {
      const a = d[(rowOff + x) * 4 + 3];
      if (a > 48) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }

  if (maxX < minX || maxY < minY) {
    return { isEmpty: true, bbox: null, anchorX: w * 0.5, anchorY: h * 0.92 };
  }

  const bodyH = maxY - minY + 1;
  // Полоса стоп (нижние 16% фигуры) — устойчивый якорь по горизонтали
  const footBandStart = Math.max(minY, Math.floor(maxY - bodyH * 0.16));
  let footMinX = w;
  let footMaxX = -1;
  let footSumX = 0;
  let footWeight = 0;

  for (let y = footBandStart; y <= maxY; y++) {
    const rowOff = y * w;
    for (let x = minX; x <= maxX; x++) {
      const a = d[(rowOff + x) * 4 + 3];
      if (a > 64) {
        if (x < footMinX) footMinX = x;
        if (x > footMaxX) footMaxX = x;
        footSumX += x * a;
        footWeight += a;
      }
    }
  }

  // Также учитываем центр корпуса (40%..70% высоты), чтобы не уезжать на широком шаге
  const torsoStart = Math.floor(minY + bodyH * 0.32);
  const torsoEnd = Math.floor(minY + bodyH * 0.68);
  let torsoSumX = 0;
  let torsoWeight = 0;
  for (let y = torsoStart; y <= torsoEnd; y++) {
    const rowOff = y * w;
    for (let x = minX; x <= maxX; x++) {
      const a = d[(rowOff + x) * 4 + 3];
      if (a > 96) {
        torsoSumX += x * a;
        torsoWeight += a;
      }
    }
  }

  const footMidX = footMaxX >= footMinX
    ? (footMinX + footMaxX) * 0.5
    : (minX + maxX) * 0.5;
  const footMeanX = footWeight > 0 ? footSumX / footWeight : footMidX;
  const torsoX = torsoWeight > 0 ? torsoSumX / torsoWeight : footMeanX;
  // Сбалансированная точка опоры: привязана к центру стоп с мягким учётом корпуса
  const anchorX = footMidX * 0.7 + footMeanX * 0.15 + torsoX * 0.15;
  const anchorY = maxY + 1;

  return {
    isEmpty: false,
    bbox: { minX, maxX, minY, maxY, width: maxX - minX + 1, height: bodyH },
    anchorX,
    anchorY,
  };
}

function sliceSpriteSheet(img, def) {
  const srcW = img.naturalWidth || img.width;
  const srcH = img.naturalHeight || img.height;
  const cols = def.cols || 5;
  const rows = def.rows || 4;
  const usedCount = Math.min(cols * rows, def.usedCount ?? 17);
  const cellW = srcW / cols;
  const cellH = srcH / rows;
  const outW = Math.round(cellW);
  const outH = Math.round(cellH);

  const frames = [];
  for (let idx = 0; idx < cols * rows; idx++) {
    if (idx >= usedCount) {
      frames.push({ index: idx, isEmpty: true, canvas: null, width: outW, height: outH, anchorX: outW * 0.5, anchorY: outH * 0.92, bbox: null });
      continue;
    }

    const col = idx % cols;
    const row = Math.floor(idx / cols);
    const sx = Math.round(col * cellW);
    const sy = Math.round(row * cellH);
    const sw = Math.max(1, Math.min(srcW - sx, Math.round((col + 1) * cellW) - sx));
    const sh = Math.max(1, Math.min(srcH - sy, Math.round((row + 1) * cellH) - sy));

    const { c, ctx } = createCanvas(sw, sh);
    ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
    const data = ctx.getImageData(0, 0, sw, sh);
    cleanMagentaBackground(data, sw, sh);
    ctx.putImageData(data, 0, 0);

    const anchor = measureFrameAnchor(data, sw, sh);
    frames.push({
      index: idx,
      canvas: c,
      width: sw,
      height: sh,
      anchorX: anchor.anchorX,
      anchorY: anchor.anchorY,
      bbox: anchor.bbox,
      isEmpty: anchor.isEmpty,
    });
  }

  // Единая опорная высота по кадру idle (индекс 15) — исключает скачки масштаба между анимациями
  const idleIdx = def.clips?.idle?.frames?.[0] ?? 15;
  const idleFrame = frames[idleIdx] && !frames[idleIdx].isEmpty ? frames[idleIdx] : frames.find((f) => !f.isEmpty);
  const refHeight = idleFrame?.bbox?.height || Math.round(outH * 0.85);

  return {
    key: def.key || '',
    url: def.url,
    cols,
    rows,
    cellW: outW,
    cellH: outH,
    srcW,
    srcH,
    refHeight,
    nativeFacing: def.nativeFacing ?? 1,
    targetHeightScale: def.targetHeightScale ?? 1.08,
    clips: def.clips,
    frames,
  };
}

export function loadSpriteSheet(sheetKey) {
  const def = SPRITE_SHEET_DEFS[sheetKey];
  if (!def) return null;

  let entry = sheetCache.get(sheetKey);
  if (entry) {
    return entry.status === 'ready' ? entry.sheet : null;
  }

  if (typeof Image === 'undefined') return null;

  entry = { status: 'loading', sheet: null, error: null };
  sheetCache.set(sheetKey, entry);

  const img = new Image();
  img.crossOrigin = 'anonymous';
  img.onload = () => {
    try {
      const sheet = sliceSpriteSheet(img, { ...def, key: sheetKey });
      entry.sheet = sheet;
      entry.status = 'ready';
      notifySheetListeners(sheetKey, 'ready');
    } catch (err) {
      entry.error = err;
      entry.status = 'error';
      notifySheetListeners(sheetKey, 'error');
    }
  };
  img.onerror = (err) => {
    entry.error = err;
    entry.status = 'error';
    notifySheetListeners(sheetKey, 'error');
  };
  img.src = def.url;
  return null;
}

export function preloadSpriteSheets() {
  for (const key of Object.keys(SPRITE_SHEET_DEFS)) {
    loadSpriteSheet(key);
  }
}

export function getSpriteSheetStatus(sheetKey) {
  return sheetCache.get(sheetKey)?.status || 'idle';
}

export function isAnySpriteSheetLoading() {
  for (const entry of sheetCache.values()) {
    if (entry.status === 'loading') return true;
  }
  return false;
}

/**
 * Определяет ключ спрайт-листа по архетипу оружия / роли бойца.
 * Для будущих листов (archer, mage, rogue) достаточно добавить запись в SPRITE_SHEET_DEFS.
 */
export function resolveUnitSpriteSheetKey(unit) {
  if (!unit) return null;

  const isHero = unit.unitKind === 'hero' || HERO_ROLES.has(unit.role);
  if (!isHero) {
    if (unit.unitKind === 'support') {
      if (unit.supportTypeId && SPRITE_SHEET_DEFS[unit.supportTypeId]) {
        return unit.supportTypeId;
      }
      if (unit.enemyTypeId && SPRITE_SHEET_DEFS[unit.enemyTypeId]) {
        return unit.enemyTypeId;
      }
    }
    if (unit.enemyTypeId && SPRITE_SHEET_DEFS[unit.enemyTypeId]) {
      return unit.enemyTypeId;
    }
    if (unit.enemyTypeId === 'skeleton' && SPRITE_SHEET_DEFS.ud_skeleton) {
      return 'ud_skeleton';
    }
    // Существа и враги без готового листа продолжают использовать статичные спрайты
    return null;
  }

  const wt = unit.mainHand?.weaponType || '';
  let archetype = 'swordman';
  if (wt === 'horse') {
    archetype = 'mount_horse';
  } else if (wt === 'wolf') {
    archetype = 'mount_wolf';
  } else if (wt === 'bear') {
    archetype = 'mount_bear';
  } else if (wt === 'axe') {
    archetype = 'axe';
  } else if (wt === 'dagger') {
    archetype = 'rogue';
  } else if (wt === 'bow' || (!wt && unit.role === 'archer')) {
    archetype = 'archer';
  } else if (wt === 'staff' || wt === 'wand') {
    archetype = unit.role === 'buffer' ? 'buffer' : 'mage';
  } else if (!wt && unit.role === 'buffer') {
    archetype = 'buffer';
  } else if (!wt && unit.role === 'healer') {
    archetype = 'mage';
  } else {
    archetype = 'swordman';
  }

  if (SPRITE_SHEET_DEFS[archetype]) return archetype;
  return SPRITE_SHEET_DEFS.swordman ? 'swordman' : null;
}

export function getSpriteSheet(sheetKey) {
  if (!sheetKey) return null;
  return loadSpriteSheet(sheetKey);
}

export function getReadySpriteSheetForUnit(unit) {
  const key = resolveUnitSpriteSheetKey(unit);
  if (!key) return null;
  return loadSpriteSheet(key);
}

export function getSpriteSheetClipDuration(sheetKey, animState) {
  const def = SPRITE_SHEET_DEFS[sheetKey] || SPRITE_SHEET_DEFS.swordman;
  if (!def?.clips) return 0;
  const clip = def.clips[animState];
  if (!clip) return 0;
  return clip.frames.length / Math.max(1, clip.fps || 10);
}

export function getSpriteSheetClipMeta(sheetKey, animState) {
  const def = SPRITE_SHEET_DEFS[sheetKey];
  const clip = def?.clips?.[animState];
  if (!clip || !clip.frames?.length) return null;
  const fps = Math.max(1, clip.fps || 10);
  const duration = clip.frames.length / fps;
  const offsetFrames = animState === 'cast'
    ? (clip.releaseFrameOffset ?? Math.max(0, clip.frames.length - 2))
    : animState === 'attack'
      ? (clip.hitFrameOffset ?? clip.frames.length * 0.5)
      : 0;
  return {
    fps,
    duration,
    eventOffset: offsetFrames / fps,
    frameCount: clip.frames.length,
    loop: Boolean(clip.loop),
  };
}

/**
 * Возвращает нужный кадр спрайт-листа для текущего состояния анимации и времени.
 */
export function getSpriteSheetFrame(sheet, animState = 'idle', animTimeSec = 0, opts = {}) {
  if (!sheet || !Array.isArray(sheet.frames)) return null;
  const clips = sheet.clips || SPRITE_SHEET_DEFS.swordman.clips;
  const resolvedState = animState === 'death' ? 'hit' : animState;
  const clip = clips[resolvedState] || clips.idle;
  const fallbackIdleIdx = clips.idle?.frames?.[0] ?? 0;
  if (!clip || !clip.frames.length) {
    return sheet.frames[fallbackIdleIdx] || sheet.frames.find((f) => f && !f.isEmpty && f.canvas) || null;
  }

  const fps = Math.max(1, opts.animFps || clip.fps || 10);
  const t = Math.max(0, Number(animTimeSec || 0));
  let framePos = 0;

  if (clip.frames.length === 1) {
    framePos = 0;
  } else if (clip.loop) {
    framePos = Math.floor(t * fps) % clip.frames.length;
  } else {
    framePos = Math.min(clip.frames.length - 1, Math.floor(t * fps));
  }

  const frameIdx = clip.frames[framePos];
  const frame = sheet.frames[frameIdx];
  if (frame && !frame.isEmpty && frame.canvas) return frame;
  return sheet.frames[fallbackIdleIdx] || sheet.frames.find((f) => f && !f.isEmpty && f.canvas) || null;
}

/**
 * Рисует кадр спрайт-листа со строгой привязкой стоп к (x, footY),
 * пропорциональным масштабированием от опорной высоты idle и зеркалированием по горизонтали.
 */
export function drawSpriteSheetFrame(ctx, sheet, frame, x, footY, drawSize, opts = {}) {
  if (!ctx || !sheet || !frame?.canvas) return;
  const heightScale = opts.heightScale ?? sheet.targetHeightScale ?? 1.08;
  const targetBodyH = drawSize * heightScale;
  const scale = targetBodyH / Math.max(1, sheet.refHeight || frame.height);
  const w = frame.width * scale;
  const h = frame.height * scale;
  const ax = frame.anchorX * scale;
  const ay = frame.anchorY * scale;

  const facing = opts.facing ?? 1;
  const flipX = (facing < 0 ? -1 : 1) * (sheet.nativeFacing < 0 ? -1 : 1) < 0;
  const alpha = Math.max(0, Math.min(1, opts.alpha ?? 1));
  const recoilX = opts.recoilX || 0;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + recoilX, footY);
  if (flipX) ctx.scale(-1, 1);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(frame.canvas, -ax, -ay, w, h);

  if (opts.hitFlash > 0 && typeof opts.onHitFlash === 'function') {
    opts.onHitFlash(ctx, frame.canvas, -ax, -ay, w, h, opts.hitFlash);
  }
  ctx.restore();
}
