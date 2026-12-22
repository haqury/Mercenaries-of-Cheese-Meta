import { ALL_CREATURE_SPEC_IDS, getCreatureSpecMeta } from '../logic/constants.js';
import {
  AURA_ELEMENTS,
  AURA_MODES,
  MELEE_DEBUFF_MODES,
  MAGIC_SUBTYPES,
  PERK_BRANCHES,
  RANGED_MODES,
  countSpentPerks,
  getAbilityRequirement,
  getAuraRadius,
  getMagicCooldown,
  getMeleeDebuffSpec,
  getRangedDamageMult,
  normalizeHeroPerks,
} from '../perks.js';
import { esc } from './dom.js';

function renderOptions(map, selected) {
  return Object.values(map)
    .map(
      (opt) =>
        `<option value="${esc(opt.id)}" ${opt.id === selected ? 'selected' : ''}>${esc(opt.name)}</option>`
    )
    .join('');
}

function getBranchRank(perks, branchId) {
  if (branchId === 'standard') return perks.standard || 0;
  return perks[branchId]?.rank || 0;
}

function getBranchSummary(perks, branchId) {
  if (branchId === 'standard') {
    const r = perks.standard || 0;
    return r > 0 ? `+${r * 2} АТК / +${r * 2} ЗАЩ` : '+2 АТК / +2 ЗАЩ за уровень';
  }
  if (branchId === 'meleeDebuff') {
    const spec = getMeleeDebuffSpec(perks.meleeDebuff);
    if (!spec) return 'Накладывает дебаф в ближнем бою';
    const power =
      spec.defPct > 0
        ? `-${Math.round(spec.defPct * 100)}% ЗАЩ`
        : spec.atkPct > 0
          ? `-${Math.round(spec.atkPct * 100)}% АТК`
          : `-${spec.spdFlat} СКР`;
    return `${spec.label}: ${power} (${spec.turns} х.)`;
  }
  if (branchId === 'ranged') {
    if (perks.ranged.rank <= 0) return 'Линия или всплеск по площади';
    const mult = Math.round(getRangedDamageMult(perks.ranged) * 100);
    const lenNote =
      perks.ranged.mode === 'line'
        ? `, линия ${perks.ranged.rank} гекс.`
        : `, радиус ${perks.ranged.rank} гекс.`;
    return `${mult}% урона${lenNote}`;
  }
  if (branchId === 'magic') {
    if (perks.magic.rank <= 0) return 'Открывает заклинание героя';
    const cd = getMagicCooldown(perks.magic);
    return `Перезарядка: ${cd} х. · от МАГ`;
  }
  if (branchId === 'aura') {
    if (perks.aura.rank <= 0) return 'Пассивный радиус 1–2 гекса';
    const rad = getAuraRadius(perks.aura);
    return `Радиус: ${rad} гекс.`;
  }
  if (branchId === 'creatureSpec') {
    const uid = perks.creatureSpec.unitTypeId;
    const r = perks.creatureSpecs?.[uid] ?? perks.creatureSpec.rank;
    const meta = getCreatureSpecMeta(uid);
    if (meta?.kind === 'enemy') {
      return `Бродячее (ур. ${meta.creatureLevel}, нужен герой ур. ${meta.requiredHeroLevel}) · +10% урон / -8% получ.`;
    }
    return r > 0
      ? `+${r} старт. слот (${meta?.name || ''}), +${r * 10}% статов`
      : 'Перенос резерва на карту с 1 хода';
  }
  return '';
}

