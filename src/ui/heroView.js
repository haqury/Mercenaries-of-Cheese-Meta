import { onSpriteSheetLoad } from '../spriteSheet.js';
import {
  getHero3DModelSource,
  hasHero3DModel,
  setTestHero3DModel,
  clearTestHero3DModel,
} from '../hero3dRegistry.js';
import { createHero3DPreview } from '../threeHeroLayer.js';
import {
  ALL_CREATURE_SPEC_IDS,
  BACKPACK_SIZE,
  BELT_SIZE,
  INVESTABLE_STATS,
  ITEM_SLOTS,
  ROLES,
  getCreatureSpecMeta,
} from '../logic/constants.js';
import {
  calcHeroPower,
  getHeroCreatureType,
  getHeroTotalStats,
  calcXpPercent,
  formatXp,
  xpToNextLevelBigInt,
} from '../logic/formulas.js';
import {
  formatItemStats,
  getItemFilterCategory,
  getRarityOrder,
} from '../logic/items.js';
import {
  AURA_CATALOG,
  AURA_IDS,
  COMBAT_SKILL_CATALOG,
  GLOBAL_SKILL_CATALOG,
  GLOBAL_SKILL_IDS,
  MAGIC_PASSIVE_CATALOG,
  MAGIC_PASSIVE_IDS,
  MELEE_DEBUFF_MODES,
  RACE_CATALOG,
  RACE_IDS,
  RANGED_MODES,
  SPELL_CATALOG,
  SPELL_IDS,
  getAbilityRequirement,
  formatAuraEffectText,
  getAuraRadius,
  getAuraUpkeepMp,
  getCreatureSpecBonusPct,
  getPerkUpgradeCost,
  getRangedAreaSize,
  getRangedModeBase,
  getSpellMpCost,
  getSpellTierName,
  isScalingMpSpell,
  normalizeHeroPerks,
} from '../perks.js';
import {
  ARMOR_LABELS,
  BOOTS_LABELS,
  GLOVES_LABELS,
  HELMET_LABELS,
  MOUNT_TYPES,
  OFFHAND_LABELS,
  WEAPON_LABELS,
  getAvailableAppearanceRolesForHero,
  isEquippedRealItem,
  isTwoHandedWeapon,
  normalizeHeroProgressionAndStorage,
  normalizeHeroVisualEquipment,
} from '../state.js';
import { createUnitVisualAdapter } from '../unitVisualAdapter.js';
import { esc, renderResistsRowHtml, renderTypeBadgeHtml } from './dom.js';
import {
  renderArmorIconSvg,
  renderBootsIconSvg,
  renderConsumableIconSvg,
  renderGlovesIconSvg,
  renderHelmetIconSvg,
  renderItemIconSvg,
  renderMountIconSvg,
  renderWeaponIconSvg,
} from './gearIcons.js';

const dollAdapter = createUnitVisualAdapter('canvas2d');

export const DOLL_SLOTS = [
  { key: 'helmet', side: 'left', label: 'Шлем' },
  { key: 'armor', side: 'left', label: 'Броня' },
  { key: 'boots', side: 'left', label: 'Обувь' },
  { key: 'mainHand', side: 'right', label: 'Правая рука' },
  { key: 'offHand', side: 'right', label: 'Левая рука' },
  { key: 'gloves', side: 'right', label: 'Перчатки' },
];

export function describeSlotValue(hero, slotKey) {
  const twoHanded = isTwoHandedWeapon(hero.mainHand?.weaponType);
  const obj = hero[slotKey];
  if (slotKey === 'offHand' && twoHanded) {
    return { name: 'Занято (2H)', icon: renderWeaponIconSvg(''), locked: true, filled: false, real: false, title: 'Занято двуручным оружием' };
  }
  if (slotKey === 'mainHand') {
    const wt = obj?.weaponType || '';
    const real = isEquippedRealItem(obj);
    const isMt = MOUNT_TYPES.includes(wt) || Boolean(obj?.isMount);
    return {
      name: real ? obj.name : wt ? WEAPON_LABELS[wt] || wt : 'Пусто',
      icon: isMt ? renderMountIconSvg(wt) : renderWeaponIconSvg(wt),
      locked: false,
      filled: Boolean(wt || real),
      real,
      rarity: obj?.rarity || '',
      title: real ? `${obj.name} (${formatItemStats(obj)}) — кликните, чтобы снять` : wt ? `${WEAPON_LABELS[wt]} — кликните, чтобы снять` : 'Пустой слот оружия (или маунта)',
    };
  }
  if (slotKey === 'offHand') {
    const it = obj?.itemType || '';
    const real = isEquippedRealItem(obj);
    return {
      name: real ? obj.name : it ? OFFHAND_LABELS[it] || it : 'Пусто',
      icon: renderWeaponIconSvg(it),
      locked: false,
      filled: Boolean(it || real),
      real,
      rarity: obj?.rarity || '',
      title: real ? `${obj.name} (${formatItemStats(obj)}) — кликните, чтобы снять` : it ? `${OFFHAND_LABELS[it]} — кликните, чтобы снять` : 'Пустой слот (щит/меч/кинжал/фолиант)',
    };
  }
  if (slotKey === 'armor') {
    const at = obj?.armorType || '';
    const real = isEquippedRealItem(obj);
    return {
      name: real ? obj.name : at ? ARMOR_LABELS[at] || at : 'Пусто',
      icon: renderArmorIconSvg(at),
      locked: false,
      filled: Boolean(at || real),
      real,
      rarity: obj?.rarity || '',
      title: real ? `${obj.name} (${formatItemStats(obj)}) — кликните, чтобы снять` : at ? `${ARMOR_LABELS[at]}` : 'Броня',
    };
  }
  if (slotKey === 'helmet') {
    const ht = obj?.helmetType || '';
    const real = isEquippedRealItem(obj);
    return {
      name: real ? obj.name : ht ? HELMET_LABELS[ht] || ht : 'Пусто',
      icon: renderHelmetIconSvg(ht),
      locked: false,
      filled: Boolean(ht || real),
      real,
      rarity: obj?.rarity || '',
      title: real ? `${obj.name} (${formatItemStats(obj)}) — кликните, чтобы снять` : ht ? `${HELMET_LABELS[ht]} — кликните, чтобы снять` : 'Пустой слот шлема',
    };
  }
  if (slotKey === 'boots') {
    const bt = obj?.bootsType || '';
    const real = isEquippedRealItem(obj);
    return {
      name: real ? obj.name : bt ? BOOTS_LABELS[bt] || bt : 'Пусто',
      icon: renderBootsIconSvg(bt),
      locked: false,
      filled: Boolean(bt || real),
      real,
      rarity: obj?.rarity || '',
      title: real ? `${obj.name} (${formatItemStats(obj)}) — кликните, чтобы снять` : bt ? `${BOOTS_LABELS[bt]} — кликните, чтобы снять` : 'Пустой слот обуви',
    };
  }
  const gt = obj?.glovesType || '';
  const real = isEquippedRealItem(obj);
  return {
    name: real ? obj.name : gt ? GLOVES_LABELS[gt] || gt : 'Пусто',
    icon: renderGlovesIconSvg(gt),
    locked: false,
    filled: Boolean(gt || real),
    real,
    rarity: obj?.rarity || '',
    title: real ? `${obj.name} (${formatItemStats(obj)}) — кликните, чтобы снять` : gt ? `${GLOVES_LABELS[gt]} — кликните, чтобы снять` : 'Пустой слот перчаток',
  };
}

