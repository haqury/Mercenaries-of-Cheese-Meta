import { BELT_SIZE, ELEMENTS, ELEMENT_IDS, getCreatureTypeMeta } from '../logic/constants.js';
import {
  canCastMagicSpell,
  canUnitUseRanged,
  estimateElementalSpellOutcome,
  estimateStrikeDamage,
  getActiveUnit,
  getAliveStackCount,
  getEffectiveStats,
  getMagicMpCost,
  getRangedPenalty,
  getReachableForActive,
  getSiegeWallAt,
  getUnitAt,
  getUnitAuraUpkeep,
  getUnitById,
  getUnitHexesAt,
  getValidAttackTargets,
  getValidMagicHexes,
  getValidMagicTargets,
  getValidMeleeApproachHexes,
  getValidRangedTargets,
  getValidSiegeWallTargets,
  getValidSkillTargets,
} from '../logic/battle.js';
import { isCombatAnimating, stepCombatAnimator } from '../combat.js';
import { getHexNeighbors, hexKey, hexToPixel, pixelToHex } from '../logic/hex.js';
import {
  formatAuraEffectText,
  getAuraRadius,
  getAuraUpkeepMp,
  getHeroActiveAuras,
  getHeroExplosiveMagicSpec,
  getHeroUnlockedAuras,
  getHeroUnlockedCombatSkills,
  getHeroUnlockedRanged,
  getHeroUnlockedSpells,
} from '../perks.js';
import { renderBattleCanvas } from '../render/battleRenderer.js';
import { createScene3DOverlay } from '../threeHeroLayer.js';
import { QUICK_SPELL_SLOTS, isMagicWeapon } from '../state.js';
import { esc, renderResistsRowHtml, renderTypeBadgeHtml } from './dom.js';
import { renderConsumableIconSvg } from './gearIcons.js';

