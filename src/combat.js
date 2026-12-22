/**
 * Неблокирующая очередь боевых анимаций и визуальных эффектов (VFX).
 * Отделена от детерминированной логики боя (src/logic/battle.js).
 * Синхронизирует 10 FPS ступенчатые дискретные фазы (idle, move, attack, cast, hit, death)
 * с многослойной 2D-спрайтовой отрисовкой в духе Heroes of Might and Magic III.
 */

const ANIM_FPS = 10;

function quantize(t) {
  return Math.floor(Math.max(0, t) * ANIM_FPS) / ANIM_FPS;
}

export function createCombatAnimator() {
  return {
    unitVisuals: new Map(), // unitId -> animation state
    corpses: [], // [{ unit, q, r, facing, age, dur, knockDir, animPhase, darken, alpha, hitFlash }]
    effects: [], // dust, footstep, slash, spark, projectile, beam, splash, healRing, healPillar, runeCircle, charge, particle, buffRing, tether, xpSpark
    floatTexts: [],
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
    return {
      q: unit.q,
      r: unit.r,
      offsetX: 0,
      lift: 0,
      scaleX: 1,
      scaleY: 1,
      tilt: 0,
      hitFlash: 0,
      darken: 0,
      facing: defaultFacing,
      castGlow: 0,
      castColor: null,
      pose: 'idle',
      animState: 'idle',
      animPhase: undefined,
      trail: null,
    };
  }
  return v;
}

function findBattleUnit(battle, id) {
  if (!battle || !id) return null;
  return battle.units.find((u) => u.id === id) || null;
}

function spawnBurstSparks(anim, q, r, color, count = 10, delay = 0.22, facing = 1) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55;
    const speed = 30 + Math.random() * 50;
    anim.effects.push({
      type: 'spark',
      q,
      r,
      vx: Math.cos(angle) * speed + facing * 22,
      vy: Math.sin(angle) * speed - 14,
      size: 2.5 + Math.random() * 2.6,
      color,
      age: -delay - Math.random() * 0.04,
      duration: 0.38 + Math.random() * 0.18,
    });
  }
}

function spawnSpellCharge(anim, q, r, color, count = 10) {
  for (let i = 0; i < count; i++) {
    const angle = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
    const dist = 28 + Math.random() * 22;
    anim.effects.push({
      type: 'charge',
      q,
      r,
      startAngle: angle,
      startDist: dist,
      color,
      age: -Math.random() * 0.14,
      duration: 0.36 + Math.random() * 0.12,
    });
  }
}

function triggerCastPose(anim, battle, casterId, from, to, color, dur = 0.8) {
  if (!casterId || !from) return;
  const caster = findBattleUnit(battle, casterId);
  const defaultFacing = caster?.team === 'enemy' ? -1 : 1;
  const facing = to && to.q !== from.q ? (to.q < from.q ? -1 : 1) : defaultFacing;
  const existing = anim.unitVisuals.get(casterId);
  if (existing && (existing.mode === 'lunge' || existing.mode === 'move' || existing.mode === 'shoot')) return;

  anim.unitVisuals.set(casterId, {
    q: from.q,
    r: from.r,
    offsetX: 0,
    lift: 0,
    scaleX: 1,
    scaleY: 1,
    tilt: 0,
    hitFlash: 0,
    darken: 0,
    facing,
    castGlow: 0.25,
    castColor: color || '#8ec5ff',
    age: 0,
    dur,
    mode: 'cast',
    pose: 'cast',
    animState: 'cast',
    animPhase: 0,
    trail: null,
  });

  // Вращающийся рунический круг под стопами заклинателя
  anim.effects.push({
    type: 'runeCircle',
    q: from.q,
    r: from.r,
    color: color || '#8ec5ff',
    age: 0,
    duration: dur * 0.96,
  });
  spawnSpellCharge(anim, from.q, from.r, color || '#8ec5ff', 10);
}

