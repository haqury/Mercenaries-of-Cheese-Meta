import {
  getActiveUnit,
  getEffectiveStats,
  getReachableForActive,
  getUnitAt,
  getUnitById,
  getValidAttackTargets,
  getValidMagicTargets,
  getValidRangedTargets,
  getValidSkillTargets,
} from '../logic/battle.js';
import { isCombatAnimating, stepCombatAnimator } from '../combat.js';
import { hexKey, pixelToHex } from '../logic/hex.js';
import {
  AURA_ELEMENTS,
  AURA_MODES,
  MAGIC_SUBTYPES,
  RANGED_MODES,
  getAuraRadius,
} from '../perks.js';
import { renderBattleCanvas } from '../render/battleRenderer.js';
import { esc } from './dom.js';

export function renderBattleView(container, app, actions) {
  const battle = app.battle;
  const active = getActiveUnit(battle);
  const animLocked = isCombatAnimating(app.combatAnimator);
  const isPlayerTurn = Boolean(active && active.team === 'ally' && !battle.finished);
  const activeStats = active ? getEffectiveStats(active, battle) : null;

  // Очередь ходов (текущий + следующие в раунде)
  const queueUnits = [];
  if (active && active.alive) queueUnits.push(active);
  for (const id of battle.queue) {
    const u = getUnitById(battle, id);
    if (u && u.alive) queueUnits.push(u);
  }

  const canSkill = Boolean(
    isPlayerTurn &&
      active.skillName &&
      active.cooldown === 0 &&
      getValidSkillTargets(battle, active).length > 0
  );

  const hasRangedPerk = Boolean(active && active.perks?.ranged?.rank > 0);
  const rangedMode = hasRangedPerk ? RANGED_MODES[active.perks.ranged.mode] || RANGED_MODES.single : null;
  const canRanged = Boolean(
    isPlayerTurn && hasRangedPerk && getValidRangedTargets(battle, active).length > 0
  );

  const hasMagicPerk = Boolean(active && active.perks?.magic?.rank > 0);
  const magicMode = hasMagicPerk ? MAGIC_SUBTYPES[active.perks.magic.mode] || MAGIC_SUBTYPES.strike : null;
  const canMagic = Boolean(
    isPlayerTurn &&
      hasMagicPerk &&
      (active.magicCooldown || 0) === 0 &&
      getValidMagicTargets(battle, active).length > 0
  );

  const hintText = !isPlayerTurn
    ? 'Ход соперника…'
    : animLocked
      ? 'Анимация хода…'
      : battle.modeAction === 'skill'
        ? `Выберите подсвеченную цель для навыка «${active.skillName}»`
        : battle.modeAction === 'ranged'
          ? rangedMode && rangedMode.id !== 'single'
            ? `Наведите на врага для предпросмотра зоны (${rangedMode.name}) и кликните`
            : 'Выберите врага в радиусе 5 гексов для выстрела'
          : battle.modeAction === 'magic'
            ? `Выберите цель для заклинания «${magicMode?.name || 'Магия'}»`
            : 'Кликните по зелёному гексу для шага или по красному врагу для атаки';

  container.innerHTML = `
    <div class="battle-layout">
      <div class="initiative-bar">
        <div class="init-round tabular">Раунд ${battle.round}</div>
        ${queueUnits
          .map(
            (u, i) => `
              <div class="init-chip ${u.team === 'ally' ? 'ally' : 'enemy'} ${i === 0 ? 'active' : ''}">
                <span class="init-chip-role">${esc(u.name)}</span>
                <span class="muted tabular">СКР ${getEffectiveStats(u, battle).spd} · ${u.hp}</span>
              </div>
            `
          )
          .join('')}
      </div>

      <div class="battle-main">
        <div class="canvas-stage">
          <canvas id="battle-canvas"></canvas>
          <div id="battle-hover-tip" class="map-hover-tip" style="display:none;"></div>
        </div>
        <aside class="battle-log-pane">
          <div class="panel-head">
            <h3 class="panel-title" style="font-size:13.5px;">Журнал боя</h3>
            <span class="muted" style="font-size:11.5px;">${battle.mode === 'pvp' ? 'PvP-тест' : 'Вылазка'}</span>
          </div>
          <div class="battle-log-list scroll-y">
            ${battle.log.map((line) => `<div class="log-entry">${esc(line)}</div>`).join('')}
          </div>
        </aside>
      </div>

      <div class="battle-bottom-bar">
        <div class="battle-unit-brief">
          <div class="battle-unit-title">
            ${active ? `${esc(active.name)} (${esc(active.roleName)})` : 'Бой завершён'}
          </div>
          ${
            active && activeStats
              ? `<div class="battle-unit-stats tabular">
                   ОЗ ${active.hp}/${active.maxHp} · АТК ${activeStats.atk} · ЗАЩ ${activeStats.def} · СКР ${activeStats.spd}
                 </div>`
              : ''
          }
        </div>

        <div class="battle-actions">
          <button type="button" class="${battle.modeAction === 'move_attack' && isPlayerTurn ? 'btn-active' : ''}" data-action="mode-move" ${isPlayerTurn && !animLocked ? '' : 'disabled'}>
            Ход / Атака
          </button>
          ${
            active && active.skillName
              ? `<button type="button" class="${battle.modeAction === 'skill' ? 'btn-active' : 'btn-emerald'}" data-action="mode-skill" ${canSkill && !animLocked ? '' : 'disabled'} title="${esc(active.skillDesc || '')}">
                   ${esc(active.skillName)}${active.cooldown > 0 ? ` (${active.cooldown})` : ''}
                 </button>`
              : ''
          }
          ${
            hasRangedPerk
              ? `<button type="button" class="${battle.modeAction === 'ranged' ? 'btn-active' : ''}" data-action="mode-ranged" ${canRanged && !animLocked ? '' : 'disabled'} title="${esc(rangedMode?.desc || '')}">
                   Выстрел: ${esc(rangedMode?.name || '')}
                 </button>`
              : ''
          }
          ${
            hasMagicPerk
              ? `<button type="button" class="${battle.modeAction === 'magic' ? 'btn-active' : ''}" data-action="mode-magic" ${canMagic && !animLocked ? '' : 'disabled'} title="${esc(magicMode?.desc || '')}">
                   Магия: ${esc(magicMode?.name || '')}${(active.magicCooldown || 0) > 0 ? ` (${active.magicCooldown})` : ''}
                 </button>`
              : ''
          }
          <button type="button" data-action="defend" ${isPlayerTurn && !animLocked ? '' : 'disabled'}>
            Оборона
          </button>
        </div>

        <div class="battle-hint">${esc(hintText)}</div>
      </div>
    </div>
  `;

  container.querySelector('[data-action="mode-move"]')?.addEventListener('click', () => actions.setBattleMode('move_attack'));
  container.querySelector('[data-action="mode-skill"]')?.addEventListener('click', () => actions.setBattleMode('skill'));
  container.querySelector('[data-action="mode-ranged"]')?.addEventListener('click', () => actions.setBattleMode('ranged'));
  container.querySelector('[data-action="mode-magic"]')?.addEventListener('click', () => actions.setBattleMode('magic'));
  container.querySelector('[data-action="defend"]')?.addEventListener('click', () => actions.battleDefend());

  const canvas = container.querySelector('#battle-canvas');
  const tipEl = container.querySelector('#battle-hover-tip');
  const ctx = canvas.getContext('2d');
  let rafId = null;
  let lastMetrics = null;
  let lastTs = performance.now();

  const resize = () => {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.max(320, Math.floor(rect.width * dpr));
    canvas.height = Math.max(240, Math.floor(rect.height * dpr));
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);

  const onMove = (e) => {
    if (!lastMetrics) return;
    const rect = canvas.getBoundingClientRect();
    const hex = pixelToHex(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    battle.hoverHex = hex;
    if (!tipEl) return;
    if (!hex) {
      tipEl.style.display = 'none';
      return;
    }
    const unit = getUnitAt(battle, hex.q, hex.r);
    if (!unit) {
      tipEl.style.display = 'none';
      return;
    }
    const st = getEffectiveStats(unit, battle);
    const buffs = unit.buffs.map((b) => `${b.label} (${b.turns})`).join(', ');
    const debuffs = unit.debuffs.map((d) => `${d.label} (${d.turns})`).join(', ');
    let auraInfo = '';
    if (unit.perks?.aura?.rank > 0) {
      const am = AURA_MODES[unit.perks.aura.mode];
      const rad = getAuraRadius(unit.perks.aura);
      const el =
        unit.perks.aura.mode === 'damage'
          ? ` (${AURA_ELEMENTS[unit.perks.aura.element]?.name || ''})`
          : '';
      auraInfo = ` · Аура: ${am?.name || ''}${el} R${rad}`;
    }
    tipEl.style.display = 'block';
    tipEl.textContent = `${unit.name} · ОЗ ${unit.hp}/${unit.maxHp} · АТК ${st.atk} · ЗАЩ ${st.def} · СКР ${st.spd}${buffs ? ` · Баф: ${buffs}` : ''}${debuffs ? ` · Дебаф: ${debuffs}` : ''}${auraInfo}`;
  };

  const onClick = (e) => {
    if (!isPlayerTurn || !lastMetrics || isCombatAnimating(app.combatAnimator)) return;
    const rect = canvas.getBoundingClientRect();
    const hex = pixelToHex(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    if (!hex) return;

    const unit = getUnitAt(battle, hex.q, hex.r);
    if (battle.modeAction === 'skill') {
      if (unit && getValidSkillTargets(battle, active).some((t) => t.id === unit.id)) {
        actions.battleUseSkill(unit.id);
      }
      return;
    }

    if (battle.modeAction === 'ranged') {
      if (unit && getValidRangedTargets(battle, active).some((t) => t.id === unit.id)) {
        actions.battleRanged(unit.id);
      }
      return;
    }

    if (battle.modeAction === 'magic') {
      if (unit && getValidMagicTargets(battle, active).some((t) => t.id === unit.id)) {
        actions.battleMagic(unit.id);
      }
      return;
    }

    if (unit && unit.team !== active.team) {
      if (getValidAttackTargets(battle, active).some((t) => t.id === unit.id)) {
        actions.battleAttack(unit.id);
      }
      return;
    }

    if (!unit && getReachableForActive(battle).has(hexKey(hex.q, hex.r))) {
      actions.battleMove(hex.q, hex.r);
    }
  };

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('click', onClick);

  const frame = (ts) => {
    const dt = Math.min(0.06, (ts - lastTs) / 1000);
    lastTs = ts;
    stepCombatAnimator(app.combatAnimator, dt);

    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    lastMetrics = renderBattleCanvas(
      ctx,
      rect.width,
      rect.height,
      battle,
      app.combatAnimator,
      ts / 1000,
      isCombatAnimating(app.combatAnimator)
    );
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    window.removeEventListener('resize', resize);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('click', onClick);
  };
}