function renderSpellSigilSvg(spell) {
  const col = spell?.color || '#c79dff';
  const id = spell?.id || '';
  const mode = spell?.mode || '';
  let glyph = '<path d="M12 3l2.6 6.2L21 12l-6.4 2.8L12 21l-2.6-6.2L3 12l6.4-2.8z"/>';
  if (mode === 'summon' || id.startsWith('summon_')) {
    glyph = '<circle cx="12" cy="12" r="8" fill="none" stroke-width="2"/><path d="M12 6l3 6-3 6-3-6z"/>';
  } else if (id.startsWith('ring_')) {
    glyph = '<circle cx="12" cy="12" r="8" fill="none" stroke-width="2.2"/><circle cx="12" cy="12" r="3" fill="none" stroke-width="1.6"/>';
  } else if (id.startsWith('storm_')) {
    glyph = '<path d="M4 9c2-2 5-2 7 0s5 2 9 0M3 14c2-2 5-2 7 0s5 2 11 0M6 18l3-3m5 3l3-3" fill="none" stroke-width="2" stroke-linecap="round"/>';
  } else if (spell?.element === 'fire' || id.includes('fire')) {
    glyph = '<path d="M12 3c2 3.5 5 6 5 10a5 5 0 0 1-10 0c0-2.5 1.5-4.8 3-6.5.2 1.8 1.2 2.5 2 2.5-.4-2.2-.2-4.2 0-6z"/>';
  } else if (spell?.element === 'water' || id.includes('water')) {
    glyph = '<path d="M12 3s6 6.8 6 11a6 6 0 0 1-12 0c0-4.2 6-11 6-11z"/>';
  } else if (spell?.element === 'earth' || id.includes('earth')) {
    glyph = '<path d="M12 3l8 15H4L12 3zm0 5l-4 7h8l-4-7z"/>';
  } else if (spell?.element === 'air' || id.includes('air')) {
    glyph = '<path d="M3 10h11a3 3 0 1 0-3-3M3 15h14a3 3 0 1 1-3 3" fill="none" stroke-width="2" stroke-linecap="round"/>';
  } else if (spell?.element === 'light' || id.includes('light')) {
    glyph = '<circle cx="12" cy="12" r="4"/><path d="M12 2v3m0 14v3M2 12h3m14 0h3M4.9 4.9l2.1 2.1m10 10l2.1 2.1M19.1 4.9L17 7M7 17l-2.1 2.1" stroke-width="1.8" stroke-linecap="round"/>';
  } else if (spell?.element === 'dark' || id.includes('dark')) {
    glyph = '<path d="M19 14.5A7.5 7.5 0 0 1 9.5 5 8 8 0 1 0 19 14.5z"/>';
  } else if (id.includes('heal') || id.includes('regen')) {
    glyph = '<path d="M10 4h4v6h6v4h-6v6h-4v-6H4v-4h6z"/>';
  } else if (id.includes('shield') || id.includes('ward') || id.includes('armor')) {
    glyph = '<path d="M12 3l8 3v6c0 4.5-3.2 7.8-8 9-4.8-1.2-8-4.5-8-9V6z"/>';
  }
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="${esc(col)}" stroke="${esc(col)}" stroke-linejoin="round">${glyph}</svg>`;
}

function renderAbilitySigilSvg(kind, color = '#7ee0a8') {
  let glyph = '<path d="M14.5 3.5l6 6L9 21H3v-6L14.5 3.5z" fill="none" stroke-width="2"/><path d="M12.5 5.5l6 6" stroke-width="1.8"/>';
  if (kind === 'ranged') {
    glyph = '<path d="M5 19L19 5M13 5h6v6" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 11c2-5 5-7 9-7" fill="none" stroke-width="1.8" stroke-linecap="round"/>';
  } else if (kind === 'aura') {
    glyph = '<circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="8.5" fill="none" stroke-width="1.6" stroke-dasharray="3 2.5"/>';
  }
  return `<svg viewBox="0 0 24 24" width="20" height="20" fill="${esc(color)}" stroke="${esc(color)}" stroke-linejoin="round">${glyph}</svg>`;
}

function renderInspectCardHtml(battle, inspected, active) {
  if (!inspected) return '';
  const st = getEffectiveStats(inspected, battle);
  const auras = inspected.auraSuspended ? [] : getHeroActiveAuras(inspected);
  const buffs = inspected.buffs || [];
  const debuffs = inspected.debuffs || [];

  let dealHtml = '';
  let recvHtml = '';
  if (active && active.id !== inspected.id && inspected.team !== active.team) {
    const activeStance = battle.attackStance || 'melee';
    const activeUseRanged = activeStance === 'ranged' && canUnitUseRanged(active);
    const activeUseMagic = isMagicWeapon(active.mainHand?.weaponType) && activeUseRanged;
    const outDmg = estimateStrikeDamage(battle, active, inspected, {
      isRanged: activeUseRanged,
      useMagic: activeUseMagic,
    });
    const outPen = outDmg.penalty?.label ? ` <span class="muted">(${esc(outPenLabel(outDmg.penalty))})</span>` : '';
    dealHtml = `<div class="inspect-dmg-row"><span>Ваш удар (${activeUseRanged ? 'дальн.' : 'ближн.'}):</span><strong class="emerald tabular">~${outDmg.final}</strong>${outPen}</div>`;

    const enemyRanged = canUnitUseRanged(inspected);
    const enemyMagic = isMagicWeapon(inspected.mainHand?.weaponType) && enemyRanged;
    const inDmg = estimateStrikeDamage(battle, inspected, active, {
      isRanged: enemyRanged,
      useMagic: enemyMagic,
    });
    const inPen = inDmg.penalty?.label ? ` <span class="muted">(${esc(outPenLabel(inDmg.penalty))})</span>` : '';
    recvHtml = `<div class="inspect-dmg-row"><span>Удар врага (${enemyRanged ? 'дальн.' : 'ближн.'}):</span><strong class="crimson tabular">~${inDmg.final}</strong>${inPen}</div>`;
  }

  const isStacked = (inspected.unitKind === 'support' || inspected.isStack) && inspected.unitHp > 0;
  const stackNum = isStacked ? getAliveStackCount(inspected) : 0;
  return `
    <div class="battle-inspect-card" role="dialog" aria-label="Характеристики юнита">
      <div class="inspect-head">
        <div>
          <div class="inspect-title">${esc(inspected.name)}${stackNum > 0 ? ` <span class="gold">×${stackNum}</span>` : ''}</div>
          <div class="inspect-sub" style="display:flex;align-items:center;gap:5px;flex-wrap:wrap;">
            <span>${esc(inspected.roleName)} · ур. ${inspected.level} ·</span>
            ${renderTypeBadgeHtml(getCreatureTypeMeta(inspected.creatureType || inspected))}
            <span>· <span class="${inspected.team === 'ally' ? 'emerald' : 'crimson'}">${inspected.team === 'ally' ? 'Союзник' : 'Враг'}</span></span>
          </div>
        </div>
        <button type="button" class="btn-xs inspect-close" data-action="close-inspect" title="Закрыть (Esc)">✕</button>
      </div>
      <div class="inspect-hp-row tabular">
        <span>ОЗ <strong>${inspected.hp}/${inspected.maxHp}</strong>${isStacked ? ` <span class="muted">(${inspected.unitHp}/ед.)</span>` : ''}</span>
        ${(inspected.maxMp || 0) > 0 ? `<span class="sapphire">MP <strong>${inspected.mp}/${inspected.maxMp}</strong></span>` : ''}
      </div>
      <div class="inspect-stats-grid tabular">
        <div><span>АТК</span><strong>${st.atk}</strong></div>
        <div><span>СТР</span><strong>${st.ranged ?? st.atk}</strong></div>
        <div><span>ЗАЩ</span><strong>${st.def}</strong></div>
        <div><span>МАГ</span><strong>${st.mag}</strong></div>
        <div><span>СКР</span><strong>${st.spd}</strong></div>
        <div><span>ХОД</span><strong>${inspected.moveRange || 4}</strong></div>
        <div><span>ДАЛЬН</span><strong>${canUnitUseRanged(inspected) ? Math.max(inspected.range || 1, inspected.rangedRange || 12) : 1}</strong></div>
        <div><span>АТАКА</span><strong>${canUnitUseRanged(inspected) ? 'Д/Б' : 'Ближ.'}</strong></div>
      </div>
      <div class="inspect-auras">
        ${renderResistsRowHtml(inspected.resists)}
      </div>
      ${dealHtml || recvHtml ? `<div class="inspect-dmg-box">${dealHtml}${recvHtml}</div>` : ''}
      ${
        buffs.length || debuffs.length
          ? `<div class="inspect-status-box">
               ${buffs.map((b) => `<span class="inspect-tag buff">${esc(b.label)} (${b.turns})</span>`).join('')}
               ${debuffs.map((d) => `<span class="inspect-tag debuff">${esc(d.label)} (${d.turns})</span>`).join('')}
             </div>`
          : ''
      }
      ${
        auras.length || (inspected.unitKind === 'support' && inspected.skillType === 'passive_aura')
          ? `<div class="inspect-auras">
               <span class="muted">Ауры:</span> ${
                 auras.length
                   ? auras.map((a) => `${esc(a.name)} (R${getAuraRadius(a)})`).join(', ')
                   : `${esc(inspected.skillName || 'Аура знамени')} (R${inspected.auraRadius || 1})`
               }
             </div>`
          : ''
      }
      <div class="inspect-foot muted">ПКМ по другому юниту — переключить · Esc или ✕ — закрыть</div>
    </div>
  `;
}

function outPenLabel(penalty) {
  if (!penalty) return '';
  if (penalty.label) return penalty.label;
  return `×${Math.round((penalty.totalMult || 1) * 100)}%`;
}

export function renderBattleView(container, app, actions) {
  const battle = app.battle;
  const active = getActiveUnit(battle);
  const animLocked = isCombatAnimating(app.combatAnimator);
  const isHotseat = Boolean(battle.hotseat);
  const isPlayerTurn = Boolean(active && !battle.finished && (isHotseat || active.team === 'ally'));
  const activeStats = active ? getEffectiveStats(active, battle) : null;
  const opts = app.battleOptions || { showGrid: true, showMoveOnHover: true, speed: 1 };
  const battleSpeed = Number(opts.speed || app.combatAnimator?.speed || 1);
  const stance = battle.attackStance || 'melee';
  const activeCanRanged = Boolean(active && canUnitUseRanged(active));

  // Очередь ходов (текущий + следующие в раунде + отложенные «Подождать»)
  const queueUnits = [];
  if (active && active.alive) queueUnits.push(active);
  for (const id of battle.queue) {
    const u = getUnitById(battle, id);
    if (u && u.alive) queueUnits.push(u);
  }
  for (const id of battle.waitQueue || []) {
    const u = getUnitById(battle, id);
    if (u && u.alive) queueUnits.push(u);
  }

  const isHeroActive = Boolean(active && active.unitKind === 'hero' && (isHotseat || active.team === 'ally'));
  const isSupportActive = Boolean(active && active.unitKind === 'support' && (isHotseat || active.team === 'ally'));
  const isPlayerUnit = Boolean(active && !battle.finished && (isHotseat || active.team === 'ally'));
  const unlockedCombatSkills = isHeroActive ? getHeroUnlockedCombatSkills(active) : [];
  const activeCombatSkill =
    unlockedCombatSkills.find((s) => s.id === battle.activeCombatSkillId) || unlockedCombatSkills[0] || null;
  const hasSupportSkill = Boolean(isSupportActive && active.skillName);
  const hasSupportPassiveAura = Boolean(isSupportActive && active.skillType === 'passive_aura');
  const canSupportSkill = Boolean(
    isPlayerTurn &&
      isSupportActive &&
      active.skillName &&
      active.cooldown === 0 &&
      getValidSkillTargets(battle, active).length > 0
  );

  const unlockedRanged = active ? getHeroUnlockedRanged(active) : [];
  const selectedRanged =
    unlockedRanged.find((r) => r.id === battle.activeRangedMode) || unlockedRanged[0] || null;

  const unlockedSpells = active ? getHeroUnlockedSpells(active) : [];
  const spellMap = new Map(unlockedSpells.map((s) => [s.id, s]));
  const selectedSpell =
    unlockedSpells.find((s) => s.id === battle.activeSpellId) || unlockedSpells[0] || null;
  const quickSpells = isHeroActive
    ? Array.from({ length: QUICK_SPELL_SLOTS }, (_, i) => active.quickSpells?.[i] || null)
    : Array(QUICK_SPELL_SLOTS).fill(null);
  const beltSlots = isHeroActive && Array.isArray(active.belt)
    ? Array.from({ length: BELT_SIZE }, (_, i) => active.belt[i] || null)
    : Array(BELT_SIZE).fill(null);
  const unlockedAuras = isHeroActive ? getHeroUnlockedAuras(active) : [];
  const auraMap = new Map(unlockedAuras.map((a) => [a.id, a]));
  const activeAuras = isHeroActive ? getHeroActiveAuras(active) : [];
  const activeAuraIds = new Set(activeAuras.map((a) => a.id));
  const auraUpkeep = isHeroActive ? getUnitAuraUpkeep(active) : 0;
  const QUICK_AURA_PREFIX = 'aura:';
  const canFlee = Boolean(!isHotseat && battle.mode !== 'pvp' && battle.mode !== 'pvp_hotseat');
  const totalBookCount =
    unlockedSpells.length +
    unlockedCombatSkills.length +
    unlockedRanged.length +
    (hasSupportSkill || hasSupportPassiveAura ? 1 : 0);

  const inspectedUnit = app.inspectedBattleUnitId
    ? getUnitById(battle, app.inspectedBattleUnitId)
    : null;

  const activePlayerPrefix = isHotseat && active ? (active.team === 'ally' ? 'Игрок 1 · ' : 'Игрок 2 · ') : '';
  const hintText = !isPlayerTurn
    ? 'Ход соперника…'
    : animLocked
      ? 'Анимация хода…'
      : battle.modeAction === 'skill'
        ? `${activePlayerPrefix}Выберите подсвеченную цель для навыка «${(isHeroActive ? activeCombatSkill?.name : active.skillName) || 'Навык'}»`
        : battle.modeAction === 'ranged'
          ? `${activePlayerPrefix}Наведите на врага для предпросмотра зоны (${selectedRanged?.name || 'Выстрел'}) и кликните`
          : battle.modeAction === 'magic'
            ? `${activePlayerPrefix}Выберите цель для заклинания «${selectedSpell?.name || 'Магия'}»`
            : battle.modeAction === 'consumable'
              ? `${activePlayerPrefix}Кликните по любому врагу для применения свитка огня`
              : stance === 'ranged' && activeCanRanged
                ? `${activePlayerPrefix}Дальний бой: выберите врага (штраф от дистанции и укрытий) · ПКМ — осмотр юнита`
                : `${activePlayerPrefix}Ближний бой: ведите курсор вокруг врага, чтобы выбрать гекс удара · ПКМ — осмотр`;

  const spellbookCombatCards = isHeroActive
    ? unlockedCombatSkills
        .map((sk) => {
          const isSel = battle.modeAction === 'skill' && activeCombatSkill?.id === sk.id;
          const cd = active.cooldown || 0;
          const mpCost = sk.mpCost || 0;
          const canUse = Boolean(
            isPlayerTurn &&
              cd === 0 &&
              ((active.maxMp || 0) === 0 || (active.mp || 0) >= mpCost) &&
              getValidSkillTargets(battle, active, sk.id).length > 0
          );
          return `
            <div class="spellbook-card spellbook-card-static ${isSel ? 'selected' : ''}">
              <div class="spellbook-card-head">
                <span class="spellbook-sigil">${renderAbilitySigilSvg('combat', sk.color || '#7ee0a8')}</span>
                <div style="min-width:0;flex:1;">
                  <div class="spellbook-name">${esc(sk.name)} <span class="muted">ур. ${sk.rank || 1}</span></div>
                  <div class="spellbook-meta tabular">
                    ${mpCost > 0 ? `<span class="sapphire">${mpCost} MP</span>` : '<span class="emerald">0 MP</span>'}${cd > 0 ? ` · <span class="crimson">кд ${cd}</span>` : ''}
                  </div>
                </div>
              </div>
              <div class="spellbook-desc">${esc(sk.desc || '')}</div>
              <div class="spellbook-card-foot">
                <button type="button" class="btn-xs ${isSel ? 'btn-active' : 'btn-emerald'}" data-combat-skill="${esc(sk.id)}" ${canUse && !animLocked ? '' : 'disabled'}>Выбрать</button>
                <span class="muted" style="font-size:10px;">Боевой навык</span>
              </div>
            </div>
          `;
        })
        .join('')
    : hasSupportPassiveAura
      ? `
        <div class="spellbook-card spellbook-card-static">
          <div class="spellbook-card-head">
            <span class="spellbook-sigil">${renderAbilitySigilSvg('aura', '#dfb350')}</span>
            <div style="min-width:0;flex:1;">
              <div class="spellbook-name">Аура знамени <span class="gold" style="font-size:10px;">R${active.auraRadius || 1}</span></div>
              <div class="spellbook-meta"><span class="gold">Пассивная</span></div>
            </div>
          </div>
          <div class="spellbook-desc">${esc(active.skillDesc || '')}</div>
          <div class="spellbook-card-foot">
            <span class="emerald" style="font-size:10.5px;">Действует автоматически</span>
          </div>
        </div>
      `
      : hasSupportSkill
        ? `
          <div class="spellbook-card spellbook-card-static ${battle.modeAction === 'skill' ? 'selected' : ''}">
            <div class="spellbook-card-head">
              <span class="spellbook-sigil">${renderAbilitySigilSvg('combat', '#7ee0a8')}</span>
              <div style="min-width:0;flex:1;">
                <div class="spellbook-name">${esc(active.skillName)}</div>
                <div class="spellbook-meta tabular">
                  ${active.cooldown > 0 ? `<span class="crimson">кд ${active.cooldown}</span>` : '<span class="emerald">Готово</span>'}
                </div>
              </div>
            </div>
            <div class="spellbook-desc">${esc(active.skillDesc || '')}</div>
            <div class="spellbook-card-foot">
              <button type="button" class="btn-xs ${battle.modeAction === 'skill' ? 'btn-active' : 'btn-emerald'}" data-action="mode-skill" ${canSupportSkill && !animLocked ? '' : 'disabled'}>Выбрать</button>
              <span class="muted" style="font-size:10px;">Навык существа</span>
            </div>
          </div>
        `
        : '';

  const spellbookRangedCards = unlockedRanged
    .map((r) => {
      const isSel = battle.modeAction === 'ranged' && selectedRanged?.id === r.id;
      const canUse = Boolean(isPlayerTurn && getValidRangedTargets(battle, active, r.id).length > 0);
      return `
        <div class="spellbook-card spellbook-card-static ${isSel ? 'selected' : ''}">
          <div class="spellbook-card-head">
            <span class="spellbook-sigil">${renderAbilitySigilSvg('ranged', '#f0b35a')}</span>
            <div style="min-width:0;flex:1;">
              <div class="spellbook-name">${esc(r.name)} <span class="muted">ур. ${r.rank}</span></div>
              <div class="spellbook-meta"><span class="gold">Дальний бой</span></div>
            </div>
          </div>
          <div class="spellbook-desc">${esc(r.desc || '')}</div>
          <div class="spellbook-card-foot">
            <button type="button" class="btn-xs ${isSel ? 'btn-active' : 'btn-emerald'}" data-ranged-mode="${esc(r.id)}" ${canUse && !animLocked ? '' : 'disabled'}>Выбрать</button>
            <span class="muted" style="font-size:10px;">Способность стрельбы</span>
          </div>
        </div>
      `;
    })
    .join('');

  const spellbookSpellCards = unlockedSpells
    .map((sp) => {
      const cost = getMagicMpCost(sp);
      const canUse = Boolean(
        isPlayerTurn &&
          ((active.maxMp || 0) === 0 || (active.mp || 0) >= cost) &&
          canCastMagicSpell(battle, active, sp.id)
      );
      return `
        <div class="spellbook-card ${battle.modeAction === 'magic' && selectedSpell?.id === sp.id ? 'selected' : ''}" draggable="true" data-drag-spell="${esc(sp.id)}">
          <div class="spellbook-card-head">
            <span class="spellbook-sigil">${renderSpellSigilSvg(sp)}</span>
            <div style="min-width:0;flex:1;">
              <div class="spellbook-name">${esc(sp.name)} <span class="gold" style="font-size:10px;">р.${sp.tierRank || 1}</span> <span class="muted">ур. ${sp.rank}</span></div>
              <div class="spellbook-meta tabular">
                <span class="sapphire">${cost} MP</span>${sp.element && ELEMENTS[sp.element] ? ` · <span style="color:${esc(ELEMENTS[sp.element].color)}">${esc(ELEMENTS[sp.element].name)}</span>` : ''}${sp.areaRadius ? ` · <span class="muted">R${sp.areaRadius}</span>` : ''}
              </div>
            </div>
          </div>
          <div class="spellbook-desc">${esc(sp.desc || '')}</div>
          <div class="spellbook-card-foot">
            <button type="button" class="btn-xs btn-emerald" data-cast-spell="${esc(sp.id)}" ${canUse && !animLocked ? '' : 'disabled'}>Выбрать</button>
            <span class="muted" style="font-size:10px;">⇄ тяните на панель</span>
          </div>
        </div>
      `;
    })
    .join('');

  const spellbookHtml =
    app.spellbookOpen && isPlayerUnit
      ? `
      <div class="spellbook-backdrop" data-action="close-spellbook-bg">
        <div class="spellbook-modal" role="dialog" aria-label="Книга заклинаний и способностей">
          <div class="panel-head">
            <h3 class="panel-title">Книга способностей и заклинаний — ${esc(active.name)}</h3>
            <button type="button" class="btn-xs" data-action="close-spellbook">✕</button>
          </div>
          <div class="muted" style="font-size:11.5px;margin-bottom:6px;">
            Выберите способность или заклинание. Заклинания можно перетащить на быструю панель внизу.
          </div>
          <div class="spellbook-sections scroll-y">
            ${
              spellbookCombatCards
                ? `<div class="spellbook-section-title">Боевые способности</div>
                   <div class="spellbook-grid">${spellbookCombatCards}</div>`
                : ''
            }
            ${
              spellbookRangedCards
                ? `<div class="spellbook-section-title">Дальний бой</div>
                   <div class="spellbook-grid">${spellbookRangedCards}</div>`
                : ''
            }
            ${
              spellbookSpellCards
                ? `<div class="spellbook-section-title">Заклинания</div>
                   <div class="spellbook-grid">${spellbookSpellCards}</div>`
                : ''
            }
            ${
              !spellbookCombatCards && !spellbookRangedCards && !spellbookSpellCards
                ? `<div class="muted" style="padding:18px;text-align:center;">У бойца пока нет доступных способностей или заклинаний.</div>`
                : ''
            }
          </div>
        </div>
      </div>`
      : '';

  const auraPanelHtml =
    app.auraPanelOpen && isHeroActive
      ? `
      <div class="spellbook-backdrop" data-action="close-aura-panel-bg">
        <div class="spellbook-modal" role="dialog" aria-label="Ауры героя">
          <div class="panel-head">
            <h3 class="panel-title">Ауры — ${esc(active.name)}</h3>
            <button type="button" class="btn-xs" data-action="close-aura-panel">✕</button>
          </div>
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:8px;font-size:11.5px;">
            <span class="tabular">
              <span class="sapphire">MP: ${active.mp || 0}/${active.maxMp || 0}</span> ·
              <span class="gold">Расход: ${auraUpkeep} MP/ход</span> ·
              <span class="muted">Не тратит ход</span>
            </span>
            <span style="display:flex;gap:6px;">
              <button type="button" class="btn-xs btn-emerald" data-action="auras-all-on" ${isPlayerTurn && !animLocked && unlockedAuras.length > 0 ? '' : 'disabled'}>Включить все</button>
              <button type="button" class="btn-xs" data-action="auras-all-off" ${isPlayerTurn && !animLocked && activeAuras.length > 0 ? '' : 'disabled'}>Выключить все</button>
            </span>
          </div>
          <div class="spellbook-grid scroll-y">
            ${
              unlockedAuras.length
                ? unlockedAuras
                    .map((au) => {
                      const isOn = activeAuraIds.has(au.id);
                      const cost = getAuraUpkeepMp(au);
                      const canEnable = isOn || (active.mp || 0) >= auraUpkeep + cost;
                      const effText = formatAuraEffectText(au, au.rank);
                      const scopeLabel = au.mode === 'buff' ? 'Союзники' : au.mode === 'debuff' ? 'Враги' : 'Враги и владелец';
                      return `
                        <div class="spellbook-card ${isOn ? 'selected' : ''}" draggable="true" data-drag-aura="${esc(au.id)}">
                          <div class="spellbook-card-head">
                            <span class="spellbook-sigil" style="border-color:${esc(au.color || '#d2b46a')};">
                              <span style="display:inline-block;width:14px;height:14px;border-radius:50%;background:${esc(au.color || '#d2b46a')};box-shadow:0 0 8px ${esc(au.color || '#d2b46a')};"></span>
                            </span>
                            <div style="min-width:0;flex:1;">
                              <div class="spellbook-name">${esc(au.name)} <span class="gold" style="font-size:10px;">р.${au.tierRank || 1}</span> <span class="muted">ур. ${au.rank}</span></div>
                              <div class="spellbook-meta tabular">
                                <span class="sapphire">${cost} MP/ход</span> · <span style="color:${esc(au.color || '#e5d8a8')}">${esc(effText)}</span> · <span class="muted">${scopeLabel}</span>
                              </div>
                            </div>
                          </div>
                          <div class="spellbook-desc">${esc(au.desc || '')}</div>
                          <div class="spellbook-card-foot">
                            <button type="button" class="btn-xs ${isOn ? 'btn-active' : 'btn-emerald'}" data-toggle-aura="${esc(au.id)}" ${isPlayerTurn && !animLocked && canEnable ? '' : 'disabled'}>
                              ${isOn ? 'Выключить' : 'Включить'}
                            </button>
                            <span class="${isOn ? 'emerald' : 'muted'}" style="font-size:10px;">${isOn ? 'Активна' : canEnable ? '⇄ на панель' : 'Мало MP'}</span>
                          </div>
                        </div>
                      `;
                    })
                    .join('')
                : `<div class="muted" style="padding:18px;text-align:center;">У героя пока нет изученных аур.</div>`
            }
          </div>
        </div>
      </div>`
      : '';

  container.innerHTML = `
    <div class="battle-layout">
      <div class="initiative-bar">
        <div class="init-round tabular">Раунд ${battle.round}</div>
        <div class="init-queue">
          ${queueUnits
            .map(
              (u, i) => `
                <div class="init-chip ${u.team === 'ally' ? 'ally' : 'enemy'} ${i === 0 ? 'active' : ''}" ${(battle.waitQueue || []).includes(u.id) ? 'style="border-style:dashed;opacity:0.86;" title="Ход отложен до конца раунда"' : ''}>
                  <span class="init-chip-role">${(battle.waitQueue || []).includes(u.id) ? '⏳ ' : ''}${esc(u.name)}</span>
                  <span class="muted tabular">СКР ${getEffectiveStats(u, battle).spd} · ${u.hp}</span>
                </div>
              `
            )
            .join('')}
        </div>
        <div class="battle-tactical-toggles">
          <div class="battle-speed-group" role="group" aria-label="Скорость боя">
            ${[1, 2, 4]
              .map(
                (sp) =>
                  `<button type="button" class="btn-xs ${battleSpeed === sp ? 'btn-active' : ''}" data-battle-speed="${sp}" title="Скорость анимации ${sp}×">${sp}×</button>`
              )
              .join('')}
          </div>
          <button type="button" class="btn-xs ${opts.showGrid ? 'btn-active' : ''}" data-toggle-opt="showGrid" title="Показать или скрыть тактическую сетку">
            Сетка
          </button>
          <button type="button" class="btn-xs ${opts.showMoveOnHover ? 'btn-active' : ''}" data-toggle-opt="showMoveOnHover" title="Показывать дальность хода при наведении на любого юнита">
            Ход
          </button>
        </div>
      </div>

      <div class="battle-main">
        <div class="canvas-stage">
          <canvas id="battle-canvas"></canvas>
          <div id="battle-hover-tip" class="map-hover-tip" style="display:none;"></div>
          ${inspectedUnit && inspectedUnit.alive ? renderInspectCardHtml(battle, inspectedUnit, active) : ''}
          ${spellbookHtml}
          ${auraPanelHtml}
        </div>
        <aside class="battle-log-pane">
          <div class="panel-head">
            <h3 class="panel-title" style="font-size:13.5px;">Журнал боя</h3>
            <span class="muted" style="font-size:11.5px;">${battle.mode === 'pvp_hotseat' ? 'Горячий стул' : battle.mode === 'pvp' ? 'PvP-тест' : battle.mode === 'raid_duel' ? 'Вылазка-дуэль' : 'Вылазка'}</span>
          </div>
          <div class="battle-log-list scroll-y">
            ${battle.log.map((line) => `<div class="log-entry">${esc(line)}</div>`).join('')}
          </div>
        </aside>
      </div>

      <div class="battle-bottom-bar">
        <div class="battle-bottom-row">
          <div class="battle-unit-brief">
            <div class="battle-unit-title" title="${
              active
                ? esc(`${active.name}${(active.unitKind === 'support' || active.isStack) && active.unitHp > 0 ? ` ×${getAliveStackCount(active)}` : ''} (${active.roleName})`)
                : 'Бой завершён'
            }">
              ${
                active
                  ? `${esc(active.name)}${(active.unitKind === 'support' || active.isStack) && active.unitHp > 0 ? ` ×${getAliveStackCount(active)}` : ''} (${esc(active.roleName)})`
                  : 'Бой завершён'
              }
            </div>
            ${
              active && activeStats
                ? `<div class="battle-unit-stats tabular">
                     ОЗ ${active.hp}/${active.maxHp}${(active.maxMp || 0) > 0 ? ` · <span class="sapphire">MP ${active.mp}/${active.maxMp}</span>` : ''} · СИЛ ${activeStats.atk} · СТР ${activeStats.ranged ?? activeStats.atk} · ЗАЩ ${activeStats.def} · СКР ${activeStats.spd}
                   </div>`
                : `<div class="battle-unit-stats">&nbsp;</div>`
            }
          </div>

          <div class="battle-actions">
            <div class="battle-stance-toggle" role="group" aria-label="Тип атаки">
              <button
                type="button"
                class="btn-xs ${battle.modeAction === 'move_attack' && stance === 'melee' && isPlayerTurn ? 'btn-active' : ''}"
                data-stance="melee"
                ${isPlayerTurn && !animLocked ? '' : 'disabled'}
                title="Ближняя атака: выберите гекс подхода вокруг врага и атакуйте за один ход"
              >
                Ближняя
              </button>
              <button
                type="button"
                class="btn-xs ${battle.modeAction === 'move_attack' && stance === 'ranged' && isPlayerTurn ? 'btn-active' : ''}"
                data-stance="ranged"
                ${isPlayerTurn && activeCanRanged && !animLocked ? '' : 'disabled'}
                title="${activeCanRanged ? 'Дальняя атака через всю карту (урон зависит от расстояния и укрытий)' : 'Текущее оружие не позволяет вести дальнюю атаку'}"
              >
                Дальняя
              </button>
            </div>
            <button
              type="button"
              class="battle-skill-sub battle-btn-fixed battle-btn-auras tabular ${app.auraPanelOpen && isHeroActive ? 'btn-active' : ''}"
              data-action="toggle-aura-panel"
              ${isHeroActive && unlockedAuras.length > 0 && !animLocked ? '' : 'disabled'}
              title="${isHeroActive && unlockedAuras.length > 0 ? `Включить или выключить ауры героя (не тратит ход; ${auraUpkeep} MP/ход)` : 'У текущего бойца нет изученных аур'}"
            >
              Ауры (${activeAuras.length}/${unlockedAuras.length})
            </button>
            <button
              type="button"
              class="battle-skill-sub battle-btn-fixed battle-btn-book tabular ${app.spellbookOpen && isPlayerUnit ? 'btn-active' : ''}"
              data-action="toggle-spellbook"
              ${isPlayerUnit && !animLocked ? '' : 'disabled'}
              title="Открыть книгу способностей и заклинаний"
            >
              Книга (${totalBookCount})
            </button>
            <button
              type="button"
              class="battle-btn-fixed battle-btn-wait"
              data-action="wait"
              ${isPlayerTurn && !animLocked && !active?.hasWaited ? '' : 'disabled'}
              title="Подождать (W): отложить ход до конца раунда (после остальных бойцов, в обратном порядке скорости)"
            >
              Подождать
            </button>
            <button
              type="button"
              class="battle-btn-fixed battle-btn-defend"
              data-action="defend"
              ${isPlayerTurn && !animLocked ? '' : 'disabled'}
            >
              Оборона
            </button>
          </div>

          <div class="battle-quick-spells ${isHeroActive ? '' : 'is-inactive'}" aria-label="Быстрая панель заклинаний и аур">
            ${quickSpells
              .map((slotVal, idx) => {
                if (isHeroActive && typeof slotVal === 'string' && slotVal.startsWith(QUICK_AURA_PREFIX)) {
                  const auId = slotVal.slice(QUICK_AURA_PREFIX.length);
                  const au = auraMap.get(auId);
                  if (au) {
                    const isOn = activeAuraIds.has(au.id);
                    const cost = getAuraUpkeepMp(au);
                    const canToggle = isPlayerTurn && (isOn || (active.mp || 0) >= auraUpkeep + cost);
                    return `
                      <button
                        type="button"
                        class="quick-spell-slot filled quick-aura-slot ${isOn ? 'aura-active' : ''}"
                        data-quick-spell-slot="${idx}"
                        data-quick-aura-id="${esc(au.id)}"
                        style="--aura-color:${esc(au.color || '#6ef0b0')};"
                        ${canToggle && !animLocked ? '' : 'disabled'}
                        title="${esc(`${au.name} (${cost} MP/ход · ${isOn ? 'включена' : 'выключена'}) · клавиша ${idx + 1} · ПКМ очистить слот`)}"
                      >
                        <span class="qs-key tabular">${idx + 1}</span>
                        ${renderAbilitySigilSvg('aura', au.color || '#d2b46a')}
                        <span class="qs-cost tabular">${cost}/х</span>
                      </button>
                    `;
                  }
                }
                const sp = isHeroActive && slotVal ? spellMap.get(slotVal) : null;
                if (!sp) {
                  return `<div class="quick-spell-slot empty" data-quick-spell-slot="${idx}" title="${isHeroActive ? 'Перетащите сюда заклинание или ауру' : 'Доступно только герою'}"><span>${idx + 1}</span></div>`;
                }
                const cost = getMagicMpCost(sp);
                const isSel = battle.modeAction === 'magic' && selectedSpell?.id === sp.id;
                const canUse = Boolean(
                  isPlayerTurn &&
                    ((active.maxMp || 0) === 0 || (active.mp || 0) >= cost) &&
                    canCastMagicSpell(battle, active, sp.id)
                );
                return `
                  <button
                    type="button"
                    class="quick-spell-slot filled ${isSel ? 'selected' : ''}"
                    data-quick-spell-slot="${idx}"
                    data-quick-spell-id="${esc(sp.id)}"
                    ${canUse && !animLocked ? '' : 'disabled'}
                    title="${esc(`${sp.name} (${cost} MP) · клавиша ${idx + 1} · ПКМ очистить слот`)}"
                  >
                    <span class="qs-key tabular">${idx + 1}</span>
                    ${renderSpellSigilSvg(sp)}
                    <span class="qs-cost tabular">${cost}</span>
                  </button>
                `;
              })
              .join('')}
          </div>

          <div class="battle-belt ${isHeroActive ? '' : 'is-inactive'}" aria-label="Пояс расходников">
            ${beltSlots
              .map((item, idx) =>
                isHeroActive && item
                  ? `<button type="button" class="battle-belt-btn" data-use-belt="${idx}" ${isPlayerTurn && !animLocked ? '' : 'disabled'} title="${esc(item.name + ' — ' + (item.desc || ''))}">
                       ${renderConsumableIconSvg(item)}
                     </button>`
                  : `<span class="battle-belt-btn empty" title="${isHeroActive ? 'Пустая ячейка пояса' : 'Доступно только герою'}"></span>`
              )
              .join('')}
          </div>

          <button
            type="button"
            class="btn-danger battle-btn-fixed battle-btn-flee"
            data-action="flee"
            ${canFlee && isPlayerTurn && !animLocked ? '' : 'disabled'}
            title="${canFlee ? 'Сбежать с поля боя: все существа погибнут, живые герои укроются в лазарете замка' : 'Побег недоступен в PvP'}"
          >
            Сбежать
          </button>
        </div>

        <div class="battle-hint" title="${esc(hintText)}">${esc(hintText)}</div>
      </div>
    </div>
  `;

  container.querySelectorAll('[data-toggle-opt]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleBattleOption(btn.getAttribute('data-toggle-opt')));
  });
  container.querySelectorAll('[data-battle-speed]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setBattleSpeed(Number(btn.getAttribute('data-battle-speed'))));
  });
  container.querySelectorAll('[data-stance]').forEach((btn) => {
    const stVal = btn.getAttribute('data-stance');
    btn.addEventListener('click', () => actions.setBattleStance(stVal));
    btn.addEventListener('mouseenter', () => {
      battle.hoverStancePreview = stVal;
    });
    btn.addEventListener('mouseleave', () => {
      if (battle.hoverStancePreview === stVal) battle.hoverStancePreview = null;
    });
    btn.addEventListener('focus', () => {
      battle.hoverStancePreview = stVal;
    });
    btn.addEventListener('blur', () => {
      if (battle.hoverStancePreview === stVal) battle.hoverStancePreview = null;
    });
  });
  container.querySelector('[data-action="mode-skill"]')?.addEventListener('click', () => {
    actions.toggleSpellbook(false);
    actions.setBattleMode('skill');
  });
  container.querySelectorAll('[data-combat-skill]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const skId = btn.getAttribute('data-combat-skill');
      actions.toggleSpellbook(false);
      actions.setBattleMode('skill', { skillId: skId });
    });
  });
  container.querySelectorAll('[data-ranged-mode]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const rMode = btn.getAttribute('data-ranged-mode');
      actions.toggleSpellbook(false);
      actions.setBattleMode('ranged', { rangedMode: rMode });
    });
  });
  container.querySelector('[data-action="toggle-spellbook"]')?.addEventListener('click', () => actions.toggleSpellbook());
  container.querySelector('[data-action="close-spellbook"]')?.addEventListener('click', () => actions.toggleSpellbook(false));
  container.querySelector('[data-action="close-spellbook-bg"]')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) actions.toggleSpellbook(false);
  });
  container.querySelector('[data-action="toggle-aura-panel"]')?.addEventListener('click', () => actions.toggleAuraPanel());
  container.querySelector('[data-action="close-aura-panel"]')?.addEventListener('click', () => actions.toggleAuraPanel(false));
  container.querySelector('[data-action="close-aura-panel-bg"]')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) actions.toggleAuraPanel(false);
  });
  container.querySelector('[data-action="auras-all-on"]')?.addEventListener('click', () => actions.setAllBattleAuras(true));
  container.querySelector('[data-action="auras-all-off"]')?.addEventListener('click', () => actions.setAllBattleAuras(false));
  container.querySelectorAll('[data-toggle-aura]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleBattleAura(btn.getAttribute('data-toggle-aura')));
  });
  container.querySelector('[data-action="close-inspect"]')?.addEventListener('click', () => actions.inspectBattleUnit(null));
  container.querySelector('[data-action="wait"]')?.addEventListener('click', () => actions.battleWait());
  container.querySelector('[data-action="defend"]')?.addEventListener('click', () => actions.battleDefend());
  container.querySelector('[data-action="flee"]')?.addEventListener('click', () => actions.battleFlee());
  container.querySelectorAll('[data-use-belt]').forEach((btn) => {
    btn.addEventListener('click', () => actions.battleUseConsumable(Number(btn.getAttribute('data-use-belt'))));
  });

  // Заклинания в книге и ауры: drag-and-drop и прямой выбор
  container.querySelectorAll('[data-drag-spell]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      const spId = card.getAttribute('data-drag-spell');
      if (spId && e.dataTransfer) {
        e.dataTransfer.setData('text/plain', spId);
        e.dataTransfer.effectAllowed = 'copy';
      }
    });
  });
  container.querySelectorAll('[data-drag-aura]').forEach((card) => {
    card.addEventListener('dragstart', (e) => {
      const auId = card.getAttribute('data-drag-aura');
      if (auId && e.dataTransfer) {
        e.dataTransfer.setData('text/plain', `${QUICK_AURA_PREFIX}${auId}`);
        e.dataTransfer.effectAllowed = 'copy';
      }
    });
  });
  container.querySelectorAll('[data-cast-spell]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const spId = btn.getAttribute('data-cast-spell');
      actions.toggleSpellbook(false);
      actions.setBattleMode('magic', { spellId: spId });
    });
  });

  // Быстрая панель заклинаний и аур: drop, click, right-click clear
  container.querySelectorAll('[data-quick-spell-slot]').forEach((slotEl) => {
    const slotIdx = Number(slotEl.getAttribute('data-quick-spell-slot'));
    slotEl.addEventListener('dragover', (e) => {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
      slotEl.classList.add('drag-over');
    });
    slotEl.addEventListener('dragleave', () => {
      slotEl.classList.remove('drag-over');
    });
    slotEl.addEventListener('drop', (e) => {
      e.preventDefault();
      slotEl.classList.remove('drag-over');
      const rawVal = e.dataTransfer?.getData('text/plain');
      if (!rawVal || !isHeroActive || !active.sourceHeroId) return;
      const isValidAura = rawVal.startsWith(QUICK_AURA_PREFIX) && auraMap.has(rawVal.slice(QUICK_AURA_PREFIX.length));
      const isValidSpell = !rawVal.startsWith(QUICK_AURA_PREFIX) && spellMap.has(rawVal);
      if (isValidAura || isValidSpell) {
        actions.assignQuickSpell(active.sourceHeroId, slotIdx, rawVal);
      }
    });
    const spId = slotEl.getAttribute('data-quick-spell-id');
    const auId = slotEl.getAttribute('data-quick-aura-id');
    if (spId) {
      slotEl.addEventListener('click', () => {
        actions.toggleSpellbook(false);
        actions.setBattleMode('magic', { spellId: spId });
      });
    } else if (auId) {
      slotEl.addEventListener('click', () => {
        actions.toggleBattleAura(auId);
      });
    }
    if (spId || auId) {
      slotEl.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (isHeroActive && active.sourceHeroId) {
          actions.clearQuickSpell(active.sourceHeroId, slotIdx);
        }
      });
    }
  });

  const onKeyDown = (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA' || e.target.tagName === 'SELECT')) return;
    if (e.key === 'Escape') {
      if (app.auraPanelOpen) actions.toggleAuraPanel(false);
      else if (app.spellbookOpen) actions.toggleSpellbook(false);
      else if (app.inspectedBattleUnitId) actions.inspectBattleUnit(null);
    } else if (e.key === 'w' || e.key === 'W' || e.key === 'ц' || e.key === 'Ц') {
      if (isPlayerTurn && !animLocked && !active?.hasWaited) {
        actions.battleWait();
      }
    } else if (/^[1-6]$/.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) {
      if (!isPlayerTurn || animLocked || !isHeroActive) return;
      const idx = Number(e.key) - 1;
      const slotVal = quickSpells[idx];
      if (!slotVal) return;
      if (slotVal.startsWith(QUICK_AURA_PREFIX)) {
        const auId = slotVal.slice(QUICK_AURA_PREFIX.length);
        const au = auraMap.get(auId);
        if (!au) return;
        const isOn = activeAuraIds.has(au.id);
        const cost = getAuraUpkeepMp(au);
        if (isOn || (active.mp || 0) >= auraUpkeep + cost) {
          e.preventDefault();
          actions.toggleBattleAura(au.id);
        }
      } else {
        const sp = spellMap.get(slotVal);
        if (!sp) return;
        const cost = getMagicMpCost(sp);
        const canUse = Boolean(
          ((active.maxMp || 0) === 0 || (active.mp || 0) >= cost) &&
            canCastMagicSpell(battle, active, sp.id)
        );
        if (canUse) {
          e.preventDefault();
          actions.toggleSpellbook(false);
          actions.setBattleMode('magic', { spellId: sp.id });
        }
      }
    }
  };
  window.addEventListener('keydown', onKeyDown);

  const canvas = container.querySelector('#battle-canvas');
  const tipEl = container.querySelector('#battle-hover-tip');
  const ctx = canvas.getContext('2d');
  const scene3dOverlay = createScene3DOverlay(canvas.parentElement);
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
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    const hex = pixelToHex(mx, my, lastMetrics);
    battle.hoverHex = hex;
    battle.hoverApproach = null;

    if (!tipEl) return;
    if (!hex) {
      tipEl.style.display = 'none';
      return;
    }

    const unit = getUnitAt(battle, hex.q, hex.r);
    if (!unit) {
      const wall = getSiegeWallAt(battle, hex.q, hex.r);
      if (wall && !wall.destroyed) {
        const canAtkWall =
          isPlayerTurn &&
          battle.modeAction === 'move_attack' &&
          !animLocked &&
          getValidSiegeWallTargets(battle, active, stance).some((w) => w.id === wall.id);
        tipEl.style.display = 'block';
        tipEl.style.left = `${Math.min(rect.width - 210, mx + 14)}px`;
        tipEl.style.top = `${Math.max(8, my - 10)}px`;
        tipEl.textContent = `${wall.name}: ${wall.hp}/${wall.maxHp} HP${canAtkWall ? ' · Нажмите для атаки' : ''}`;
        return;
      }
      tipEl.style.display = 'none';
      return;
    }

    let extraCombatInfo = '';
    if (isPlayerTurn && battle.modeAction === 'magic' && selectedSpell && (selectedSpell.mode === 'elemental_ray' || selectedSpell.mode === 'elemental_aoe') && !animLocked) {
      const outcome = estimateElementalSpellOutcome(battle, active, unit, selectedSpell);
      if (outcome) {
        if (outcome.immune) extraCombatInfo = ` · ${selectedSpell.name}: Иммунитет (${outcome.resist}%)`;
        else if (outcome.heal > 0) extraCombatInfo = ` · ${selectedSpell.name}: +${outcome.heal} HP (леч. ${outcome.resist}%${outcome.healBonusPct > 0 ? `, +${outcome.healBonusPct}% бонус` : ''})`;
        else extraCombatInfo = ` · ${selectedSpell.name}: -${outcome.damage} HP${outcome.resist ? ` (сопр. ${outcome.resist}%)` : ''}`;
      }
    } else if (isPlayerTurn && battle.modeAction === 'magic' && selectedSpell && (selectedSpell.mode === 'def_flat_buff' || selectedSpell.mode === 'def_pct_buff') && unit.team === active.team && !animLocked) {
      const r = Math.max(1, Number(selectedSpell.rank || 1));
      const scope = selectedSpell.isGlobalAllies || selectedSpell.target === 'all_allies'
        ? ' (всем союзникам)'
        : (selectedSpell.areaRadius || 0) > 0
          ? ` (R${selectedSpell.areaRadius})`
          : '';
      extraCombatInfo = selectedSpell.mode === 'def_flat_buff'
        ? ` · ${selectedSpell.name}: +${Math.round((selectedSpell.defFlatPerLevel || 3) * r)} ЗАЩ${scope}`
        : ` · ${selectedSpell.name}: +${Math.round((selectedSpell.defPctPerLevel || 0.05) * r * 100)}% ЗАЩ${scope}`;
    } else if (isPlayerTurn && unit.team !== active.team && !animLocked) {
      if (battle.modeAction === 'move_attack' && stance === 'melee') {
        const validAtk = getValidAttackTargets(battle, active, 'melee').some((t) => t.id === unit.id);
        if (validAtk) {
          const approaches = getValidMeleeApproachHexes(battle, active, unit);
          if (approaches.length > 0) {
            const yScale = lastMetrics.yScale || 0.72;
            const distU = (x1, y1, x2, y2) => Math.hypot(x1 - x2, (y1 - y2) / yScale);
            const targetPt = hexToPixel(hex.q, hex.r, lastMetrics);
            const targetCenterDist = distU(mx, my, targetPt.x, targetPt.y);
            const centerOfAp = (ap) => {
              const hs = getUnitHexesAt(active, ap.q, ap.r);
              let sx = 0;
              let sy = 0;
              for (const h of hs) {
                const p = hexToPixel(h.q, h.r, lastMetrics);
                sx += p.x;
                sy += p.y;
              }
              return { x: sx / hs.length, y: sy / hs.length };
            };
            const selfAp = approaches.find((ap) => ap.isSelf) || null;
            const selfHexes = selfAp ? getUnitHexesAt(active, selfAp.q, selfAp.r) : [];
            const radius = lastMetrics.radius || 30;
            const rankedNeighbors = getHexNeighbors(hex.q, hex.r)
              .map((n) => {
                const p = hexToPixel(n.q, n.r, lastMetrics);
                return { n, p, d: distU(mx, my, p.x, p.y) };
              })
              .sort((a, b) => a.d - b.d);
            const nearestIsSelf = Boolean(
              selfAp &&
                rankedNeighbors.length > 0 &&
                selfHexes.some((h) => h.q === rankedNeighbors[0].n.q && h.r === rankedNeighbors[0].n.r)
            );
            let best = approaches[0];
            let anchorHex = { q: best.q, r: best.r };

            if (selfAp && (targetCenterDist <= radius * 0.75 || nearestIsSelf)) {
              best = selfAp;
              let minD = Infinity;
              for (const h of selfHexes) {
                const p = hexToPixel(h.q, h.r, lastMetrics);
                const d = distU(p.x, p.y, targetPt.x, targetPt.y);
                if (d < minD) {
                  minD = d;
                  anchorHex = { q: h.q, r: h.r };
                }
              }
            } else {
              let matched = false;
              for (const { n, p: np } of rankedNeighbors) {
                const covering = approaches.filter((ap) =>
                  getUnitHexesAt(active, ap.q, ap.r).some((h) => h.q === n.q && h.r === n.r)
                );
                if (covering.length === 0) continue;
                const dirX = np.x - targetPt.x;
                const dirY = (np.y - targetPt.y) / yScale;
                const dirLen = Math.hypot(dirX, dirY) || 1;
                const score = (ap) => {
                  const c = centerOfAp(ap);
                  const dot = ((c.x - targetPt.x) * dirX + ((c.y - targetPt.y) / yScale) * dirY) / dirLen;
                  const headOnN = ap.q === n.q && ap.r === n.r ? 1 : 0;
                  return [dot, headOnN, ap.isSelf ? 1 : 0];
                };
                covering.sort((a, b) => {
                  const sa = score(a);
                  const sb = score(b);
                  if (Math.abs(sb[0] - sa[0]) > 1e-3) return sb[0] - sa[0];
                  if (sb[1] !== sa[1]) return sb[1] - sa[1];
                  return sb[2] - sa[2];
                });
                best = covering[0];
                anchorHex = { q: n.q, r: n.r };
                matched = true;
                break;
              }
              if (!matched) {
                let bestDist = Infinity;
                for (const ap of approaches) {
                  for (const h of getUnitHexesAt(active, ap.q, ap.r)) {
                    const p = hexToPixel(h.q, h.r, lastMetrics);
                    const d = distU(mx, my, p.x, p.y);
                    if (d < bestDist) {
                      bestDist = d;
                      best = ap;
                      anchorHex = { q: h.q, r: h.r };
                    }
                  }
                }
              }
            }
            battle.hoverApproach = {
              targetId: unit.id,
              q: best.q,
              r: best.r,
              fromQ: anchorHex.q,
              fromR: anchorHex.r,
            };
            const est = estimateStrikeDamage(battle, active, unit, { isRanged: false });
            const elTag = est.attackElement && ELEMENTS[est.attackElement] ? ` [${ELEMENTS[est.attackElement].short}]` : '';
            const dmgText = est.elemHealTotal > 0 && est.final <= 0 ? `леч. +${est.elemHealTotal}` : `~${est.final}`;
            extraCombatInfo = ` · Удар ${dmgText}${elTag}${best.isSelf ? ' (с места)' : ' (подход + удар)'}`;
          }
        }
      } else if (
        (battle.modeAction === 'move_attack' && stance === 'ranged') ||
        battle.modeAction === 'ranged'
      ) {
        const isMagicStaff = isMagicWeapon(active.mainHand?.weaponType) && battle.modeAction === 'move_attack';
        const valid =
          battle.modeAction === 'ranged'
            ? getValidRangedTargets(battle, active, selectedRanged?.id || battle.activeRangedMode).some((t) => t.id === unit.id)
            : getValidAttackTargets(battle, active, 'ranged').some((t) => t.id === unit.id);
        if (valid) {
          const est = estimateStrikeDamage(battle, active, unit, { isRanged: true, useMagic: isMagicStaff, mult: isMagicStaff ? 1.15 : 1.0 });
          const pen = isMagicStaff ? null : getRangedPenalty(battle, active, unit);
          const expSpec = isMagicStaff ? getHeroExplosiveMagicSpec(active) : null;
          const elTag = est.attackElement && ELEMENTS[est.attackElement] ? ` [${ELEMENTS[est.attackElement].short}]` : '';
          const dmgText = est.elemHealTotal > 0 && est.final <= 0 ? `леч. +${est.elemHealTotal}` : `~${est.final}`;
          const blastNote = expSpec ? ` · Взрыв R${expSpec.maxRadius} (${Math.round(expSpec.blastPctNear * 100)}%)` : '';
          extraCombatInfo = ` · ${isMagicStaff ? 'Маг. атака' : 'Выстрел'} ${dmgText}${elTag}${pen?.label ? ` [${pen.label}]` : ''}${blastNote}`;
        }
      }
    }

    const st = getEffectiveStats(unit, battle);
    const buffs = unit.buffs.map((b) => `${b.label} (${b.turns})`).join(', ');
    const debuffs = unit.debuffs.map((d) => `${d.label} (${d.turns})`).join(', ');
    const auras = getHeroActiveAuras(unit);
    const auraInfo = auras.length
      ? ` · Ауры: ${auras.map((a) => `${a.name} R${getAuraRadius(a)}`).join(', ')}`
      : '';
    tipEl.style.display = 'block';
    const unitTypeLabel = unit.creatureTypeName || getCreatureTypeMeta(unit.creatureType || unit).name;
    tipEl.textContent = `${unit.name} [${unitTypeLabel}] · ОЗ ${unit.hp}/${unit.maxHp} · АТК ${st.atk} · ЗАЩ ${st.def} · СКР ${st.spd}${extraCombatInfo}${buffs ? ` · Баф: ${buffs}` : ''}${debuffs ? ` · Дебаф: ${debuffs}` : ''}${auraInfo}`;
  };

  const onContextMenu = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (!lastMetrics) return;
    const rect = canvas.getBoundingClientRect();
    const hex = pixelToHex(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    if (!hex) {
      actions.inspectBattleUnit(null);
      return;
    }
    const unit = getUnitAt(battle, hex.q, hex.r);
    actions.inspectBattleUnit(unit ? unit.id : null);
  };

  const onClick = (e) => {
    if (!isPlayerTurn || !lastMetrics || isCombatAnimating(app.combatAnimator)) return;
    const rect = canvas.getBoundingClientRect();
    const hex = pixelToHex(e.clientX - rect.left, e.clientY - rect.top, lastMetrics);
    if (!hex) return;

    const unit = getUnitAt(battle, hex.q, hex.r);
    if (battle.modeAction === 'skill') {
      const skId = battle.activeCombatSkillId || (isHeroActive ? activeCombatSkill?.id : null);
      if (unit && getValidSkillTargets(battle, active, skId).some((t) => t.id === unit.id)) {
        actions.battleUseSkill(unit.id, skId);
      }
      return;
    }

    if (battle.modeAction === 'ranged') {
      const rMode = selectedRanged?.id || battle.activeRangedMode || null;
      if (unit && getValidRangedTargets(battle, active, rMode).some((t) => t.id === unit.id)) {
        actions.battleRanged(unit.id, rMode);
      }
      return;
    }

    if (battle.modeAction === 'magic') {
      const spId = selectedSpell?.id || battle.activeSpellId || null;
      if (selectedSpell && (selectedSpell.mode === 'elemental_aoe' || selectedSpell.mode === 'summon')) {
        if (getValidMagicHexes(battle, active, spId).some((h) => h.q === hex.q && h.r === hex.r)) {
          actions.battleMagicHex(hex.q, hex.r, spId);
        }
      } else if (unit && getValidMagicTargets(battle, active, spId).some((t) => t.id === unit.id)) {
        actions.battleMagic(unit.id, spId);
      }
      return;
    }

    if (battle.modeAction === 'consumable') {
      if (unit && unit.team !== active.team && typeof battle.activeConsumableIdx === 'number') {
        actions.battleUseConsumable(battle.activeConsumableIdx, unit.id);
      }
      return;
    }

    if (unit && unit.team !== active.team) {
      if (getValidAttackTargets(battle, active, stance).some((t) => t.id === unit.id)) {
        const approachHex =
          stance === 'melee' && battle.hoverApproach && battle.hoverApproach.targetId === unit.id
            ? { q: battle.hoverApproach.q, r: battle.hoverApproach.r }
            : null;
        actions.battleAttack(unit.id, approachHex);
      }
      return;
    }

    if (!unit) {
      const wall = getSiegeWallAt(battle, hex.q, hex.r);
      if (wall && !wall.destroyed && battle.modeAction === 'move_attack') {
        if (getValidSiegeWallTargets(battle, active, stance).some((w) => w.id === wall.id)) {
          actions.battleAttackWall(wall.id);
          return;
        }
      }
      if (getReachableForActive(battle).has(hexKey(hex.q, hex.r))) {
        actions.battleMove(hex.q, hex.r);
      }
    }
  };

  canvas.addEventListener('mousemove', onMove);
  canvas.addEventListener('contextmenu', onContextMenu);
  canvas.addEventListener('click', onClick);

  const frame = (ts) => {
    const dt = Math.min(0.06, (ts - lastTs) / 1000);
    lastTs = ts;
    stepCombatAnimator(app.combatAnimator, dt);

    const rect = canvas.parentElement?.getBoundingClientRect();
    if (!rect) return;
    const hero3dDescriptors = [];
    const renderOpts = {
      ...app.battleOptions,
      hero3dActiveIds: scene3dOverlay.getReadyIds(),
      hero3dDescriptors,
    };
    lastMetrics = renderBattleCanvas(
      ctx,
      rect.width,
      rect.height,
      battle,
      app.combatAnimator,
      ts / 1000,
      isCombatAnimating(app.combatAnimator),
      undefined,
      renderOpts
    );
    scene3dOverlay.sync(hero3dDescriptors, rect.width, rect.height, dt, ts / 1000);
    rafId = requestAnimationFrame(frame);
  };
  rafId = requestAnimationFrame(frame);

  return () => {
    if (rafId) cancelAnimationFrame(rafId);
    scene3dOverlay.dispose();
    window.removeEventListener('resize', resize);
    window.removeEventListener('keydown', onKeyDown);
    canvas.removeEventListener('mousemove', onMove);
    canvas.removeEventListener('contextmenu', onContextMenu);
    canvas.removeEventListener('click', onClick);
  };
}