export function renderHeroView(container, app, actions) {
  const save = app.save;
  const hero =
    save.heroes.find((h) => h.id === app.inspectedHeroId) ||
    save.heroes[0];
  if (!hero) {
    actions.returnToTavern();
    return;
  }
  app.inspectedHeroId = hero.id;
  normalizeHeroVisualEquipment(hero);
  normalizeHeroProgressionAndStorage(hero);
  normalizeHeroPerks(hero);

  const heroIdx = save.heroes.findIndex((h) => h.id === hero.id);
  const role = ROLES[hero.role] || ROLES.warrior;
  const stats = getHeroTotalStats(hero);
  const power = calcHeroPower(hero);
  const needXp = xpToNextLevelBigInt(hero.level);
  const xpPct = calcXpPercent(hero.xp, needXp);
  const xpLabel = `${formatXp(hero.xp)} / ${formatXp(needXp)} XP`;
  const isInSquad = save.activeHeroIds.includes(hero.id);
  const tab = app.heroTab || 'progression'; // 'progression' | 'chest'
  const chestFilter = app.chestFilter || 'all';
  const perkPoints = hero.perkPoints || 0;
  const heroTypeMeta = getHeroCreatureType(hero);
  const openSections = app.openProgSections || {
    stats: true,
    races: true,
    melee: true,
    ranged: true,
    spells: true,
    auras: true,
    specs: true,
    global: true,
  };

  const showUnavailable = app.showUnavailableSkills !== false;

  const renderPerkRow = ({ branchId, title, desc, rank, accentColor = null, tierRank = null }) => {
    const req = getAbilityRequirement(hero, branchId);
    const locked = !req.allowed;
    if (!showUnavailable && rank <= 0) return '';
    const cost = getPerkUpgradeCost(hero, branchId);
    const canClick = perkPoints >= cost && !locked;
    const rankTag = tierRank || req.tierRank;
    const reqBadge = locked
      ? `<span class="prog-req-badge">С ур. ${req.requiredLevel}</span>`
      : '';
    const tierBadge = rankTag
      ? `<span class="prog-tier-tag">Ранг ${rankTag}</span>`
      : '';
    return `
      <div class="prog-row ${locked ? 'locked' : ''}">
        <div class="prog-row-info">
          <div class="prog-row-title">
            <span style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;">
              <span ${accentColor ? `style="color:${esc(accentColor)};"` : ''}>${esc(title)}</span>
              ${tierBadge}
              ${reqBadge}
            </span>
            <strong class="tabular ${rank > 0 ? 'gold' : 'muted'}">Ур. ${rank}</strong>
          </div>
          <div class="prog-row-sub">${esc(desc)}</div>
        </div>
        <button
          type="button"
          class="btn-sm perk-plus ${canClick ? 'btn-primary' : ''}"
          data-invest-perk="${esc(branchId)}"
          ${canClick ? '' : 'disabled'}
          title="${locked ? `Требуется уровень героя ≥ ${req.requiredLevel}` : `Повысить уровень за ${cost} оч. развития`}"
        >${cost > 1 ? `+ (${cost})` : '+'}</button>
      </div>
    `;
  };

  const renderSection = (id, title, badgeText, bodyHtml) => {
    if (!bodyHtml.trim()) return '';
    const isOpen = openSections[id] !== false;
    return `
      <div class="prog-accordion ${isOpen ? 'open' : 'collapsed'}" data-prog-section="${esc(id)}">
        <button type="button" class="prog-acc-head" data-toggle-prog="${esc(id)}" aria-expanded="${isOpen ? 'true' : 'false'}">
          <span class="prog-acc-title">
            <span class="prog-acc-caret">${isOpen ? '▾' : '▸'}</span>
            <strong>${esc(title)}</strong>
          </span>
          <span class="prog-acc-meta tabular">${esc(badgeText)}</span>
        </button>
        ${isOpen ? `<div class="prog-acc-body">${bodyHtml}</div>` : ''}
      </div>
    `;
  };

  const p = hero.perks;
  const meleeCombatSkills = Object.values(COMBAT_SKILL_CATALOG).filter((s) => s.group === 'melee');
  const rangedCombatSkills = Object.values(COMBAT_SKILL_CATALOG).filter((s) => s.group === 'ranged');

  const meleeRanksSum =
    meleeCombatSkills.reduce((a, sk) => a + Number(p.combatSkills?.[sk.id] || 0), 0) +
    Object.values(p.meleeSkills || {}).reduce((a, v) => a + Number(v || 0), 0);
  const rangedRanksSum =
    rangedCombatSkills.reduce((a, sk) => a + Number(p.combatSkills?.[sk.id] || 0), 0) +
    Object.values(p.rangedSkills || {}).reduce((a, v) => a + Number(v || 0), 0);
  const spellsRanksSum =
    Object.values(p.magicPassives || {}).reduce((a, v) => a + Number(v || 0), 0) +
    Object.values(p.spells || {}).reduce((a, v) => a + Number(v || 0), 0);
  const aurasRanksSum = Object.values(p.auras || {}).reduce((a, v) => a + Number(v || 0), 0);
  const specsRanksSum = ALL_CREATURE_SPEC_IDS.reduce((a, id) => a + Number(p.creatureSpecs?.[id] || 0), 0);
  const globalRanksSum = GLOBAL_SKILL_IDS.reduce((a, id) => a + Number(p.globalSkills?.[id] || 0), 0);

  const meleeBody = [
    ...meleeCombatSkills.map((sk) => {
      const lv = p.combatSkills?.[sk.id] || 0;
      const cost = getPerkUpgradeCost(hero, `combat:${sk.id}`);
      const isWhirlwind = sk.id === 'whirlwind_strike' || sk.id === 'whirlwind_strike_2' || sk.id === 'whirlwind_strike_3';
      const wwPct = lv > 0 ? 5 + (lv - 1) * 2 : 5;
      const desc =
        sk.id === 'vampirism'
          ? `${sk.desc} · ${lv > 0 ? `Сейчас: +${lv}% · след. ур.: ${cost} оч.` : `Ур. 1: +1% (1 оч.)`}`
          : sk.costType === 'linear10'
            ? `${sk.desc} · След. ур.: ${cost} оч.`
            : isWhirlwind
              ? `${sk.desc} · ${lv > 0 ? `Сейчас: ${wwPct}%` : 'Ур. 1: 5%'}`
              : sk.desc;
      return renderPerkRow({
        branchId: `combat:${sk.id}`,
        title: sk.name,
        desc,
        rank: lv,
        accentColor: sk.color,
        tierRank: sk.tierRank || 1,
      });
    }),
    ...Object.values(MELEE_DEBUFF_MODES).map((m) =>
      renderPerkRow({
        branchId: `melee:${m.id}`,
        title: m.name,
        desc: m.desc,
        rank: p.meleeSkills?.[m.id] || 0,
        accentColor: m.color,
        tierRank: m.tierRank || 1,
      })
    ),
  ].join('');

  const rangedBody = [
    ...rangedCombatSkills.map((sk) =>
      renderPerkRow({
        branchId: `combat:${sk.id}`,
        title: sk.name,
        desc: sk.desc,
        rank: p.combatSkills?.[sk.id] || 0,
        accentColor: sk.color,
        tierRank: sk.tierRank || 1,
      })
    ),
    ...Object.values(RANGED_MODES).map((m) => {
      const lv = p.rangedSkills?.[m.id] || 0;
      const sz = getRangedAreaSize(m);
      const areaNote =
        getRangedModeBase(m) === 'line'
          ? `Длина: ${sz} гекс. (фикс. для ранга ${m.tierRank || 1})`
          : `Радиус: ${sz} гекс. (фикс. для ранга ${m.tierRank || 1})`;
      return renderPerkRow({
        branchId: `ranged:${m.id}`,
        title: m.name,
        desc: `${m.desc} · ${areaNote}`,
        rank: lv,
        tierRank: m.tierRank || 1,
      });
    }),
  ].join('');

  const spellsBody = [
    ...MAGIC_PASSIVE_IDS.map((id) => {
      const mp = MAGIC_PASSIVE_CATALOG[id];
      const lv = p.magicPassives?.[id] || 0;
      const statusNote =
        id === 'magic_attack'
          ? lv > 0
            ? `Сейчас: дальность ${4 + lv} гекс. · след. ур.: 1 оч.`
            : 'Нужен посох или жезл · ур. 1: 5 гекс. (1 оч.)'
          : lv > 0
            ? `Сейчас: +${lv * 5}% в радиусе ${mp.blastRadius} гекс.`
            : `Радиус: ${mp.blastRadius} гекс. · +5% за ур.`;
      return renderPerkRow({
        branchId: `magicPassive:${mp.id}`,
        title: mp.name,
        desc: `${mp.desc} · ${statusNote}`,
        rank: lv,
        accentColor: mp.color,
        tierRank: mp.tierRank || 1,
      });
    }),
    ...SPELL_IDS.map((id) => {
      const sp = SPELL_CATALOG[id];
      const lv = p.spells?.[sp.id] || 0;
      const curName = lv > 0 ? getSpellTierName(sp.id, lv) : getSpellTierName(sp.id, 1);
      const nextName = getSpellTierName(sp.id, lv + 1);
      const tierNote = lv > 0 ? `След. уровень: «${nextName}»` : `Откроется: «${curName}»`;
      let mpNote = '';
      if (isScalingMpSpell(sp)) {
        const curMp = getSpellMpCost(sp, Math.max(1, lv));
        const nextMp = getSpellMpCost(sp, lv + 1);
        mpNote = lv > 0 ? ` · Стоимость: ${curMp} MP (след. ур.: ${nextMp} MP)` : ` · На ур. 1: ${curMp} MP`;
      }
      return renderPerkRow({
        branchId: `spell:${sp.id}`,
        title: curName,
        desc: `${sp.desc} · ${tierNote}${mpNote}`,
        rank: lv,
        accentColor: sp.color,
        tierRank: sp.tierRank || 1,
      });
    }),
  ].join('');

  const aurasBody = AURA_IDS.map((id) => {
    const au = AURA_CATALOG[id];
    const lv = p.auras?.[au.id] || 0;
    const rad = getAuraRadius({ ...au, rank: Math.max(1, lv) });
    const effNow = formatAuraEffectText(au, Math.max(1, lv));
    const upkeepNow = getAuraUpkeepMp(au, Math.max(1, lv));
    const radNote = lv > 0 ? `Сейчас: ${effNow} · R${rad} · ${upkeepNow} MP/ход (ранг ${au.tierRank || 1})` : `На ур. 1: ${effNow} · R${rad} · ${upkeepNow} MP/ход (ранг ${au.tierRank || 1})`;
    return renderPerkRow({
      branchId: `aura:${au.id}`,
      title: au.name,
      desc: `${au.desc} · ${radNote}`,
      rank: lv,
      accentColor: au.color,
      tierRank: au.tierRank || 1,
    });
  }).join('');

  const specsBody = ALL_CREATURE_SPEC_IDS.map((id) => {
    const meta = getCreatureSpecMeta(id);
    if (!meta) return '';
    const lv = p.creatureSpecs?.[id] || 0;
    const rankNum = meta.tierRank || meta.creatureLevel || 1;
    const curStatPct = Math.round(getCreatureSpecBonusPct(rankNum, lv) * 1000) / 10;
    const nextStatPct = Math.round(getCreatureSpecBonusPct(rankNum, lv + 1) * 1000) / 10;
    const cost = getPerkUpgradeCost(hero, `spec:${id}`);
    const minLvNote = meta.requiredHeroLevel > 1 ? `, герой ≥ ${meta.requiredHeroLevel}` : ', с 1 ур.';
    const desc =
      meta.kind === 'wandering'
        ? `Бродячее (ранг ${rankNum}${minLvNote}) · цена: ${cost} оч./ур. · ${lv > 0 ? `+${curStatPct}% HP/урон/защита` : `+${nextStatPct}% HP/урон/защита на ур. 1`} (макс. в отряде).`
        : `${meta.desc || meta.role} (ранг ${rankNum}${minLvNote}) · цена: ${cost} оч./ур. · ${lv > 0 ? `+${curStatPct}% HP/урон/защита` : `+${nextStatPct}% HP/урон/защита на ур. 1`} (макс. в отряде).`;
    return renderPerkRow({
      branchId: `spec:${id}`,
      title: meta.name,
      desc,
      rank: lv,
      accentColor: meta.color,
    });
  }).join('');

  const globalBody = GLOBAL_SKILL_IDS.map((id) => {
    const sk = GLOBAL_SKILL_CATALOG[id];
    const lv = p.globalSkills?.[id] || 0;
    const totalBonus = lv > 0 ? lv * sk.perRank : sk.perRank;
    const unitSuffix = sk.unit || '';
    const bonusNote = lv > 0 ? `Сейчас: +${totalBonus}${unitSuffix}` : `На ур. 1: +${totalBonus}${unitSuffix}`;
    const costNote = sk.cost && sk.cost > 1 ? ` · цена: ${sk.cost} оч./ур.` : '';
    return renderPerkRow({
      branchId: `global:${id}`,
      title: sk.name,
      desc: `${sk.desc} · ${bonusNote}${costNote}`,
      rank: lv,
      accentColor: sk.color,
      tierRank: sk.tierRank || 1,
    });
  }).join('');

  const chosenRaceId = p.raceId && RACE_CATALOG[p.raceId] ? p.raceId : null;
  const racesBody = RACE_IDS.map((id) => {
    const r = RACE_CATALOG[id];
    const isChosen = chosenRaceId === id;
    const isBlocked = Boolean(chosenRaceId && !isChosen);
    if (!showUnavailable && !isChosen) return '';
    const canClick = !chosenRaceId && perkPoints >= 1;
    const badgeHtml = isChosen
      ? `<span class="prog-tier-tag" style="color:${esc(r.color)};">Выбрана</span>`
      : isBlocked
        ? `<span class="prog-req-badge">Только 1 раса</span>`
        : `<span class="prog-tier-tag">Раса</span>`;
    return `
      <div class="prog-row ${isBlocked ? 'locked' : ''}">
        <div class="prog-row-info">
          <div class="prog-row-title">
            <span style="display:inline-flex;align-items:center;gap:5px;flex-wrap:wrap;">
              <span style="color:${esc(r.color)};">${esc(r.name)}</span>
              ${badgeHtml}
            </span>
            <strong class="tabular ${isChosen ? 'emerald' : 'muted'}">${isChosen ? 'Активна' : '0/1'}</strong>
          </div>
          <div class="prog-row-sub">${esc(r.desc)}</div>
        </div>
        <button
          type="button"
          class="btn-sm perk-plus ${canClick ? 'btn-primary' : ''}"
          data-invest-perk="race:${esc(id)}"
          ${canClick ? '' : 'disabled'}
          title="${isChosen ? 'Эта раса уже выбрана' : isBlocked ? 'Можно выбрать только одну способность расы' : 'Выбрать расу за 1 оч. развития'}"
        >${isChosen ? '✓' : '+'}</button>
      </div>
    `;
  }).join('');

  const anySkillsVisible = Boolean((racesBody + meleeBody + rangedBody + spellsBody + aurasBody + specsBody + globalBody).trim());

  const progressionHtml = `
    <div class="prog-pools-bar tabular">
      <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap;">
        <span class="${perkPoints > 0 ? 'gold' : 'muted'}">Очки развития (статы и навыки): <strong>${perkPoints}</strong></span>
      </div>
      <button type="button" class="btn-xs ${showUnavailable ? '' : 'btn-active'}" data-action="toggle-unavailable-skills">
        ${showUnavailable ? 'Скрыть недоступные' : 'Показать все'}
      </button>
    </div>
    <div class="prog-accordion-list">
      ${renderSection(
        'stats',
        'Базовые характеристики',
        `Очков: ${perkPoints}`,
        `<div class="prog-grid-2">
          ${INVESTABLE_STATS.map((st) => {
            const totalVal = stats[st.id];
            const invested = hero.bonusStats?.[st.id] || 0;
            const displayVal = st.isResist ? `${totalVal}%${totalVal > 200 ? '↑' : ''}` : totalVal;
            const valCls = st.isResist
              ? totalVal > 100
                ? 'emerald'
                : totalVal === 100
                  ? 'sapphire'
                  : totalVal < 0
                    ? 'crimson'
                    : 'gold'
              : 'gold';
            return `
              <div class="prog-row">
                <div class="prog-row-info">
                  <div class="prog-row-title">
                    <span>${esc(st.name)}</span>
                    <strong class="tabular ${valCls}">${displayVal}</strong>
                  </div>
                  <div class="prog-row-sub">${esc(st.desc)}${invested > 0 ? ` · вложено: ${invested}` : ''}</div>
                </div>
                <button
                  type="button"
                  class="btn-sm perk-plus ${perkPoints > 0 ? 'btn-primary' : ''}"
                  data-invest-stat="${esc(st.id)}"
                  ${perkPoints > 0 ? '' : 'disabled'}
                  title="Вложить 1 очко развития"
                >+</button>
              </div>
            `;
          }).join('')}
        </div>`
      )}

      ${renderSection('races', 'Способности рас (только одна)', chosenRaceId ? `Выбрана: ${RACE_CATALOG[chosenRaceId].name}` : 'Тип: Живое', racesBody)}
      ${renderSection('melee', 'Ближний и стандартный бой', `Уровней: ${meleeRanksSum}`, meleeBody)}
      ${renderSection('ranged', 'Дальний бой', `Уровней: ${rangedRanksSum}`, rangedBody)}
      ${renderSection('spells', 'Заклинания', `Уровней: ${spellsRanksSum}`, spellsBody)}
      ${renderSection('auras', 'Ауры', `Уровней: ${aurasRanksSum}`, aurasBody)}
      ${renderSection('global', 'Глобальная карта', `Уровней: ${globalRanksSum}`, globalBody)}
      ${renderSection('specs', 'Специализация по существам', `Уровней: ${specsRanksSum}`, specsBody)}
      ${
        !showUnavailable && !anySkillsVisible
          ? `<div class="muted" style="font-size:12px;padding:12px;text-align:center;">Изученных способностей пока нет. Нажмите «Показать недоступные», чтобы выбрать первую способность.</div>`
          : ''
      }
    </div>
  `;

  const filteredChest = save.inventory
    .filter((it) => chestFilter === 'all' || getItemFilterCategory(it) === chestFilter)
    .sort((a, b) => getRarityOrder(b.rarity) - getRarityOrder(a.rarity) || (b.level || 1) - (a.level || 1));

  const renderSlotBtn = (slotMeta) => {
    const info = describeSlotValue(hero, slotMeta.key);
    return `
      <button
        type="button"
        class="doll-slot ${info.filled ? 'filled' : ''} ${info.locked ? 'locked' : ''}"
        data-doll-unequip="${esc(slotMeta.key)}"
        title="${esc(info.title)}"
        ${info.locked || !info.filled ? 'disabled' : ''}
      >
        <span class="doll-slot-icon">${info.icon}</span>
        <span class="doll-slot-text">
          <span class="doll-slot-label">${esc(slotMeta.label)}</span>
          <span class="doll-slot-val ${info.rarity ? `rarity-${esc(info.rarity)}` : ''}">${esc(info.name)}</span>
        </span>
      </button>
    `;
  };

  container.innerHTML = `
    <div class="hero-screen">
      <div class="hero-screen-head">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;">
          <button type="button" class="btn-sm" data-action="back-tavern">← Вернуться в таверну</button>
          <div style="min-width:0;">
            <div class="hero-screen-title">
              <span>${esc(hero.name)}</span>
              <span class="hero-role-tag" style="color:${esc(role.color)};">${esc(role.name)}</span>
              ${renderTypeBadgeHtml(heroTypeMeta)}
              <span class="muted tabular" style="font-size:13px;">Ур. ${hero.level} · Сила <strong class="gold">${power}</strong></span>
              <button
                type="button"
                class="btn-xs btn-emerald"
                data-action="instant-level-up"
                title="Мгновенно повысить уровень героя (+1 уровень, +2 очка развития)"
              >+1 Ур.</button>
            </div>
            <div style="display:flex;align-items:center;gap:8px;margin-top:3px;flex-wrap:wrap;">
              <div class="xp-bar" style="width:200px;margin-top:0;" title="${esc(xpLabel)}"><div style="width:${xpPct}%;"></div></div>
              <span class="muted tabular" style="font-size:11.5px;">${xpPct.toFixed(1).replace(/\.0$/, '')}% · ${esc(xpLabel)}</span>
            </div>
          </div>
        </div>
        <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
          ${(() => {
            const squadHeroes = save.heroes.filter((h) => save.activeHeroIds.includes(h.id));
            const squadIdx = squadHeroes.findIndex((h) => h.id === hero.id);
            const canCycleSquad = squadIdx !== -1 && squadHeroes.length > 1;
            const label = squadIdx !== -1 ? `${squadIdx + 1}/${squadHeroes.length}` : 'Резерв';
            return `
              <button type="button" class="btn-sm btn-ghost" data-action="prev-hero" ${canCycleSquad ? '' : 'disabled'}>‹ Пред.</button>
              <span class="muted tabular" style="font-size:12px;">${label}</span>
              <button type="button" class="btn-sm btn-ghost" data-action="next-hero" ${canCycleSquad ? '' : 'disabled'}>След. ›</button>
            `;
          })()}
          <button type="button" class="btn-sm ${isInSquad ? 'btn-active' : 'btn-primary'}" data-action="toggle-squad" ${hero.postedInCastle ? 'disabled' : ''}>
            ${isInSquad ? 'В отряде ✓' : 'Взять в отряд'}
          </button>
          <button
            type="button"
            class="btn-sm btn-danger"
            data-action="dismiss-hero"
            title="${hero.postedInCastle ? 'Сначала снимите героя с поста в замке' : save.heroes.length <= 1 ? 'Нельзя уволить последнего героя' : 'Уволить наёмника'}"
            ${hero.postedInCastle || save.heroes.length <= 1 ? 'disabled' : ''}
          >Уволить</button>
        </div>
      </div>

      <div class="hero-screen-grid">
        <!-- Левая зона: кукла героя, 6 слотов, пояс (6) и личный рюкзак (10) -->
        <section class="panel hero-doll-panel scroll-y">
          <div class="doll-stage">
            <div class="doll-col">
              ${DOLL_SLOTS.filter((s) => s.side === 'left').map(renderSlotBtn).join('')}
            </div>

            <div class="doll-preview-wrap">
              ${(() => {
                const availAppearances = getAvailableAppearanceRolesForHero(hero);
                const canCycleAppearance = availAppearances.length > 1;
                const modelSource = getHero3DModelSource(hero);
                const has3D = Boolean(modelSource);
                const use3D = Boolean(hero.use3DModel && has3D);
                const checkboxTitle = has3D
                  ? `Переключить отображение на 3D-модель (${modelSource.fileName})`
                  : '3D-модель не добавлена';
                return `
                  <div class="hero-doll-preview-frame">
                    <canvas
                      id="hero-doll-canvas"
                      width="220"
                      height="250"
                      style="${use3D ? 'visibility:hidden;' : ''}${canCycleAppearance ? 'cursor:pointer;' : ''}"
                      ${canCycleAppearance ? 'data-action="cycle-appearance" title="Кликните, чтобы сменить внешность"' : 'title="Для текущего оружия доступна только одна внешность"'}
                    ></canvas>
                    <div id="hero-doll-3d-mount" class="hero-doll-3d-mount" style="${use3D ? '' : 'display:none;'}"></div>
                    <div id="hero-doll-3d-status" class="hero-3d-status" style="display:none;"></div>
                  </div>
                  <div class="hero-3d-controls">
                    <label
                      class="hero-3d-check ${has3D ? '' : 'disabled'}"
                      title="${esc(checkboxTitle)}"
                    >
                      <input
                        type="checkbox"
                        id="hero-use-3d-toggle"
                        ${use3D ? 'checked' : ''}
                        ${has3D ? '' : 'disabled'}
                      />
                      <span>3D-модель</span>
                    </label>
                    <label
                      class="btn-xs btn-ghost hero-3d-upload-btn"
                      title="Загрузить локальный .fbx/.glb файл для быстрого теста в браузере"
                    >
                      Загрузить .fbx/.glb
                      <input type="file" id="hero-3d-file-input" accept=".fbx,.glb,.gltf" hidden />
                    </label>
                    ${
                      modelSource?.isTest
                        ? `<button type="button" class="btn-xs btn-ghost hero-3d-clear-btn" data-action="clear-test-3d" title="Сбросить тестовый файл (${esc(modelSource.fileName)})">×</button>`
                        : ''
                    }
                  </div>
                  ${
                    !has3D
                      ? `<div class="hero-3d-hint">3D-модель не добавлена</div>`
                      : modelSource.isTest
                        ? `<div class="hero-3d-hint" title="${esc(modelSource.fileName)}">Тест: ${esc(modelSource.fileName)}</div>`
                        : ''
                  }
                  <button
                    type="button"
                    class="btn-xs btn-ghost"
                    data-action="cycle-appearance"
                    style="margin-top:-2px;font-size:10.5px;opacity:${canCycleAppearance ? '0.85' : '0.45'};"
                    ${canCycleAppearance ? '' : 'disabled'}
                  >${canCycleAppearance ? `Внешность (${availAppearances.length})` : 'Одна внешность для оружия'}</button>
                `;
              })()}
              <div class="doll-stats-strip tabular">
                <span title="Здоровье">HP <strong>${stats.hp}</strong></span>
                <span title="Сила (ближний бой)">СИЛ <strong>${stats.atk}</strong></span>
                <span title="Защита">ЗАЩ <strong>${stats.def}</strong></span>
                <span title="Стрельба (лук)">СТР <strong>${stats.ranged}</strong></span>
                <span title="Сила магии">МАГ <strong>${stats.mag}</strong></span>
                <span title="Мана">MP <strong>${stats.mp}</strong></span>
                <span title="Скорость">СКР <strong>${stats.spd}</strong></span>
                ${stats.moveRange > 0 ? `<span title="Бонус дальности хода">ХОД <strong>+${stats.moveRange}</strong></span>` : ''}
              </div>
              <div style="margin-top:4px;padding:4px 8px;border-radius:4px;background:rgba(16,18,16,0.55);border:1px solid rgba(212,184,122,0.18);">
                ${renderResistsRowHtml(stats.resists, { showLabel: false, compact: true })}
              </div>
            </div>

            <div class="doll-col">
              ${DOLL_SLOTS.filter((s) => s.side === 'right').map(renderSlotBtn).join('')}
            </div>
          </div>

          <div class="doll-section">
            <div class="doll-section-head">
              <span>Пояс расходников (${hero.belt.filter(Boolean).length}/${BELT_SIZE})</span>
              <span class="muted" style="font-size:11px;">Клик снимает в рюкзак/сундук</span>
            </div>
            <div class="belt-grid">
              ${hero.belt
                .map((item, idx) =>
                  item
                    ? `<button type="button" class="cell-slot filled" data-belt-unequip="${idx}" title="${esc(item.name + ' — ' + (item.desc || ''))}">
                         <span class="cell-icon">${renderConsumableIconSvg(item)}</span>
                         <span class="cell-name">${esc(item.name.replace('Зелье ', 'З. ').replace('Свиток ', 'Св. '))}</span>
                       </button>`
                    : `<div class="cell-slot empty" title="Свободная ячейка пояса #${idx + 1}"><span>${idx + 1}</span></div>`
                )
                .join('')}
            </div>
          </div>

          <div class="doll-section">
            <div class="doll-section-head">
              <span>Личный рюкзак (${hero.backpack.filter(Boolean).length}/${BACKPACK_SIZE})</span>
              <span class="muted" style="font-size:11px;">Кликните предмет для действия</span>
            </div>
            <div class="backpack-grid">
              ${hero.backpack
                .map((item, idx) =>
                  item
                    ? `<div class="bp-cell filled" data-bp-idx="${idx}" title="${esc(item.name + ' · ' + formatItemStats(item))}">
                         <div class="bp-cell-top">
                           <span class="cell-icon">${renderItemIconSvg(item)}</span>
                           <span class="bp-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                         </div>
                         <div class="bp-actions">
                           ${
                             item.slot === 'consumable'
                               ? `<button type="button" class="btn-xs" data-bp-to-belt="${idx}">В пояс</button>`
                               : `<button type="button" class="btn-xs" data-bp-equip="${idx}">Надеть</button>`
                           }
                           <button type="button" class="btn-xs btn-ghost" data-bp-to-chest="${idx}">Сундук</button>
                         </div>
                       </div>`
                    : `<div class="bp-cell empty"><span>${idx + 1}</span></div>`
                )
                .join('')}
            </div>
          </div>
        </section>

        <!-- Правая зона: переключатель [Прокачка] / [Сундук таверны] -->
        <section class="panel hero-right-panel">
          <div class="hero-tabs-head">
            <button type="button" class="hero-tab-btn ${tab === 'progression' ? 'active' : ''}" data-hero-tab="progression">
              Прокачка ${perkPoints > 0 ? `<span class="tab-badge">${perkPoints}</span>` : ''}
            </button>
            <button type="button" class="hero-tab-btn ${tab === 'chest' ? 'active' : ''}" data-hero-tab="chest">
              Сундук таверны (${save.inventory.length})
            </button>
          </div>

          <div class="panel-body scroll-y" style="flex:1;display:flex;flex-direction:column;gap:12px;">
            ${
              tab === 'progression'
                ? progressionHtml
                : `
                  <div class="filter-row" style="flex-wrap:wrap;">
                    ${[
                      ['all', 'Всё'],
                      ['weapon', 'Оружие и маунты'],
                      ['armor', 'Броня и др.'],
                      ['consumable', 'Расходники'],
                    ]
                      .map(
                        ([key, label]) =>
                          `<button type="button" class="filter-tab ${chestFilter === key ? 'active' : ''}" data-chest-filter="${key}">${label}</button>`
                      )
                      .join('')}
                  </div>
                  ${
                    filteredChest.length === 0
                      ? `<div class="empty-state">В этой категории нет предметов. Посетите лавку торговца в таверне или добудьте трофеи в вылазке.</div>`
                      : `<div class="item-list">
                           ${filteredChest
                             .map(
                               (item) => `
                                 <div class="item-row">
                                   <div class="item-row-top">
                                     <span style="display:inline-flex;align-items:center;gap:6px;min-width:0;">
                                       <span class="slot-inline-icon">${renderItemIconSvg(item)}</span>
                                       <span class="item-name rarity-${esc(item.rarity)}">${esc(item.name)}</span>
                                     </span>
                                     <span class="item-meta tabular">${item.level ? `Ур. ${item.level}` : ''}</span>
                                   </div>
                                   <div class="item-meta">${esc(ITEM_SLOTS[item.slot]?.name || item.slot)} · ${esc(item.rarityName || '')}</div>
                                   <div class="item-stats tabular">${esc(formatItemStats(item))}</div>
                                   <div class="item-actions" style="flex-wrap:wrap;">
                                     ${
                                       item.slot === 'consumable'
                                         ? `<button type="button" class="btn-sm btn-primary" data-chest-to-belt="${esc(item.id)}">В пояс</button>`
                                         : `<button type="button" class="btn-sm btn-primary" data-chest-equip="${esc(item.id)}">Надеть</button>`
                                     }
                                     <button type="button" class="btn-sm" data-chest-to-bp="${esc(item.id)}">В рюкзак</button>
                                     <button type="button" class="btn-sm btn-ghost" data-chest-sell="${esc(item.id)}">Продать (+${item.metaValue || 10})</button>
                                   </div>
                                 </div>
                               `
                             )
                             .join('')}
                         </div>`
                  }
                `
            }
          </div>
        </section>
      </div>
    </div>
  `;

  // Большое превью героя строго через UnitVisualAdapter (показывает кадр idle спрайт-листа)
  const dollCanvas = container.querySelector('#hero-doll-canvas');
  let unsubSheet = null;
  if (dollCanvas) {
    const drawDoll = () => {
      const ctx = dollCanvas.getContext('2d');
      if (!ctx) return;
      const w = dollCanvas.width;
      const h = dollCanvas.height;
      ctx.clearRect(0, 0, w, h);

      // Пьедестал
      const bg = ctx.createRadialGradient(w / 2, h * 0.45, 16, w / 2, h * 0.5, w * 0.58);
      bg.addColorStop(0, 'rgba(223, 179, 80, 0.16)');
      bg.addColorStop(1, 'rgba(18, 22, 18, 0.05)');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
      ctx.beginPath();
      ctx.ellipse(w / 2, h * 0.88, 66, 16, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(223, 179, 80, 0.42)';
      ctx.lineWidth = 2;
      ctx.stroke();

      dollAdapter.syncEquipment(hero);
      dollAdapter.setPosition(hero.id, w / 2, h * 0.87, { facing: 1, drawSize: 165 });
      dollAdapter.render(ctx, hero, {
        x: w / 2,
        y: h * 0.87,
        facing: 1,
        drawSize: 165,
        animState: 'idle',
        animTime: 0,
      });
    };
    drawDoll();
    unsubSheet = onSpriteSheetLoad((_key, status) => {
      if (status === 'ready') drawDoll();
    });
  }

  // Интерактивное 3D-превью героя, когда включена галочка «3D-модель» и файл доступен
  const mount3d = container.querySelector('#hero-doll-3d-mount');
  const status3d = container.querySelector('#hero-doll-3d-status');
  let dispose3dPreview = null;
  if (mount3d && hero.use3DModel && hasHero3DModel(hero)) {
    dispose3dPreview = createHero3DPreview(mount3d, hero, {
      width: 210,
      height: 230,
      onStatus: ({ status, error }) => {
        if (!status3d) return;
        if (status === 'loading') {
          status3d.textContent = 'Загрузка 3D...';
          status3d.style.display = 'block';
          if (dollCanvas) dollCanvas.style.visibility = 'visible';
        } else if (status === 'ready') {
          status3d.style.display = 'none';
          if (dollCanvas) dollCanvas.style.visibility = 'hidden';
        } else if (status === 'error') {
          status3d.textContent = error || 'Ошибка 3D';
          status3d.style.display = 'block';
          if (dollCanvas) dollCanvas.style.visibility = 'visible';
        }
      },
    });
  }

  // События
  container.querySelector('#hero-use-3d-toggle')?.addEventListener('change', (e) => {
    actions.setHeroUse3DModel(hero.id, Boolean(e.target.checked));
  });
  container.querySelector('#hero-3d-file-input')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const entry = setTestHero3DModel(hero.id, file);
    if (entry) {
      actions.setHeroUse3DModel(hero.id, true);
    }
    e.target.value = '';
  });
  container.querySelector('[data-action="clear-test-3d"]')?.addEventListener('click', () => {
    clearTestHero3DModel(hero.id);
    if (!hasHero3DModel(hero)) {
      actions.setHeroUse3DModel(hero.id, false);
    } else {
      actions.setHeroUse3DModel(hero.id, Boolean(hero.use3DModel));
    }
  });
  container.querySelector('[data-action="back-tavern"]')?.addEventListener('click', () => actions.returnToTavern());
  container.querySelector('[data-action="prev-hero"]')?.addEventListener('click', () => actions.cycleInspectedHero(-1));
  container.querySelector('[data-action="next-hero"]')?.addEventListener('click', () => actions.cycleInspectedHero(1));
  container.querySelector('[data-action="toggle-squad"]')?.addEventListener('click', () => actions.toggleActiveHero(hero.id));
  container.querySelector('[data-action="instant-level-up"]')?.addEventListener('click', () => actions.instantLevelUp(hero.id));
  container.querySelector('[data-action="dismiss-hero"]')?.addEventListener('click', () => actions.dismissHero(hero.id));
  container.querySelectorAll('[data-action="cycle-appearance"]').forEach((el) => {
    el.addEventListener('click', () => actions.cycleHeroAppearance(hero.id));
  });

  container.querySelectorAll('[data-doll-unequip]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroUnequipDollSlot(hero.id, btn.getAttribute('data-doll-unequip')));
  });
  container.querySelectorAll('[data-belt-unequip]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroRemoveFromBelt(hero.id, Number(btn.getAttribute('data-belt-unequip'))));
  });
  container.querySelectorAll('[data-bp-equip]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroEquipFromBackpack(hero.id, Number(btn.getAttribute('data-bp-equip'))));
  });
  container.querySelectorAll('[data-bp-to-belt]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroBackpackToBelt(hero.id, Number(btn.getAttribute('data-bp-to-belt'))));
  });
  container.querySelectorAll('[data-bp-to-chest]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroBackpackToChest(hero.id, Number(btn.getAttribute('data-bp-to-chest'))));
  });

  container.querySelectorAll('[data-hero-tab]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setHeroTab(btn.getAttribute('data-hero-tab')));
  });
  container.querySelectorAll('[data-toggle-prog]').forEach((btn) => {
    btn.addEventListener('click', () => actions.toggleProgSection(btn.getAttribute('data-toggle-prog')));
  });
  container.querySelector('[data-action="toggle-unavailable-skills"]')?.addEventListener('click', () => actions.toggleShowUnavailableSkills());
  container.querySelectorAll('[data-invest-stat]').forEach((btn) => {
    btn.addEventListener('click', () => actions.investStatPoint(hero.id, btn.getAttribute('data-invest-stat')));
  });
  container.querySelectorAll('[data-invest-perk]').forEach((btn) => {
    btn.addEventListener('click', () => actions.investTavernPerk(hero.id, btn.getAttribute('data-invest-perk')));
  });

  container.querySelectorAll('[data-chest-filter]').forEach((btn) => {
    btn.addEventListener('click', () => actions.setChestFilter(btn.getAttribute('data-chest-filter')));
  });
  container.querySelectorAll('[data-chest-equip]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroEquipFromChest(hero.id, btn.getAttribute('data-chest-equip')));
  });
  container.querySelectorAll('[data-chest-to-belt]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroChestToBelt(hero.id, btn.getAttribute('data-chest-to-belt')));
  });
  container.querySelectorAll('[data-chest-to-bp]').forEach((btn) => {
    btn.addEventListener('click', () => actions.heroChestToBackpack(hero.id, btn.getAttribute('data-chest-to-bp')));
  });
  container.querySelectorAll('[data-chest-sell]').forEach((btn) => {
    btn.addEventListener('click', () => actions.sellInventoryItem(btn.getAttribute('data-chest-sell')));
  });

  return () => {
    if (typeof unsubSheet === 'function') unsubSheet();
    if (typeof dispose3dPreview === 'function') dispose3dPreview();
  };
}
