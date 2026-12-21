/**
 * Неблокирующая очередь боевых анимаций и визуальных эффектов (VFX).
 * Отделена от детерминированной логики боя (src/logic/battle.js).
 */

export function createCombatAnimator() {
  return {
    unitVisuals: new Map(), // unitId -> { q, r, fromQ, fromR, t, dur, mode, hitFlash, lift, facing }
    effects: [], // dust, slash, flash, healRing, particle, buffRing, tether, xpSpark
    floatTexts: [], // { q, r, text, subText, color, subColor, age, duration, offsetY, delay }
    shakeTime: 0,
    shakeMag: 0,
    lockUntil: 0,
    nowSec: 0,
  };
}

export function isCombatAnimating(anim, perfNow = performance.now()) {
  return perfNow < anim.lockUntil;
}

export function getUnitVisual(anim, unit) {
  const v = anim.unitVisuals.get(unit.id);
  const defaultFacing = unit.team === 'enemy' ? -1 : 1;
  if (!v) {
    return { q: unit.q, r: unit.r, hitFlash: 0, lift: 0, facing: defaultFacing };
  }
  return v;
}

export function enqueueBattleEvents(anim, events, battle, onSound = null) {
  const now = performance.now();
  let maxLockMs = 0;

  for (const ev of events) {
    if (ev.type === 'move') {
      const dur = 0.34;
      maxLockMs = Math.max(maxLockMs, 360);
      const facing = ev.to.q < ev.from.q ? -1 : ev.to.q > ev.from.q ? 1 : undefined;
      anim.unitVisuals.set(ev.unitId, {
        q: ev.from.q,
        r: ev.from.r,
        fromQ: ev.from.q,
        fromR: ev.from.r,
        toQ: ev.to.q,
        toR: ev.to.r,
        age: 0,
        dur,
        mode: 'move',
        hitFlash: 0,
        lift: 0,
        facing,
      });
      // Пыль под ногами
      for (let i = 0; i < 6; i++) {
        anim.effects.push({
          type: 'dust',
          q: ev.from.q + (Math.random() - 0.5) * 0.25,
          r: ev.from.r + (Math.random() - 0.5) * 0.2,
          vx: (Math.random() - 0.5) * 18,
          vy: -6 - Math.random() * 14,
          size: 3 + Math.random() * 3,
          age: i * 0.04,
          duration: 0.48,
        });
      }
      if (onSound) onSound('move');
    } else if (ev.type === 'attack') {
      const dur = 0.42;
      maxLockMs = Math.max(maxLockMs, 460);
      const facing = ev.to.q < ev.from.q ? -1 : 1;

      // Рывок к цели и возврат
      if (ev.attackerId) {
        anim.unitVisuals.set(ev.attackerId, {
          q: ev.from.q,
          r: ev.from.r,
          fromQ: ev.from.q,
          fromR: ev.from.r,
          toQ: ev.to.q,
          toR: ev.to.r,
          age: 0,
          dur,
          mode: 'lunge',
          hitFlash: 0,
          lift: 0,
          facing,
        });
      }

      // Белая засветка спрайта цели на 90 мс + микротряска
      if (ev.targetId) {
        const existing = anim.unitVisuals.get(ev.targetId) || {
          q: ev.to.q,
          r: ev.to.r,
          hitFlash: 0,
          lift: 0,
          facing: -facing,
        };
        existing.hitFlash = 0.09 + 0.14; // delayed hit start
        existing.flashDelay = 0.14;
        existing.flashDur = 0.09;
        existing.mode = existing.mode === 'move' ? 'move' : 'hit';
        existing.hitAge = 0;
        anim.unitVisuals.set(ev.targetId, existing);
      }

      // Дуга взмаха меча + вспышка попадания
      anim.effects.push({
        type: 'slash',
        from: ev.from,
        to: ev.to,
        isSkill: Boolean(ev.isSkill),
        age: -0.1,
        duration: 0.28,
        facing,
      });

      // Микротряска камеры 2–4 px
      anim.shakeTime = ev.isSkill ? 0.2 : 0.15;
      anim.shakeMag = ev.isSkill ? 3.8 : 2.6;

      // Всплывающий урон (белый/жёлтый) и поглощённый урон (серый)
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#fff8ec',
        subColor: ev.subColor || '#b7bcc2',
        age: -0.12,
        duration: 1.15,
      });
      if (onSound) onSound('attack');
    } else if (ev.type === 'projectile') {
      maxLockMs = Math.max(maxLockMs, 420);
      anim.effects.push({
        type: 'projectile',
        from: ev.from,
        to: ev.to,
        color: ev.color || '#ffe896',
        age: 0,
        duration: 0.28,
      });
    } else if (ev.type === 'beam') {
      maxLockMs = Math.max(maxLockMs, 440);
      anim.effects.push({
        type: 'beam',
        from: ev.from,
        hexes: ev.hexes || [ev.to],
        color: ev.color || '#ffe078',
        age: 0,
        duration: 0.34,
      });
    } else if (ev.type === 'splash') {
      maxLockMs = Math.max(maxLockMs, 460);
      anim.effects.push({
        type: 'projectile',
        from: ev.from,
        to: ev.to,
        color: ev.color || '#ff9e5c',
        age: 0,
        duration: 0.22,
      });
      anim.effects.push({
        type: 'splash',
        q: ev.to.q,
        r: ev.to.r,
        color: ev.color || '#ff9e5c',
        age: -0.18,
        duration: 0.42,
      });
    } else if (ev.type === 'ranged_hit') {
      maxLockMs = Math.max(maxLockMs, 440);
      if (ev.targetId) {
        anim.unitVisuals.set(ev.targetId, {
          q: ev.to.q,
          r: ev.to.r,
          hitFlash: 0,
          flashDelay: 0.16,
          flashDur: 0.09,
          mode: 'hit',
          hitAge: 0,
        });
      }
      anim.shakeTime = 0.14;
      anim.shakeMag = 2.4;
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#ffe896',
        subColor: ev.subColor || '#b7bcc2',
        age: -0.18,
        duration: 1.15,
      });
      if (onSound) onSound('attack');
    } else if (ev.type === 'aura_tick') {
      maxLockMs = Math.max(maxLockMs, 380);
      anim.effects.push({
        type: 'buffRing',
        q: ev.to.q,
        r: ev.to.r,
        color: ev.color || '#ff944d',
        age: 0,
        duration: 0.46,
      });
      if (ev.targetId) {
        anim.unitVisuals.set(ev.targetId, {
          q: ev.to.q,
          r: ev.to.r,
          hitFlash: 0,
          flashDelay: 0.05,
          flashDur: 0.09,
          mode: 'hit',
          hitAge: 0,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: ev.color || '#ff944d',
        age: 0,
        duration: 1.1,
      });
      if (onSound) onSound('debuff');
    } else if (ev.type === 'heal') {
      maxLockMs = Math.max(maxLockMs, 480);
      anim.effects.push({
        type: 'healRing',
        q: ev.to.q,
        r: ev.to.r,
        age: 0,
        duration: 0.65,
      });
      for (let i = 0; i < 10; i++) {
        anim.effects.push({
          type: 'particle',
          q: ev.to.q,
          r: ev.to.r,
          ox: (Math.random() - 0.5) * 34,
          oy: 8 + Math.random() * 8,
          vy: -28 - Math.random() * 24,
          size: 2.5 + Math.random() * 2.5,
          color: i % 2 === 0 ? '#7bf2a6' : '#ffe88a',
          age: -Math.random() * 0.22,
          duration: 0.7,
        });
      }
      if (ev.from && ev.to) {
        anim.effects.push({
          type: 'tether',
          from: ev.from,
          to: ev.to,
          color: '#7ef0a6',
          age: 0,
          duration: 0.42,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#77f09e',
        age: 0,
        duration: 1.2,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'buff' || ev.type === 'debuff') {
      maxLockMs = Math.max(maxLockMs, 440);
      const isDebuff = ev.type === 'debuff';
      anim.effects.push({
        type: 'buffRing',
        q: ev.to.q,
        r: ev.to.r,
        color: isDebuff ? '#cc88f5' : ev.color || '#78b8ff',
        age: 0,
        duration: 0.68,
      });
      if (ev.from && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          from: ev.from,
          to: ev.to,
          color: isDebuff ? '#d295f7' : '#8ac4ff',
          age: 0,
          duration: 0.48,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: isDebuff ? '#d8a0ff' : ev.color || '#99cbff',
        age: 0,
        duration: 1.1,
      });
      if (onSound) onSound(isDebuff ? 'debuff' : 'buff');
    } else if (ev.type === 'xp_gain') {
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#8fd2ff',
        age: -0.22,
        duration: 1.2,
        extraY: -18,
      });
    } else if (ev.type === 'xp_spark') {
      // Золотая искра от атакующего обратно к бафферу (передача 25% опыта)
      anim.effects.push({
        type: 'xpSpark',
        from: ev.from,
        to: ev.to,
        age: -0.18,
        duration: 0.46,
      });
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#f7d168',
        age: -0.58,
        duration: 1.45,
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

  if (anim.shakeTime > 0) {
    anim.shakeTime = Math.max(0, anim.shakeTime - dt);
  }

  for (const [id, v] of anim.unitVisuals.entries()) {
    if (v.mode === 'move') {
      v.age += dt;
      const p = Math.min(1, v.age / v.dur);
      const ease = 1 - Math.pow(1 - p, 2);
      v.q = v.fromQ + (v.toQ - v.fromQ) * ease;
      v.r = v.fromR + (v.toR - v.fromR) * ease;
      v.lift = -Math.sin(p * Math.PI) * 11;
      if (p >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'lunge') {
      v.age += dt;
      const p = Math.min(1, v.age / v.dur);
      // Быстрый выпад вперёд (0..0.38) и возврат (0.38..1)
      const lungeP = p < 0.38 ? p / 0.38 : Math.max(0, 1 - (p - 0.38) / 0.62);
      const ease = Math.sin(lungeP * Math.PI * 0.5);
      v.q = v.fromQ + (v.toQ - v.fromQ) * 0.52 * ease;
      v.r = v.fromR + (v.toR - v.fromR) * 0.52 * ease;
      v.lift = -ease * 6;
      if (p >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'hit') {
      v.hitAge = (v.hitAge || 0) + dt;
      if (v.hitAge < v.flashDelay) {
        v.hitFlash = 0;
      } else if (v.hitAge <= v.flashDelay + v.flashDur) {
        v.hitFlash = 1;
      } else {
        anim.unitVisuals.delete(id);
      }
    }
  }

  for (const ef of anim.effects) ef.age += dt;
  anim.effects = anim.effects.filter((ef) => ef.age < ef.duration);

  for (const ft of anim.floatTexts) ft.age += dt;
  anim.floatTexts = anim.floatTexts.filter((ft) => ft.age < ft.duration);
}

export function getCameraShakeOffset(anim) {
  if (anim.shakeTime <= 0) return { dx: 0, dy: 0 };
  const amp = anim.shakeMag * Math.min(1, anim.shakeTime * 7);
  return {
    dx: Math.round((Math.random() - 0.5) * 2 * amp),
    dy: Math.round((Math.random() - 0.5) * 2 * amp),
  };
}
