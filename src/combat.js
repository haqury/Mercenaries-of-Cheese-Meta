/**
 * Лёгкая очередь мгновенных боевых индикаторов (без скелета, дыхания, ходьбы и послойных поз).
 * Оставлены только читаемые сигналы:
 * - короткая вспышка попадания на цели (hitFlash);
 * - пролёт снаряда/луча при дальней или магической атаке (projectile, beam, tether, splash);
 * - всплывающие цифры урона / лечения / баффов / опыта (floatTexts).
 */

export function createCombatAnimator() {
  return {
    unitVisuals: new Map(), // unitId -> { hitFlash, age, dur, delay, facing }
    effects: [], // projectile, beam, tether, splash, xpSpark
    floatTexts: [],
    lockUntil: 0,
    nowSec: 0,
  };
}

export function isCombatAnimating(anim, perfNow = performance.now()) {
  return perfNow < anim.lockUntil;
}

export function getUnitVisual(anim, unit) {
  const defaultFacing = unit.team === 'enemy' ? -1 : 1;
  const v = anim?.unitVisuals?.get(unit.id);
  return {
    q: unit.q,
    r: unit.r,
    hitFlash: v?.hitFlash || 0,
    facing: v?.facing ?? defaultFacing,
  };
}

function triggerHitFlash(anim, targetId, delay = 0, dur = 0.16, facing = undefined) {
  if (!targetId) return;
  anim.unitVisuals.set(targetId, {
    delay,
    age: 0,
    dur,
    hitFlash: delay <= 0 ? 0.92 : 0,
    facing,
  });
}

export function enqueueBattleEvents(anim, events, battle, onSound = null) {
  const now = performance.now();
  let maxLockMs = 0;

  for (const ev of events) {
    if (ev.type === 'move') {
      // Мгновенное перемещение без покадровой ходьбы, пыли и следов
      if (onSound) onSound('move');
    } else if (ev.type === 'attack') {
      const facing = ev.from && ev.to && ev.to.q !== ev.from.q ? (ev.to.q < ev.from.q ? -1 : 1) : undefined;
      if (ev.attackerId && facing !== undefined) {
        const cur = anim.unitVisuals.get(ev.attackerId);
        if (!cur || cur.hitFlash <= 0) {
          anim.unitVisuals.set(ev.attackerId, { delay: 0, age: 0, dur: 0.22, hitFlash: 0, facing });
        }
      }
      if (ev.targetId && !ev.targetDead) {
        triggerHitFlash(anim, ev.targetId, 0, 0.16);
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#fff8ec',
        subColor: ev.subColor || '#b7bcc2',
        age: 0,
        duration: 1.05,
      });
      maxLockMs = Math.max(maxLockMs, 180);
      if (onSound) onSound('attack');
    } else if (ev.type === 'projectile') {
      const isArrow = Boolean(ev.arrow) || ev.weaponType === 'bow';
      const dur = isArrow ? 0.22 : 0.26;
      maxLockMs = Math.max(maxLockMs, Math.round(dur * 1000 + 80));
      anim.effects.push({
        type: 'projectile',
        casterId: ev.casterId || null,
        weaponType: ev.weaponType || null,
        from: ev.from,
        to: ev.to,
        arrow: isArrow,
        isSkill: Boolean(ev.isSkill),
        color: ev.color || '#ffe896',
        age: 0,
        duration: dur,
      });
    } else if (ev.type === 'beam') {
      maxLockMs = Math.max(maxLockMs, 280);
      anim.effects.push({
        type: 'beam',
        casterId: ev.casterId || null,
        from: ev.from,
        hexes: ev.hexes || [ev.to],
        color: ev.color || '#ffe078',
        age: 0,
        duration: 0.26,
      });
    } else if (ev.type === 'splash') {
      maxLockMs = Math.max(maxLockMs, 340);
      anim.effects.push({
        type: 'projectile',
        casterId: ev.casterId || null,
        from: ev.from,
        to: ev.to,
        arrow: false,
        color: ev.color || '#ff9e5c',
        age: 0,
        duration: 0.22,
      });
      anim.effects.push({
        type: 'splash',
        q: ev.to.q,
        r: ev.to.r,
        color: ev.color || '#ff9e5c',
        age: -0.2,
        duration: 0.28,
      });
    } else if (ev.type === 'ranged_hit') {
      const shooter = battle?.units?.find((u) => u.id === ev.attackerId);
      const isArrow = shooter?.attackMode === 'ranged' || shooter?.mainHand?.weaponType === 'bow';
      const hitDelay = isArrow ? 0.2 : 0.24;
      maxLockMs = Math.max(maxLockMs, Math.round(hitDelay * 1000 + 160));
      if (ev.targetId && !ev.targetDead) {
        triggerHitFlash(anim, ev.targetId, hitDelay, 0.16);
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#ffe896',
        subColor: ev.subColor || '#b7bcc2',
        age: -hitDelay,
        duration: 1.05,
      });
      if (onSound) onSound('attack');
    } else if (ev.type === 'aura_tick') {
      if (ev.targetId) triggerHitFlash(anim, ev.targetId, 0, 0.14);
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: ev.color || '#ff944d',
        age: 0,
        duration: 1.0,
      });
      if (onSound) onSound('debuff');
    } else if (ev.type === 'heal') {
      maxLockMs = Math.max(maxLockMs, 240);
      if (ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: '#7ef0a6',
          age: 0,
          duration: 0.3,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#77f09e',
        age: 0,
        duration: 1.1,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'buff' || ev.type === 'debuff') {
      const isDebuff = ev.type === 'debuff';
      if (!ev.isDefend && ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: isDebuff ? '#d295f7' : '#8ac4ff',
          age: 0,
          duration: 0.28,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: isDebuff ? '#d8a0ff' : ev.color || '#99cbff',
        age: 0,
        duration: 1.05,
      });
      maxLockMs = Math.max(maxLockMs, 160);
      if (onSound) onSound(isDebuff ? 'debuff' : 'buff');
    } else if (ev.type === 'xp_gain') {
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#8fd2ff',
        age: 0,
        duration: 1.15,
        extraY: -18,
      });
    } else if (ev.type === 'xp_spark') {
      anim.effects.push({
        type: 'xpSpark',
        from: ev.from,
        to: ev.to,
        age: 0,
        duration: 0.34,
      });
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#f7d168',
        age: -0.26,
        duration: 1.25,
        extraY: -12,
      });
    }
  }

  if (maxLockMs > 0) {
    anim.lockUntil = Math.max(anim.lockUntil, now + maxLockMs);
  }
}

export function stepCombatAnimator(anim, dt) {
  anim.nowSec += dt;

  for (const [id, v] of anim.unitVisuals.entries()) {
    v.age += dt;
    if (v.age < v.delay) {
      v.hitFlash = 0;
    } else {
      const p = (v.age - v.delay) / Math.max(0.01, v.dur);
      if (p >= 1) {
        anim.unitVisuals.delete(id);
      } else if (v.hitFlash > 0 || v.delay > 0) {
        v.hitFlash = Math.max(0, (1 - p) * 0.92);
      }
    }
  }

  for (const ef of anim.effects) ef.age += dt;
  anim.effects = anim.effects.filter((ef) => ef.age < ef.duration);

  for (const ft of anim.floatTexts) ft.age += dt;
  anim.floatTexts = anim.floatTexts.filter((ft) => ft.age < ft.duration);
}

export function getCameraShakeOffset(_anim) {
  return { dx: 0, dy: 0 };
}