function triggerShootPose(anim, battle, casterId, from, to, color, dur = 0.8) {
  if (!casterId || !from) return;
  const caster = findBattleUnit(battle, casterId);
  const defaultFacing = caster?.team === 'enemy' ? -1 : 1;
  const facing = to && to.q !== from.q ? (to.q < from.q ? -1 : 1) : defaultFacing;
  anim.unitVisuals.set(casterId, {
    q: from.q,
    r: from.r,
    offsetX: 0,
    lift: 0,
    scaleX: 1,
    scaleY: 1,
    tilt: 0,
    hitFlash: 0,
    darken: 0,
    facing,
    castGlow: 0,
    castColor: color || '#ffe078',
    age: 0,
    dur,
    mode: 'shoot',
    pose: 'attack',
    animState: 'attack',
    animPhase: 0,
    trail: null,
  });
}

function queueCorpseDeath(anim, battle, targetId, pos, facing, delay = 0.3) {
  const unit = findBattleUnit(battle, targetId);
  if (!unit || anim.corpses.some((c) => c.unit.id === unit.id)) return;
  anim.corpses.push({
    unit,
    q: pos.q,
    r: pos.r,
    facing,
    knockDir: -facing,
    age: -delay,
    dur: 0.9,
    dustSpawned: false,
    animPhase: 0,
    darken: 0,
    alpha: 1,
    hitFlash: 0,
  });
}

