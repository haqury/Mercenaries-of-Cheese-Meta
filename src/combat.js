/**
 * Очередь боевых анимаций и индикаторов:
 * - состояния спрайт-листа: idle, walk (11 FPS), attack (10 FPS, удар на кадрах 7–8),
 *   cast (10 FPS, выпуск эффекта на кадре 13), hit (220 мс с отдачей 3.5 px), death (плавное затухание);
 * - короткая вспышка попадания на цели (hitFlash);
 * - пролёт снаряда/луча при дальней или магической атаке (projectile, beam, tether, splash);
 * - всплывающие цифры урона / лечения / баффов / опыта (floatTexts).
 */

import { resolveUnitSpriteSheetKey, getSpriteSheetClipMeta } from './spriteSheet.js';

const WALK_FPS = 11;
const ATTACK_FPS = 10;
const ATTACK_DUR = 0.5; // 5 кадров @ 10 FPS (или 4 кадра @ 8 FPS для 4×3)
const ATTACK_HIT_OFFSET = 0.25; // момент удара внутри клипа
const CAST_FPS = 10;
const CAST_DUR = 0.5; // 5 кадров @ 10 FPS (или 4 кадра @ 8 FPS для 4×3)
const CAST_RELEASE_OFFSET = 0.3; // момент выпуска эффекта для 5×4 (0.25 для 4×3)
const HIT_DUR = 0.22; // 220 мс
const HIT_RECOIL_PX = 3.5;
const DEATH_FADE_DUR = 0.48;

function resolveClipTiming(battle, unitId, clipName) {
  const unit = unitId ? battle?.units?.find((u) => u.id === unitId) : null;
  const sheetKey = unit ? resolveUnitSpriteSheetKey(unit) : null;
  const meta = sheetKey ? getSpriteSheetClipMeta(sheetKey, clipName) : null;
  if (meta) return meta;
  if (clipName === 'walk') return { fps: WALK_FPS, duration: 0.45, eventOffset: 0 };
  if (clipName === 'cast') return { fps: CAST_FPS, duration: CAST_DUR, eventOffset: CAST_RELEASE_OFFSET };
  return { fps: ATTACK_FPS, duration: ATTACK_DUR, eventOffset: ATTACK_HIT_OFFSET };
}

