/**
 * Изолированный адаптер визуализации боевых юнитов и героев.
 *
 * Отделяет игровую логику (src/logic/*, src/perks.js, src/state.js) от конкретного
 * рендерера: сейчас используется статичная 2D-отрисовка на Canvas (Canvas2DUnitVisualAdapter),
 * а в будущем этот модуль можно заменить на Three.js + .glb модели без правок боёвки.
 */

import {
  drawHeroPortraitSprite,
  drawUnitShadow,
  drawUnitSprite,
  getUnitSpriteBundle,
  resolveUnitSpriteKey,
} from './sprites.js';

/**
 * Базовый интерфейс визуального адаптера юнита.
 */
export class UnitVisualAdapter {
  /**
   * Синхронизирует снимок экипировки и архетипа юнита с визуальной моделью.
   * @param {object} unit
   */
  syncEquipment(_unit) {
    throw new Error('UnitVisualAdapter.syncEquipment() must be implemented');
  }

  /**
   * Устанавливает экранную позицию нижней точки опоры (центр гекса) и направление взгляда.
   * @param {string} unitId
   * @param {number} x
   * @param {number} y
   * @param {{ facing?: number, drawSize?: number }} [opts]
   */
  setPosition(_unitId, _x, _y, _opts = {}) {
    throw new Error('UnitVisualAdapter.setPosition() must be implemented');
  }

  /**
   * Запускает мгновенный визуальный индикатор на юните (например, короткую вспышку попадания).
   * @param {string} unitId
   * @param {string} effectType
   * @param {object} [opts]
   */
  triggerEffect(_unitId, _effectType, _opts = {}) {
    throw new Error('UnitVisualAdapter.triggerEffect() must be implemented');
  }

  /**
   * Отрисовывает юнита на целевой поверхности (CanvasRenderingContext2D или сцена 3D).
   * @param {CanvasRenderingContext2D} ctx
   * @param {object} unit
   * @param {object} [opts]
   */
  render(_ctx, _unit, _opts = {}) {
    throw new Error('UnitVisualAdapter.render() must be implemented');
  }

  /**
   * Возвращает смещение центра/груди юнита для старта снарядов и лучей.
   * @param {object} unit
   * @param {number} drawSize
   * @param {number} facing
   * @returns {{ dx: number, dy: number }}
   */
  getOriginOffset(_unit, drawSize = 64, facing = 1) {
    return { dx: facing * drawSize * 0.2, dy: -drawSize * 0.48 };
  }

  /**
   * Сбрасывает кэш позиций и эффектов (например, при начале нового боя).
   */
  reset() {}

  /**
   * Удаляет состояние конкретного юнита.
   * @param {string} _unitId
   */
  removeUnit(_unitId) {}
}

/**
 * Реализация UnitVisualAdapter для статичных цельных 2D-спрайтов на HTML5 Canvas.
 * Без нарезки на слои, без костяных пивотов и без покадровых анимаций конечностей/дыхания.
 */
export class Canvas2DUnitVisualAdapter extends UnitVisualAdapter {
  constructor() {
    super();
    /** @type {Map<string, { spriteKey: string, signature: string }>} */
    this.equipmentState = new Map();
    /** @type {Map<string, { x: number, y: number, facing: number, drawSize: number }>} */
    this.transforms = new Map();
    /** @type {Map<string, { hitFlash: number }>} */
    this.effects = new Map();
  }

  syncEquipment(unit) {
    if (!unit?.id) return null;
    const spriteKey = resolveUnitSpriteKey(unit);
    const signature = [
      spriteKey,
      unit.role || '',
      unit.armor?.armorType || '',
      unit.helmet?.helmetType || '',
      unit.mainHand?.weaponType || '',
      unit.offHand?.itemType || '',
      unit.mainHand?.mountType || (['horse', 'wolf', 'bear'].includes(unit.mainHand?.weaponType) ? unit.mainHand.weaponType : ''),
    ].join('|');

    const prev = this.equipmentState.get(unit.id);
    if (!prev || prev.signature !== signature) {
      this.equipmentState.set(unit.id, { spriteKey, signature });
      // Прогреваем статичный PNG (или процедурную заглушку) один раз при изменении экипировки
      getUnitSpriteBundle(unit);
    }
    return this.equipmentState.get(unit.id);
  }

  setPosition(unitId, x, y, opts = {}) {
    if (!unitId) return;
    const prev = this.transforms.get(unitId);
    this.transforms.set(unitId, {
      x,
      y,
      facing: opts.facing ?? prev?.facing ?? 1,
      drawSize: opts.drawSize ?? prev?.drawSize ?? 64,
    });
  }

  triggerEffect(unitId, effectType, opts = {}) {
    if (!unitId) return;
    if (effectType === 'hit') {
      const intensity = opts.intensity ?? 0.9;
      this.effects.set(unitId, { hitFlash: Math.max(0, Math.min(1, intensity)) });
    } else if (effectType === 'clear') {
      this.effects.delete(unitId);
    }
  }

  render(ctx, unit, opts = {}) {
    if (!ctx || !unit) return;
    const tr = this.transforms.get(unit.id);
    const x = opts.x ?? tr?.x ?? 0;
    const y = opts.y ?? tr?.y ?? 0;
    const drawSize = opts.drawSize ?? tr?.drawSize ?? 64;
    const facing = opts.facing ?? tr?.facing ?? (unit.team === 'enemy' ? -1 : 1);
    const fx = this.effects.get(unit.id);
    const hitFlash = opts.hitFlash ?? fx?.hitFlash ?? 0;

    const altitude = Math.max(0, Number(opts.altitude || 0));
    if (!opts.skipShadow) {
      drawUnitShadow(ctx, unit, x, y, drawSize, {
        alpha: opts.alpha ?? 1,
        altitude,
      });
    }

    drawUnitSprite(ctx, unit, x, y - altitude, drawSize, opts.animTime ?? 0, {
      anchorFeet: true,
      skipShadow: true,
      facing,
      hitFlash,
      alpha: opts.alpha ?? 1,
      animState: opts.animState || 'idle',
      animTime: opts.animTime ?? 0,
      animFps: opts.animFps,
      recoilX: opts.recoilX || 0,
    });
  }

  renderPortrait(canvas, hero) {
    drawHeroPortraitSprite(canvas, hero);
  }

  getOriginOffset(unit, drawSize = 64, facing = 1) {
    const dir = facing ?? (unit?.team === 'enemy' ? -1 : 1);
    return {
      dx: dir * drawSize * 0.22,
      dy: -drawSize * 0.46,
    };
  }

  removeUnit(unitId) {
    this.equipmentState.delete(unitId);
    this.transforms.delete(unitId);
    this.effects.delete(unitId);
  }

  reset() {
    this.equipmentState.clear();
    this.transforms.clear();
    this.effects.clear();
  }
}

export function createUnitVisualAdapter(kind = 'canvas2d') {
  if (kind === 'canvas2d') {
    return new Canvas2DUnitVisualAdapter();
  }
  return new Canvas2DUnitVisualAdapter();
}