export function renderPerkDrawerHtml(hero, scope = 'tavern') {
  normalizeHeroPerks(hero);
  const p = hero.perks;
  const spent = countSpentPerks(hero);
  const canInvest = hero.perkPoints > 0;

  return `
    <div class="perk-drawer" data-perk-scope="${esc(scope)}" data-perk-hero="${esc(hero.id)}">
      <div class="perk-drawer-head tabular">
        <span>Ветки перков · вложено ${spent}</span>
        <span class="${canInvest ? 'gold' : 'muted'}">
          Очков развития: <strong>${hero.perkPoints}</strong>
        </span>
      </div>
      <div class="perk-grid">
        ${PERK_BRANCHES.map((branch) => {
          const rank = getBranchRank(p, branch.id);
          const summary = getBranchSummary(p, branch.id);
          let controls = '';

          if (branch.id === 'meleeDebuff') {
            controls = `
              <select class="perk-select" data-perk-opt="${esc(scope)}:${esc(hero.id)}:meleeDebuff:mode" aria-label="Режим дебафа">
                ${renderOptions(MELEE_DEBUFF_MODES, p.meleeDebuff.mode)}
              </select>
            `;
          } else if (branch.id === 'ranged') {
            controls = `
              <select class="perk-select" data-perk-opt="${esc(scope)}:${esc(hero.id)}:ranged:mode" aria-label="Режим выстрела">
                ${renderOptions(RANGED_MODES, p.ranged.mode)}
              </select>
            `;
          } else if (branch.id === 'magic') {
            controls = `
              <select class="perk-select" data-perk-opt="${esc(scope)}:${esc(hero.id)}:magic:mode" aria-label="Подтип магии">
                ${renderOptions(MAGIC_SUBTYPES, p.magic.mode)}
              </select>
            `;
          } else if (branch.id === 'aura') {
            controls = `
              <div class="perk-select-row">
                <select class="perk-select" data-perk-opt="${esc(scope)}:${esc(hero.id)}:aura:mode" aria-label="Тип ауры">
                  ${renderOptions(AURA_MODES, p.aura.mode)}
                </select>
                ${
                  p.aura.mode === 'damage'
                    ? `<select class="perk-select" data-perk-opt="${esc(scope)}:${esc(hero.id)}:aura:element" aria-label="Стихия ауры">
                         ${renderOptions(AURA_ELEMENTS, p.aura.element)}
                       </select>`
                    : ''
                }
              </div>
            `;
          } else if (branch.id === 'creatureSpec') {
            const specOpts = ALL_CREATURE_SPEC_IDS.map((id) => {
              const meta = getCreatureSpecMeta(id);
              const label =
                meta?.kind === 'enemy'
                  ? `${meta.name} (ур. ${meta.creatureLevel} · герой ≥ ${meta.requiredHeroLevel})`
                  : meta?.name || id;
              return `<option value="${esc(id)}" ${id === p.creatureSpec.unitTypeId ? 'selected' : ''}>${esc(label)}</option>`;
            }).join('');
            controls = `
              <select class="perk-select" data-perk-opt="${esc(scope)}:${esc(hero.id)}:creatureSpec:unitTypeId" aria-label="Вид существ">
                ${specOpts}
              </select>
            `;
          }

          const specReq =
            branch.id === 'creatureSpec'
              ? getAbilityRequirement(hero, `spec:${p.creatureSpec.unitTypeId}`)
              : { allowed: true, requiredLevel: 1 };
          const canAddThis = canInvest && specReq.allowed;

          return `
            <div class="perk-row ${rank > 0 ? 'active' : ''}">
              <div class="perk-row-main">
                <div class="perk-row-title">
                  <span>${esc(branch.name)}</span>
                  <span class="mono ${rank > 0 ? 'gold' : 'muted'}">ур. ${rank}</span>
                </div>
                <div class="perk-row-sub">${esc(summary)}</div>
                ${controls}
              </div>
              <button
                type="button"
                class="btn-sm perk-plus ${canAddThis ? 'btn-primary' : ''}"
                data-perk-add="${esc(scope)}:${esc(hero.id)}:${esc(branch.id)}"
                title="${specReq.allowed ? esc(branch.desc) : `Требуется уровень героя ≥ ${specReq.requiredLevel}`}"
                ${canAddThis ? '' : 'disabled'}
              >+</button>
            </div>
          `;
        }).join('')}
      </div>
    </div>
  `;
}

export function bindPerkDrawerEvents(container, scope, onInvest, onOption) {
  container.querySelectorAll(`[data-perk-add^="${scope}:"]`).forEach((btn) => {
    btn.addEventListener('click', () => {
      const [, heroId, branchId] = btn.getAttribute('data-perk-add').split(':');
      onInvest(heroId, branchId);
    });
  });

  container.querySelectorAll(`[data-perk-opt^="${scope}:"]`).forEach((sel) => {
    sel.addEventListener('change', () => {
      const [, heroId, branchId, field] = sel.getAttribute('data-perk-opt').split(':');
      onOption(heroId, branchId, field, sel.value);
    });
  });
}