export function createCombatAnimator(speed = 1) {
  return {
    unitVisuals: new Map(), // unitId -> animation state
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

function getOrCreateVisual(anim, unitId) {
  let v = anim.unitVisuals.get(unitId);
  if (!v) {
    v = {
      delay: 0,
      age: 0,
      dur: 0.01,
      hitFlash: 0,
      facing: undefined,
      movePath: null,
      moveAge: 0,
      moveDur: 0,
      isFlyingMove: false,
      animState: 'idle',
      animDelay: 0,
      animAge: 0,
      animDur: 0,
      animFps: undefined,
      recoilDir: 0,
      recoilPx: 0,
      isDying: false,
      deathDelay: 0,
      deathAge: 0,
      deathDur: 0,
      alpha: 1,
    };
    anim.unitVisuals.set(unitId, v);
  }
  return v;
}

export function getUnitVisual(anim, unit) {
  const defaultFacing = unit.team === 'enemy' ? -1 : 1;
  const v = anim?.unitVisuals?.get(unit.id);
  const nowSec = anim?.nowSec || 0;

  if (!v) {
    return {
      q: unit.q,
      r: unit.r,
      hitFlash: 0,
      facing: defaultFacing,
      isMoving: false,
      animState: 'idle',
      animTime: nowSec,
      animFps: undefined,
      recoilX: 0,
      alpha: unit.alive ? 1 : 0,
      isDying: false,
    };
  }

  let isMoving = false;
  let q = unit.q;
  let r = unit.r;
  let moveFrom = undefined;
  let moveTo = undefined;
  let moveT = 0;
  let moveProgress = 0;
  let isFlyingMove = false;

  if (Array.isArray(v.movePath) && v.movePath.length >= 2) {
    const segCount = v.movePath.length - 1;
    const progress = Math.max(0, Math.min(1, (v.moveAge || 0) / Math.max(0.01, v.moveDur || 0.2)));
    moveProgress = progress;
    isFlyingMove = Boolean(v.isFlyingMove);
    const scaled = progress * segCount;
    const segIdx = Math.min(segCount - 1, Math.floor(scaled));
    moveT = Math.max(0, Math.min(1, scaled - segIdx));
    moveFrom = v.movePath[segIdx];
    moveTo = v.movePath[segIdx + 1];
    isMoving = progress < 1;
    q = progress >= 1 ? unit.q : moveFrom.q;
    r = progress >= 1 ? unit.r : moveFrom.r;
  }

  let animState = 'idle';
  let animTime = nowSec;
  let animFps = undefined;

  if (v.isDying) {
    animState = 'death';
    animTime = Math.max(0, (v.deathAge || 0) - (v.deathDelay || 0));
  } else if (isMoving) {
    animState = 'walk';
    animTime = Math.max(0, v.moveAge || 0);
    animFps = undefined;
  } else if (v.animState && v.animState !== 'idle' && (v.animAge || 0) >= (v.animDelay || 0)) {
    const clipT = (v.animAge || 0) - (v.animDelay || 0);
    if (clipT < (v.animDur || 0)) {
      animState = v.animState;
      animTime = clipT;
      animFps = v.animFps;
    } else if ((v.age || 0) >= (v.delay || 0) && (v.age || 0) < (v.delay || 0) + (v.dur || 0) && (v.hitFlash || 0) > 0) {
      animState = 'hit';
      animTime = (v.age || 0) - (v.delay || 0);
      animFps = 1;
    }
  } else if ((v.age || 0) >= (v.delay || 0) && (v.age || 0) < (v.delay || 0) + (v.dur || 0) && (v.hitFlash || 0) > 0) {
    animState = 'hit';
    animTime = (v.age || 0) - (v.delay || 0);
    animFps = 1;
  }

  const out = {
    q,
    r,
    hitFlash: v.hitFlash || 0,
    facing: v.facing ?? defaultFacing,
    isMoving,
    animState,
    animTime,
    animFps,
    recoilX: (v.recoilDir || 0) * (v.recoilPx || 0),
    alpha: v.isDying ? Math.max(0, Math.min(1, v.alpha ?? 1)) : 1,
    isDying: Boolean(v.isDying),
  };

  if (moveFrom && moveTo) {
    out.moveFrom = moveFrom;
    out.moveTo = moveTo;
    out.moveT = moveT;
    out.moveProgress = moveProgress;
    out.isFlyingMove = isFlyingMove;
  }

  return out;
}

function triggerUnitClip(anim, unitId, state, delay, dur, fps, facing = undefined) {
  if (!unitId) return;
  const v = getOrCreateVisual(anim, unitId);
  if (v.isDying) return;
  v.animState = state;
  v.animDelay = Math.max(0, delay);
  v.animAge = 0;
  v.animDur = Math.max(0.01, dur);
  v.animFps = fps;
  if (facing !== undefined) v.facing = facing;
}

function triggerHitFlash(anim, targetId, delay = 0, dur = HIT_DUR, recoilDir = 0, facing = undefined) {
  if (!targetId) return;
  const v = getOrCreateVisual(anim, targetId);
  v.delay = Math.max(0, delay);
  v.age = 0;
  v.dur = Math.max(0.01, dur);
  v.hitFlash = delay <= 0 ? 0.92 : 0;
  if (recoilDir !== 0) {
    v.recoilDir = recoilDir;
    v.recoilPx = delay <= 0 ? HIT_RECOIL_PX : 0;
  }
  if (facing !== undefined) v.facing = facing;

  if (!v.isDying && v.animState !== 'attack' && v.animState !== 'cast') {
    v.animState = 'hit';
    v.animDelay = Math.max(0, delay);
    v.animAge = 0;
    v.animDur = Math.max(0.01, HIT_DUR);
    v.animFps = 1;
  }
}

function triggerDeathFade(anim, targetId, delay = 0, recoilDir = 0) {
  if (!targetId) return;
  const v = getOrCreateVisual(anim, targetId);
  v.isDying = true;
  v.deathDelay = Math.max(0, delay);
  v.deathAge = 0;
  v.deathDur = DEATH_FADE_DUR;
  v.alpha = 1;
  v.delay = Math.max(0, delay);
  v.age = 0;
  v.dur = HIT_DUR;
  v.hitFlash = delay <= 0 ? 0.92 : 0;
  if (recoilDir !== 0) {
    v.recoilDir = recoilDir;
    v.recoilPx = delay <= 0 ? HIT_RECOIL_PX : 0;
  }
}

function resolveFacing(from, to) {
  if (!from || !to || to.q === from.q) return undefined;
  return to.q < from.q ? -1 : 1;
}

function resolveRecoilDir(from, to, targetUnit) {
  if (from && to && to.q !== from.q) {
    return to.q < from.q ? -1 : 1;
  }
  if (targetUnit) return targetUnit.team === 'enemy' ? 1 : -1;
  return 1;
}

function isArrowProjectile(ev) {
  if (!ev || ev.type !== 'projectile') return false;
  if (ev.isCast === true || ev.arrow === false) return false;
  return ev.arrow === true;
}

function isCastEvent(ev) {
  if (!ev || ev.isPassive) return false;
  if (ev.type === 'summon' || ev.type === 'heal' || ev.type === 'debuff' || ev.type === 'beam' || ev.type === 'splash') {
    return true;
  }
  if (ev.type === 'buff') return !ev.isDefend;
  if (ev.type === 'projectile') {
    return !isArrowProjectile(ev);
  }
  return false;
}

export function enqueueBattleEvents(anim, events, battle, onSound = null) {
  const now = performance.now();
  const speed = Math.max(1, Number(anim.speed || 1));
  let maxLockMs = 0;
  let moveDelaySec = 0;

  // Первый проход: находим длительность перемещения и факт каста в пакете
  for (const ev of events) {
    if (ev.type === 'move') {
      const rawPath = Array.isArray(ev.path) && ev.path.length >= 2
        ? ev.path
        : (ev.from && ev.to ? [ev.from, ev.to] : null);
      if (rawPath && ev.unitId) {
        if (ev.flying) {
          const dist = Math.hypot((ev.to?.q ?? 0) - (ev.from?.q ?? 0), (ev.to?.r ?? 0) - (ev.from?.r ?? 0));
          moveDelaySec = Math.max(moveDelaySec, Math.max(0.32, Math.min(0.95, dist * 0.14)));
        } else {
          const steps = Math.max(1, rawPath.length - 1);
          moveDelaySec = Math.max(moveDelaySec, Math.max(0.16, Math.min(1.35, steps * 0.16)));
        }
      }
    }
  }

  const triggeredCastIds = new Set();
  const castReleaseByCaster = new Map();
  let defaultCastReleaseOffset = 0;
  for (const ev of events) {
    if (isCastEvent(ev)) {
      const casterId = ev.casterId || ev.attackerId || null;
      const castTiming = resolveClipTiming(battle, casterId, 'cast');
      defaultCastReleaseOffset = castTiming.eventOffset;
      if (casterId && !triggeredCastIds.has(casterId)) {
        triggeredCastIds.add(casterId);
        castReleaseByCaster.set(casterId, castTiming.eventOffset);
        const facing = resolveFacing(ev.from, ev.to);
        triggerUnitClip(anim, casterId, 'cast', moveDelaySec, castTiming.duration, castTiming.fps, facing);
        maxLockMs = Math.max(maxLockMs, Math.round((moveDelaySec + castTiming.duration) * 1000));
      }
    }
  }

  const getCastOffset = (casterId) => {
    if (casterId && castReleaseByCaster.has(casterId)) {
      return castReleaseByCaster.get(casterId);
    }
    return defaultCastReleaseOffset;
  };

  for (const ev of events) {
    if (ev.type === 'move') {
      const rawPath = Array.isArray(ev.path) && ev.path.length >= 2
        ? ev.path
        : (ev.from && ev.to ? [ev.from, ev.to] : null);
      if (rawPath && ev.unitId) {
        const flying = Boolean(ev.flying || ev.moveType === 'fly');
        const moveDur = flying
          ? Math.max(0.32, Math.min(0.95, Math.hypot((ev.to?.q ?? 0) - (ev.from?.q ?? 0), (ev.to?.r ?? 0) - (ev.from?.r ?? 0)) * 0.14))
          : Math.max(0.16, Math.min(1.35, Math.max(1, rawPath.length - 1) * 0.16));
        const facing = resolveFacing(ev.from, ev.to);
        const v = getOrCreateVisual(anim, ev.unitId);
        v.movePath = rawPath;
        v.moveAge = 0;
        v.moveDur = moveDur;
        v.isFlyingMove = flying;
        if (facing !== undefined) v.facing = facing;
        maxLockMs = Math.max(maxLockMs, Math.round((moveDur + 0.06) * 1000));
      }
      if (onSound) onSound('move');
    } else if (ev.type === 'attack') {
      const atkTiming = resolveClipTiming(battle, ev.attackerId, 'attack');
      const delay = ev.isRetaliation ? moveDelaySec + atkTiming.duration : moveDelaySec;
      const hitDelay = delay + atkTiming.eventOffset;
      const facing = resolveFacing(ev.from, ev.to);
      if (ev.attackerId) {
        triggerUnitClip(anim, ev.attackerId, 'attack', delay, atkTiming.duration, atkTiming.fps, facing);
      }
      const targetUnit = ev.targetId ? battle?.units?.find((u) => u.id === ev.targetId) : null;
      const recoilDir = resolveRecoilDir(ev.from, ev.to, targetUnit);
      if (ev.targetId) {
        if (ev.targetDead) {
          triggerDeathFade(anim, ev.targetId, hitDelay, recoilDir);
          maxLockMs = Math.max(maxLockMs, Math.round((hitDelay + DEATH_FADE_DUR) * 1000));
        } else {
          triggerHitFlash(anim, ev.targetId, hitDelay, HIT_DUR, recoilDir);
          maxLockMs = Math.max(maxLockMs, Math.round((hitDelay + HIT_DUR) * 1000));
        }
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#fff8ec',
        subColor: ev.subColor || '#b7bcc2',
        age: -hitDelay,
        duration: 1.05,
      });
      maxLockMs = Math.max(maxLockMs, Math.round((delay + atkTiming.duration) * 1000));
      if (onSound) onSound('attack');
    } else if (ev.type === 'projectile') {
      const isArrow = isArrowProjectile(ev);
      const castOff = isArrow ? 0 : getCastOffset(ev.casterId);
      const delay = moveDelaySec + castOff;
      const dur = isArrow ? 0.24 : 0.28;
      if (isArrow && ev.casterId) {
        const atkTiming = resolveClipTiming(battle, ev.casterId, 'attack');
        triggerUnitClip(anim, ev.casterId, 'attack', moveDelaySec, atkTiming.duration, atkTiming.fps, resolveFacing(ev.from, ev.to));
        maxLockMs = Math.max(maxLockMs, Math.round((moveDelaySec + atkTiming.duration) * 1000));
      }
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
      const delay = moveDelaySec + getCastOffset(ev.casterId);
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
      const delay = moveDelaySec + getCastOffset(ev.casterId);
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
      const delay = moveDelaySec + getCastOffset(ev.casterId);
      maxLockMs = Math.max(maxLockMs, Math.round((delay + 0.38) * 1000));
      if (ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: ev.color || '#7ad9ff',
          age: -delay,
          duration: 0.28,
        });
      }
      anim.effects.push({
        type: 'splash',
        q: ev.to.q,
        r: ev.to.r,
        radius: 1,
        color: ev.color || '#7ad9ff',
        age: -delay,
        duration: 0.36,
      });
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text || 'Призыв',
        color: ev.color || '#7ad9ff',
        age: -delay,
        duration: 1.2,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'ranged_hit') {
      const shooter = battle?.units?.find((u) => u.id === ev.attackerId);
      const castOff = getCastOffset(ev.attackerId);
      const isArrow =
        ev.arrow === true ||
        (ev.arrow !== false && !ev.isCast && castOff <= 0 && (shooter?.attackMode === 'ranged' || shooter?.mainHand?.weaponType === 'bow'));
      const hitDelay = moveDelaySec + (isArrow ? 0 : castOff) + (isArrow ? 0.22 : 0.26);
      const targetUnit = ev.targetId ? battle?.units?.find((u) => u.id === ev.targetId) : null;
      const recoilDir = resolveRecoilDir(ev.from || shooter, ev.to, targetUnit);
      maxLockMs = Math.max(maxLockMs, Math.round(hitDelay * 1000 + 180));
      if (ev.targetId) {
        if (ev.targetDead) {
          triggerDeathFade(anim, ev.targetId, hitDelay, recoilDir);
          maxLockMs = Math.max(maxLockMs, Math.round((hitDelay + DEATH_FADE_DUR) * 1000));
        } else {
          triggerHitFlash(anim, ev.targetId, hitDelay, HIT_DUR, recoilDir);
        }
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
      const targetUnit = ev.targetId ? battle?.units?.find((u) => u.id === ev.targetId) : null;
      const recoilDir = resolveRecoilDir(ev.from, ev.to, targetUnit);
      if (ev.targetId) triggerHitFlash(anim, ev.targetId, 0, HIT_DUR, recoilDir);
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
      const delay = ev.isPassive ? moveDelaySec + ATTACK_HIT_OFFSET : moveDelaySec + getCastOffset(ev.casterId);
      maxLockMs = Math.max(maxLockMs, Math.round((delay + 0.24) * 1000));
      if (ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: '#7ef0a6',
          age: -delay,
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
        age: -delay,
        duration: 1.1,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'buff' || ev.type === 'debuff') {
      const isDebuff = ev.type === 'debuff';
      const castOff = !ev.isDefend && !ev.isPassive ? getCastOffset(ev.casterId) : (ev.isPassive ? ATTACK_HIT_OFFSET : 0);
      const delay = moveDelaySec + castOff;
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
      maxLockMs = Math.max(maxLockMs, Math.round((delay + 0.16) * 1000));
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

    if (v.animState && v.animState !== 'idle') {
      v.animAge = (v.animAge || 0) + scaledDt;
      if (v.animAge < (v.animDelay || 0) + (v.animDur || 0)) {
        keep = true;
      } else {
        v.animState = 'idle';
        v.animDelay = 0;
        v.animAge = 0;
        v.animDur = 0;
        v.animFps = undefined;
      }
    }

    v.age = (v.age || 0) + scaledDt;
    if (v.age < (v.delay || 0)) {
      v.hitFlash = 0;
      v.recoilPx = 0;
      keep = true;
    } else {
      const p = (v.age - (v.delay || 0)) / Math.max(0.01, v.dur || 0.01);
      if (p < 1) {
        if (v.hitFlash > 0 || (v.delay || 0) > 0) {
          v.hitFlash = Math.max(0, (1 - p) * 0.92);
        }
        if (v.recoilDir) {
          v.recoilPx = HIT_RECOIL_PX * (1 - p);
        }
        keep = true;
      } else {
        v.hitFlash = 0;
        v.recoilPx = 0;
        v.recoilDir = 0;
      }
    }

    if (v.isDying) {
      v.deathAge = (v.deathAge || 0) + scaledDt;
      if (v.deathAge < (v.deathDelay || 0)) {
        v.alpha = 1;
        keep = true;
      } else {
        const dp = (v.deathAge - (v.deathDelay || 0)) / Math.max(0.01, v.deathDur || DEATH_FADE_DUR);
        if (dp < 1) {
          v.alpha = Math.max(0, 1 - dp);
          keep = true;
        } else {
          v.alpha = 0;
          v.isDying = false;
        }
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
