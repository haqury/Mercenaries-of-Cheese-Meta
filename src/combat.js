/**
 * Лёгкая очередь мгновенных боевых индикаторов (без скелета, дыхания, ходьбы и послойных поз).
 * Оставлены только читаемые сигналы:
 * - короткая вспышка попадания на цели (hitFlash);
 * - пролёт снаряда/луча при дальней или магической атаке (projectile, beam, tether, splash);
 * - всплывающие цифры урона / лечения / баффов / опыта (floatTexts).
 */

export function createCombatAnimator(speed = 1) {
  return {
    unitVisuals: new Map(), // unitId -> { hitFlash, age, dur, delay, facing, movePath, moveAge, moveDur }
    effects: [], // projectile, beam, tether, splash, xpSpark
    floatTexts: [],
    lockUntil: 0,
    nowSec: 0,
    speed: Math.max(1, Math.min(4, Number(speed || 1))),
  };
}

export function setCombatAnimatorSpeed(anim, speed) {
  if (!anim) return;
  anim.speed = Math.max(1, Math.min(4, Number(speed || 1)));
}

export function isCombatAnimating(anim, perfNow = performance.now()) {
  return perfNow < anim.lockUntil;
}

export function getUnitVisual(anim, unit) {
  const defaultFacing = unit.team === 'enemy' ? -1 : 1;
  const v = anim?.unitVisuals?.get(unit.id);
  if (v && Array.isArray(v.movePath) && v.movePath.length >= 2) {
    const segCount = v.movePath.length - 1;
    const progress = Math.max(0, Math.min(1, (v.moveAge || 0) / Math.max(0.01, v.moveDur || 0.2)));
    const scaled = progress * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(scaled));
    const segT = Math.max(0, Math.min(1, scaled - segIdx));
    const moveFrom = v.movePath[segIdx];
    const moveTo = v.movePath[segIdx + 1];
    return {
      q: progress >= 1 ? unit.q : moveFrom.q,
      r: progress >= 1 ? unit.r : moveFrom.r,
      moveFrom,
      moveTo,
      moveT: segT,
      isMoving: progress < 1,
      hitFlash: v.hitFlash || 0,
      facing: v.facing ?? defaultFacing,
    };
  }
  return {
    q: unit.q,
    r: unit.r,
    hitFlash: v?.hitFlash || 0,
    facing: v?.facing ?? defaultFacing,
    isMoving: false,
  };
}