export function enqueueBattleEvents(anim, events, battle, onSound = null) {
  const now = performance.now();
  let maxLockMs = 0;

  for (const ev of events) {
    if (ev.type === 'move') {
      const dist = Math.hypot(ev.to.q - ev.from.q, ev.to.r - ev.from.r);
      const dur = Math.min(0.8, Math.max(0.4, 0.28 + dist * 0.08));
      maxLockMs = Math.max(maxLockMs, Math.round(dur * 1000 + 80));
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
        lastStepIdx: -1,
        mode: 'move',
        pose: 'idle',
        animState: 'move',
        animPhase: 0,
        offsetX: 0,
        lift: 0,
        scaleX: 1,
        scaleY: 1,
        tilt: 0,
        hitFlash: 0,
        darken: 0,
        facing,
        castGlow: 0,
        castColor: null,
        trail: [],
      });
      // Начальный выброс пыли
      for (let i = 0; i < 6; i++) {
        anim.effects.push({
          type: 'dust',
          q: ev.from.q + (Math.random() - 0.5) * 0.25,
          r: ev.from.r + (Math.random() - 0.5) * 0.2,
          vx: (Math.random() - 0.5) * 22,
          vy: -6 - Math.random() * 14,
          size: 3.2 + Math.random() * 3.4,
          age: i * 0.03,
          duration: 0.52,
        });
      }
      if (onSound) onSound('move');
    } else if (ev.type === 'attack') {
      // 4 чёткие фазы по 0.16–0.18 с = 0.7 с на удар (10 FPS ступенчатый ритм)
      const dur = 0.7;
      maxLockMs = Math.max(maxLockMs, ev.targetDead ? 1240 : 760);
      const facing = ev.to.q < ev.from.q ? -1 : 1;
      const attacker = findBattleUnit(battle, ev.attackerId);
      const isHeavyGuard =
        attacker?.enemyTypeId === 'dark_knight' ||
        attacker?.enemyTypeId === 'captain' ||
        attacker?.enemyTypeId === 'orc';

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
          isHeavyGuard,
          isSkill: Boolean(ev.isSkill),
          weaponType: ev.weaponType || attacker?.mainHand?.weaponType || null,
          offHandType: ev.offHandType || attacker?.offHand?.itemType || null,
          dualWield: Boolean(ev.dualWield || ev.dualDagger),
          dualDagger: Boolean(ev.dualDagger),
          pose: 'idle',
          animState: 'attack',
          animPhase: 0,
          offsetX: 0,
          lift: 0,
          scaleX: 1,
          scaleY: 1,
          tilt: 0,
          hitFlash: 0,
          darken: 0,
          facing,
          castGlow: 0,
          castColor: null,
          trail: null,
        });
      }

      // Момент контакта — фаза 2 (середина анимации удара)
      const hitDelay = 0.34;
      if (ev.targetId) {
        if (ev.targetDead) {
          queueCorpseDeath(anim, battle, ev.targetId, ev.to, -facing, hitDelay);
        } else {
          const existing = anim.unitVisuals.get(ev.targetId) || {
            q: ev.to.q,
            r: ev.to.r,
            facing: -facing,
            offsetX: 0,
            lift: 0,
            scaleX: 1,
            scaleY: 1,
            tilt: 0,
            darken: 0,
            castGlow: 0,
            castColor: null,
            pose: 'idle',
            animState: 'idle',
            animPhase: 0,
            trail: null,
          };
          existing.hitFlash = 0;
          existing.flashDelay = hitDelay;
          existing.flashDur = 0.1; // ровно 1 кадр на 10 FPS!
          existing.recoilDir = facing;
          existing.mode = existing.mode === 'move' ? 'move' : 'hit';
          existing.animState = existing.mode === 'move' ? 'move' : 'hit';
          existing.hitAge = 0;
          existing.hitDur = 0.32;
          anim.unitVisuals.set(ev.targetId, existing);
        }
      }

      const weaponType = ev.weaponType || attacker?.mainHand?.weaponType || null;
      const offHandType = ev.offHandType || attacker?.offHand?.itemType || null;
      const isAxe = weaponType === 'axe';
      const isDagger = weaponType === 'dagger' || ev.slashStyle === 'dagger';
      const isDualDagger = Boolean(ev.dualDagger);
      const isDualWield = Boolean(ev.dualWield || isDualDagger);

      anim.effects.push({
        type: 'slash',
        from: ev.from,
        to: ev.to,
        isSkill: Boolean(ev.isSkill),
        slashStyle: isDagger ? 'dagger' : ev.slashStyle || 'sword',
        weaponType,
        dualDagger: isDualDagger,
        offHandThrust: false,
        age: -0.28,
        duration: isDagger ? 0.24 : 0.34,
        facing,
      });
      if (isDualWield) {
        // Второй встречный удар/укол из offHand строго на фазе 3 (индекс 2)
        const offIsDagger = offHandType === 'dagger' || isDualDagger;
        anim.effects.push({
          type: 'slash',
          from: ev.from,
          to: ev.to,
          isSkill: Boolean(ev.isSkill),
          slashStyle: offIsDagger ? 'dagger' : offHandType === 'axe' ? 'heavy' : 'sword',
          weaponType: offHandType || weaponType,
          dualDagger: offIsDagger,
          offHandThrust: true,
          age: -0.44,
          duration: offIsDagger ? 0.24 : 0.3,
          facing,
        });
      }
      if (ev.isSkill || isHeavyGuard || isAxe) {
        anim.effects.push({
          type: 'buffRing',
          q: ev.to.q,
          r: ev.to.r,
          color: ev.isSkill ? '#ffe078' : isAxe ? '#ff9f66' : '#ff896e',
          age: -hitDelay,
          duration: 0.44,
        });
      }
      spawnBurstSparks(
        anim,
        ev.to.q,
        ev.to.r,
        ev.slashStyle === 'claw' ? '#ff9688' : isAxe ? '#ffd399' : ev.isSkill ? '#ffe57f' : '#fff3d6',
        ev.isSkill ? 14 : isAxe ? 12 : 10,
        hitDelay,
        facing
      );

      anim.shakeTime = ev.targetDead ? 0.3 : isAxe ? 0.22 : ev.isSkill ? 0.22 : 0.16;
      anim.shakeMag = ev.targetDead ? 5.2 : isAxe ? 3.8 : ev.isSkill ? 4.0 : 2.8;

      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#fff8ec',
        subColor: ev.subColor || '#b7bcc2',
        age: -hitDelay,
        duration: 1.25,
      });
      if (onSound) onSound('attack');
    } else if (ev.type === 'projectile') {
      const isArrow = Boolean(ev.arrow) || ev.weaponType === 'bow';
      maxLockMs = Math.max(maxLockMs, isArrow ? 840 : 880);
      if (isArrow) {
        triggerShootPose(anim, battle, ev.casterId, ev.from, ev.to, ev.color || '#ffe078', 0.8);
      } else {
        triggerCastPose(anim, battle, ev.casterId, ev.from, ev.to, ev.color || '#b77af7', 0.8);
      }
      anim.effects.push({
        type: 'projectile',
        casterId: ev.casterId || null,
        weaponType: ev.weaponType || null,
        from: ev.from,
        to: ev.to,
        arrow: isArrow,
        isSkill: Boolean(ev.isSkill),
        color: ev.color || '#ffe896',
        age: -0.34,
        duration: isArrow ? 0.26 : 0.3,
      });
    } else if (ev.type === 'beam') {
      maxLockMs = Math.max(maxLockMs, 860);
      triggerCastPose(anim, battle, ev.casterId, ev.from, ev.to, ev.color || '#ffe078', 0.8);
      anim.effects.push({
        type: 'beam',
        casterId: ev.casterId || null,
        weaponType: ev.weaponType || null,
        from: ev.from,
        hexes: ev.hexes || [ev.to],
        color: ev.color || '#ffe078',
        age: -0.34,
        duration: 0.4,
      });
    } else if (ev.type === 'splash') {
      maxLockMs = Math.max(maxLockMs, 900);
      triggerCastPose(anim, battle, ev.casterId, ev.from, ev.to, ev.color || '#ff9e5c', 0.8);
      anim.effects.push({
        type: 'projectile',
        casterId: ev.casterId || null,
        weaponType: ev.weaponType || null,
        from: ev.from,
        to: ev.to,
        arrow: false,
        color: ev.color || '#ff9e5c',
        age: -0.34,
        duration: 0.26,
      });
      anim.effects.push({
        type: 'splash',
        q: ev.to.q,
        r: ev.to.r,
        color: ev.color || '#ff9e5c',
        age: -0.58,
        duration: 0.48,
      });
    } else if (ev.type === 'ranged_hit') {
      const shooter = findBattleUnit(battle, ev.attackerId);
      const isArrow =
        shooter?.attackMode === 'ranged' ||
        shooter?.mainHand?.weaponType === 'bow';
      const hitDelay = isArrow ? 0.56 : 0.6;
      maxLockMs = Math.max(maxLockMs, ev.targetDead ? hitDelay * 1000 + 960 : hitDelay * 1000 + 420);
      const facing = ev.from && ev.to ? (ev.to.q < ev.from.q ? -1 : 1) : 1;
      if (ev.targetId) {
        if (ev.targetDead) {
          queueCorpseDeath(anim, battle, ev.targetId, ev.to, -facing, hitDelay);
        } else {
          anim.unitVisuals.set(ev.targetId, {
            q: ev.to.q,
            r: ev.to.r,
            offsetX: 0,
            lift: 0,
            scaleX: 1,
            scaleY: 1,
            tilt: 0,
            facing: -facing,
            hitFlash: 0,
            darken: 0,
            flashDelay: hitDelay,
            flashDur: 0.1, // ровно 1 кадр на 10 FPS!
            recoilDir: facing,
            mode: 'hit',
            pose: 'idle',
            animState: 'hit',
            animPhase: 0,
            hitAge: 0,
            hitDur: 0.34,
            castGlow: 0,
            castColor: null,
            trail: null,
          });
        }
      }
      spawnBurstSparks(anim, ev.to.q, ev.to.r, ev.color || '#ffe896', isArrow ? 11 : 12, hitDelay, facing);
      anim.shakeTime = ev.targetDead ? 0.28 : 0.16;
      anim.shakeMag = ev.targetDead ? 4.8 : 2.8;
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        subText: ev.subText || null,
        color: ev.color || '#ffe896',
        subColor: ev.subColor || '#b7bcc2',
        age: -hitDelay,
        duration: 1.25,
      });
      if (onSound) onSound('attack');
    } else if (ev.type === 'aura_tick') {
      maxLockMs = Math.max(maxLockMs, 440);
      anim.effects.push({
        type: 'buffRing',
        q: ev.to.q,
        r: ev.to.r,
        color: ev.color || '#ff944d',
        age: 0,
        duration: 0.5,
      });
      if (ev.targetId) {
        anim.unitVisuals.set(ev.targetId, {
          q: ev.to.q,
          r: ev.to.r,
          offsetX: 0,
          lift: 0,
          scaleX: 1,
          scaleY: 1,
          tilt: 0,
          hitFlash: 0,
          darken: 0,
          flashDelay: 0.05,
          flashDur: 0.1,
          recoilDir: 0,
          mode: 'hit',
          pose: 'idle',
          animState: 'hit',
          animPhase: 0,
          hitAge: 0,
          hitDur: 0.3,
          castGlow: 0,
          castColor: null,
          trail: null,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: ev.color || '#ff944d',
        age: 0,
        duration: 1.15,
      });
      if (onSound) onSound('debuff');
    } else if (ev.type === 'heal') {
      maxLockMs = Math.max(maxLockMs, 880);
      triggerCastPose(anim, battle, ev.casterId, ev.from, ev.to, '#6ef2a6', 0.8);
      anim.effects.push({
        type: 'healPillar',
        q: ev.to.q,
        r: ev.to.r,
        color: '#6ef2a6',
        age: -0.32,
        duration: 0.64,
      });
      anim.effects.push({
        type: 'healRing',
        q: ev.to.q,
        r: ev.to.r,
        age: -0.32,
        duration: 0.68,
      });
      for (let i = 0; i < 14; i++) {
        anim.effects.push({
          type: 'particle',
          q: ev.to.q,
          r: ev.to.r,
          ox: (Math.random() - 0.5) * 38,
          oy: 8 + Math.random() * 8,
          vy: -34 - Math.random() * 34,
          size: 2.8 + Math.random() * 2.8,
          color: i % 2 === 0 ? '#7bf2a6' : '#ffe88a',
          age: -0.32 - Math.random() * 0.22,
          duration: 0.72,
        });
      }
      if (ev.from && ev.to && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: '#7ef0a6',
          age: -0.28,
          duration: 0.48,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#77f09e',
        age: -0.36,
        duration: 1.28,
      });
      if (onSound) onSound('heal');
    } else if (ev.type === 'buff' || ev.type === 'debuff') {
      maxLockMs = Math.max(maxLockMs, ev.isDefend ? 460 : 860);
      const isDebuff = ev.type === 'debuff';
      const fxColor = isDebuff ? '#cc88f5' : ev.color || '#78b8ff';
      if (ev.isDefend && ev.casterId) {
        const u = findBattleUnit(battle, ev.casterId);
        const facing = u?.team === 'enemy' ? -1 : 1;
        anim.unitVisuals.set(ev.casterId, {
          q: ev.to.q,
          r: ev.to.r,
          offsetX: 0,
          lift: 0,
          scaleX: 1,
          scaleY: 1,
          tilt: 0,
          hitFlash: 0,
          darken: 0,
          facing,
          castGlow: 0,
          castColor: fxColor,
          age: 0,
          dur: 0.44,
          mode: 'stance',
          pose: 'idle',
          animState: 'idle',
          animPhase: 0,
          trail: null,
        });
      } else if (ev.casterId) {
        triggerCastPose(anim, battle, ev.casterId, ev.from, ev.to, fxColor, 0.8);
      }

      const fxDelay = ev.isDefend ? 0 : 0.32;
      if (!ev.isDefend) {
        anim.effects.push({
          type: 'healPillar',
          q: ev.to.q,
          r: ev.to.r,
          color: fxColor,
          age: -fxDelay,
          duration: 0.56,
        });
      }
      anim.effects.push({
        type: 'buffRing',
        q: ev.to.q,
        r: ev.to.r,
        color: fxColor,
        age: -fxDelay,
        duration: 0.68,
      });
      if (ev.from && (ev.from.q !== ev.to.q || ev.from.r !== ev.to.r)) {
        anim.effects.push({
          type: 'tether',
          casterId: ev.casterId || null,
          from: ev.from,
          to: ev.to,
          color: isDebuff ? '#d295f7' : '#8ac4ff',
          age: -fxDelay + 0.04,
          duration: 0.52,
        });
      }
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: isDebuff ? '#d8a0ff' : ev.color || '#99cbff',
        age: -fxDelay,
        duration: 1.2,
      });
      if (onSound) onSound(isDebuff ? 'debuff' : 'buff');
    } else if (ev.type === 'xp_gain') {
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#8fd2ff',
        age: -0.34,
        duration: 1.25,
        extraY: -18,
      });
    } else if (ev.type === 'xp_spark') {
      anim.effects.push({
        type: 'xpSpark',
        from: ev.from,
        to: ev.to,
        age: -0.26,
        duration: 0.5,
      });
      anim.floatTexts.push({
        q: ev.to.q,
        r: ev.to.r,
        text: ev.text,
        color: '#f7d168',
        age: -0.68,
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
      const rawP = Math.min(1, v.age / v.dur);
      // Квантуем прогресс к 10 FPS для чёткого ступенчатого шага HoMM3
      const qAge = quantize(v.age);
      const qp = Math.min(1, qAge / v.dur);
      const ease = qp < 0.5 ? 2 * qp * qp : 1 - Math.pow(-2 * qp + 2, 2) / 2;
      v.q = v.fromQ + (v.toQ - v.fromQ) * ease;
      v.r = v.fromR + (v.toR - v.fromR) * ease;

      // 4-фазный цикл ходьбы на частоте 10 FPS
      const stepFrame = Math.floor(qAge * ANIM_FPS);
      v.animState = 'move';
      v.animPhase = stepFrame % 4;
      v.pose = 'idle';
      v.lift = 0;
      v.tilt = 0;
      v.scaleX = 1;
      v.scaleY = 1;
      v.offsetX = 0;

      // Пыль и след под стопами строго на фазах касания (0 и 3)
      if (stepFrame > (v.lastStepIdx ?? -1) && rawP < 0.96) {
        v.lastStepIdx = stepFrame;
        if (v.animPhase === 0 || v.animPhase === 3) {
          anim.effects.push({
            type: 'footstep',
            q: v.q,
            r: v.r,
            facing: v.facing || 1,
            side: v.animPhase === 0 ? -1 : 1,
            age: 0,
            duration: 0.72,
          });
          for (let k = 0; k < 2; k++) {
            anim.effects.push({
              type: 'dust',
              q: v.q + (Math.random() - 0.5) * 0.16,
              r: v.r + (Math.random() - 0.5) * 0.12,
              vx: -(v.facing || 1) * (10 + Math.random() * 14),
              vy: -4 - Math.random() * 10,
              size: 2.8 + Math.random() * 2.2,
              age: 0,
              duration: 0.42,
            });
          }
        }
      }

      if (!v.trail) v.trail = [];
      if (
        v.trail.length === 0 ||
        Math.hypot(v.trail[v.trail.length - 1].q - v.q, v.trail[v.trail.length - 1].r - v.r) > 0.3
      ) {
        v.trail.push({ q: v.q, r: v.r, lift: 0, age: 0 });
        if (v.trail.length > 2) v.trail.shift();
      }
      for (const tr of v.trail) tr.age += dt;

      if (rawP >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'lunge') {
      v.age += dt;
      const rawP = Math.min(1, v.age / v.dur);
      const qp = Math.min(1, quantize(v.age) / v.dur);
      // 4 чёткие дискретные фазы: 0 (стойка) -> 1 (отвод -10°) -> 2 (выпад +14°) -> 3 (возврат)
      const phase = qp < 0.16 ? 0 : qp < 0.44 ? 1 : qp < 0.76 ? 2 : 3;
      v.animState = 'attack';
      v.animPhase = phase;
      v.pose = phase === 2 || (v.isHeavyGuard && phase === 1) ? 'attack' : 'idle';

      const reach = v.isSkill ? 0.56 : 0.48;
      if (phase === 0) {
        v.q = v.fromQ;
        v.r = v.fromR;
      } else if (phase === 1) {
        v.q = v.fromQ - (v.toQ - v.fromQ) * 0.08;
        v.r = v.fromR - (v.toR - v.fromR) * 0.08;
      } else if (phase === 2) {
        v.q = v.fromQ + (v.toQ - v.fromQ) * reach;
        v.r = v.fromR + (v.toR - v.fromR) * reach;
      } else {
        v.q = v.fromQ + (v.toQ - v.fromQ) * (reach * 0.25);
        v.r = v.fromR + (v.toR - v.fromR) * (reach * 0.25);
      }
      v.lift = 0;
      v.tilt = 0;
      v.scaleX = 1;
      v.scaleY = 1;

      if (rawP >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'shoot') {
      v.age += dt;
      const rawP = Math.min(1, v.age / v.dur);
      const qp = Math.min(1, quantize(v.age) / v.dur);
      const phase = qp < 0.18 ? 0 : qp < 0.46 ? 1 : qp < 0.78 ? 2 : 3;
      v.animState = 'attack';
      v.animPhase = phase;
      v.pose = phase >= 1 && phase <= 2 ? 'attack' : 'idle';
      v.offsetX = phase === 2 ? -(v.facing || 1) * 4 : phase === 1 ? -(v.facing || 1) * 2 : 0;
      v.lift = 0;
      v.tilt = 0;
      v.scaleX = 1;
      v.scaleY = 1;

      if (rawP >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'cast') {
      v.age += dt;
      const rawP = Math.min(1, v.age / v.dur);
      const qp = Math.min(1, quantize(v.age) / v.dur);
      // 4 чёткие фазы: 0 (подъём) -> 1 (отклон назад + свечение) -> 2 (импульс вперёд) -> 3 (возврат)
      const phase = qp < 0.2 ? 0 : qp < 0.5 ? 1 : qp < 0.8 ? 2 : 3;
      v.animState = 'cast';
      v.animPhase = phase;
      v.pose = phase <= 2 ? 'cast' : 'idle';
      v.castGlow = phase === 0 ? 0.35 : phase === 1 ? 0.95 : phase === 2 ? 1.0 : 0.28;
      v.lift = 0;
      v.tilt = 0;
      v.scaleX = 1;
      v.scaleY = 1;

      if (rawP >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'stance') {
      v.age += dt;
      const rawP = Math.min(1, v.age / v.dur);
      const qp = Math.min(1, quantize(v.age) / v.dur);
      const phase = qp < 0.35 ? 1 : qp < 0.7 ? 2 : 0;
      v.animState = 'idle';
      v.animPhase = phase;
      v.pose = 'idle';
      v.castGlow = rawP < 0.85 ? 0.65 : 0;
      v.lift = 0;
      v.tilt = 0;
      v.scaleX = 1;
      v.scaleY = 1;
      if (rawP >= 1) anim.unitVisuals.delete(id);
    } else if (v.mode === 'hit') {
      v.hitAge = (v.hitAge || 0) + dt;
      const delay = v.flashDelay || 0;
      const hitDur = v.hitDur || 0.32;
      const totalDur = delay + hitDur;
      if (v.hitAge < delay) {
        v.hitFlash = 0;
        v.animState = 'idle';
        v.animPhase = 0;
        v.offsetX = 0;
      } else {
        const qt = quantize(v.hitAge - delay);
        const step = Math.floor(qt * ANIM_FPS); // 10 FPS: ровно 1 кадр = 0.1 с
        // 3 дискретные фазы: 0 (отклон -12°, сдвиг 4 px, белая засветка на 1 кадр!) -> 1 -> 2
        v.animState = 'hit';
        v.animPhase = Math.min(2, step);
        v.hitFlash = step === 0 ? 0.95 : 0;
        v.offsetX = 0; // сдвиг на 4 px выполняется внутри послойной позы hit
        v.tilt = 0;
        v.scaleX = 1;
        v.scaleY = 1;
      }
      if (v.hitAge >= totalDur) anim.unitVisuals.delete(id);
    }
  }

  for (const c of anim.corpses) {
    c.age += dt;
    if (c.age >= 0) {
      if (!c.dustSpawned) {
        c.dustSpawned = true;
        for (let i = 0; i < 10; i++) {
          anim.effects.push({
            type: 'dust',
            q: c.q + (Math.random() - 0.5) * 0.35,
            r: c.r + (Math.random() - 0.5) * 0.25,
            vx: (Math.random() - 0.5) * 32,
            vy: -12 - Math.random() * 20,
            size: 3.5 + Math.random() * 4.2,
            age: Math.random() * 0.14,
            duration: 0.68,
          });
        }
      }
      const qp = Math.min(1, quantize(c.age) / c.dur);
      c.animPhase = qp < 0.14 ? 0 : qp < 0.28 ? 1 : qp < 0.44 ? 2 : 3;
      c.hitFlash = c.age < 0.1 ? 0.95 : 0;
      c.darken = Math.min(0.68, qp * 0.95);
      // Пауза на земле после завала, затем плавное растворение
      c.alpha = qp < 0.58 ? 1 : Math.max(0, 1 - (qp - 0.58) / 0.42);
    }
  }
  anim.corpses = anim.corpses.filter((c) => c.age < c.dur);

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