function triggerHitFlash(anim, targetId, delay = 0, dur = 0.16, facing = undefined) {
  if (!targetId) return;
  const existing = anim.unitVisuals.get(targetId);
  if (existing && Array.isArray(existing.movePath)) {
    existing.delay = delay;
    existing.age = 0;
    existing.dur = dur;
    existing.hitFlash = delay <= 0 ? 0.92 : 0;
    if (facing !== undefined) existing.facing = facing;
    return;
  }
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
  const speed = Math.max(1, Number(anim.speed || 1));
  let maxLockMs = 0;
  let moveDelaySec = 0;

  for (const ev of events) {
    if (ev.type === 'move') {
      const rawPath = Array.isArray(ev.path) && ev.path.length >= 2
        ? ev.path
        : (ev.from && ev.to ? [ev.from, ev.to] : null);
      if (rawPath && ev.unitId) {
        const steps = Math.max(1, rawPath.length - 1);
        const moveDur = Math.max(0.16, Math.min(1.35, steps * 0.16));
        const facing = ev.to && ev.from && ev.to.q !== ev.from.q ? (ev.to.q < ev.from.q ? -1 : 1) : undefined;
        anim.unitVisuals.set(ev.unitId, {
          movePath: rawPath,
          moveAge: 0,
          moveDur,
          delay: 0,
          age: 0,
          dur: 0.01,
          hitFlash: 0,
          facing,
        });
        moveDelaySec = Math.max(moveDelaySec, moveDur);
        maxLockMs = Math.max(maxLockMs, Math.round((moveDur + 0.06) * 1000));
      }
      if (onSound) onSound('move');
    } else if (ev.type === 'attack') {
      const delay = moveDelaySec;
      const facing = ev.from && ev.to && ev.to.q !== ev.from.q ? (ev.to.q < ev.from.q ? -1 : 1) : undefined;
      if (ev.attackerId && facing !== undefined) {
        const cur = anim.unitVisuals.get(ev.attackerId);
        if (!cur || (cur.hitFlash <= 0 && !cur.movePath)) {
          anim.unitVisuals.set(ev.attackerId, { delay, age: 0, dur: 0.22, hitFlash: 0, facing });
        } else if (cur.movePath) {
          cur.facing = facing;
        }
      }
      if (ev.targetId && !ev.targetDead) {
        triggerHitFlash(anim, ev.targetId, delay, 0.16);
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#fff8ec',
        subColor: ev.subColor || '#b7bcc2',
        age: -delay,
        duration: 1.05,
      });
      maxLockMs = Math.max(maxLockMs, Math.round(delay * 1000 + 200));
      if (onSound) onSound('attack');
    } else if (ev.type === 'projectile') {
      const delay = moveDelaySec;
      const isArrow = Boolean(ev.arrow) || ev.weaponType === 'bow';
      const dur = isArrow ? 0.24 : 0.28;
      maxLockMs = Math.max(maxLockMs, Math.round((delay + dur) * 1000 + 80));
      anim.effects.push({
        type: 'projectile',
        casterId: ev.casterId || null,
        weaponType: ev.weaponType || null,
        from: ev.from,
        to: ev.to,
        arrow: isArrow,
        isSkill: Boolean(ev.isSkill),
        color: ev.color || '#ffe896',
        age: -delay,
        duration: dur,
      });
    } else if (ev.type === 'beam') {
      const delay = moveDelaySec;
      maxLockMs = Math.max(maxLockMs, Math.round(delay * 1000 + 280));
      anim.effects.push({
        type: 'beam',
        casterId: ev.casterId || null,
        from: ev.from,
        hexes: ev.hexes || [ev.to],
        color: ev.color || '#ffe078',
        age: -delay,
        duration: 0.26,
      });
    } else if (ev.type === 'splash') {
      const delay = moveDelaySec;
      maxLockMs = Math.max(maxLockMs, Math.round(delay * 1000 + 340));
      anim.effects.push({
        type: 'projectile',
        casterId: ev.casterId || null,
        from: ev.from,
        to: ev.to,
        arrow: false,
        color: ev.color || '#ff9e5c',
        age: -delay,
        duration: 0.22,
      });
      anim.effects.push({
        type: 'splash',
        q: ev.to.q,
        r: ev.to.r,
        radius: ev.radius || 0,
        color: ev.color || '#ff9e5c',
        age: -delay - 0.2,
        duration: 0.34,
      });
    } else if (ev.type === 'summon') {
      maxLockMs = Math.max(maxLockMs, 380);
      if (ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: ev.color || '#7ad9ff',
          age: 0,
          duration: 0.28,
        });
      }
      anim.effects.push({
        type: 'splash',
        q: ev.to.q,
        r: ev.to.r,
        radius: 1,
        color: ev.color || '#7ad9ff',
        age: 0,
        duration: 0.36,
      });
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text || 'Призыв',
        color: ev.color || '#7ad9ff',
        age: 0,
        duration: 1.2,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'ranged_hit') {
      const delay = moveDelaySec;
      const shooter = battle?.units?.find((u) => u.id === ev.attackerId);
      const isArrow = shooter?.attackMode === 'ranged' || shooter?.mainHand?.weaponType === 'bow';
      const hitDelay = delay + (isArrow ? 0.22 : 0.26);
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
        subText: ev.subText || null,
        color: '#77f09e',
        subColor: '#a8f5c2',
        age: 0,
        duration: 1.1,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'buff' || ev.type === 'debuff') {
      const delay = ev.type === 'debuff' ? moveDelaySec : 0;
      const isDebuff = ev.type === 'debuff';
      if (!ev.isDefend && ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: isDebuff ? '#d295f7' : '#8ac4ff',
          age: -delay,
          duration: 0.28,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: isDebuff ? '#d8a0ff' : ev.color || '#99cbff',
        age: -delay,
        duration: 1.05,
      });
      maxLockMs = Math.max(maxLockMs, Math.round(delay * 1000 + 160));
      if (onSound) onSound(isDebuff ? 'debuff' : 'buff');
    } else if (ev.type === 'xp_gain') {
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#8fd2ff',
        age: -moveDelaySec,
        duration: 1.15,
        extraY: -18,
      });
    } else if (ev.type === 'xp_spark') {
      anim.effects.push({
        type: 'xpSpark',
        from: ev.from,
        to: ev.to,
        age: -moveDelaySec,
        duration: 0.34,
      });
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#f7d168',
        age: -moveDelaySec - 0.26,
        duration: 1.25,
        extraY: -12,
      });
    }
  }

  if (maxLockMs > 0) {
    anim.lockUntil = Math.max(anim.lockUntil, now + Math.round(maxLockMs / speed));
  }
}

export function stepCombatAnimator(anim, dt) {
  const scaledDt = dt * Math.max(1, Number(anim.speed || 1));
  anim.nowSec += scaledDt;

  for (const [id, v] of anim.unitVisuals.entries()) {
    let keep = false;
    if (Array.isArray(v.movePath)) {
      v.moveAge = (v.moveAge || 0) + scaledDt;
      if (v.moveAge < (v.moveDur || 0.2)) {
        keep = true;
      } else {
        v.movePath = null;
      }
    }

    v.age = (v.age || 0) + scaledDt;
    if (v.age < (v.delay || 0)) {
      v.hitFlash = 0;
      keep = true;
    } else {
      const p = (v.age - (v.delay || 0)) / Math.max(0.01, v.dur || 0.01);
      if (p < 1) {
        if (v.hitFlash > 0 || (v.delay || 0) > 0) {
          v.hitFlash = Math.max(0, (1 - p) * 0.92);
        }
        keep = true;
      } else {
        v.hitFlash = 0;
      }
    }

    if (!keep) {
      anim.unitVisuals.delete(id);
    }
  }

  for (const ef of anim.effects) ef.age += scaledDt;
  anim.effects = anim.effects.filter((ef) => ef.age < ef.duration);

  for (const ft of anim.floatTexts) ft.age += scaledDt;
  anim.floatTexts = anim.floatTexts.filter((ft) => ft.age < ft.duration);
}

export function getCameraShakeOffset(_anim) {
  return { dx: 0, dy: 0 };
}
