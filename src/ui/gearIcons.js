/**
 * Компактные встроенные SVG-иконки экипировки, обуви, маунтов и расходников.
 */

export function renderHelmetIconSvg(helmetType) {
  switch (helmetType) {
    case 'knight_helm':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c3.8 0 6.5 2.7 6.5 6.8v4.2c0 2.5-1.5 4.8-3.8 6L12 21l-2.7-1.5c-2.3-1.2-3.8-3.5-3.8-6V9.3C5.5 5.2 8.2 2.5 12 2.5z" fill="#9ea7b0" stroke="#2c3238" stroke-width="1.4"/><path d="M8 11h8M12 6.5v10" stroke="#262b30" stroke-width="1.5" stroke-linecap="round"/><path d="M12 2.5c1.8-.9 3.6-.5 4.7.8" fill="none" stroke="#c94b45" stroke-width="2" stroke-linecap="round"/></svg>`;
    case 'ranger_hood':
    case 'hood':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c4.6 0 7.6 3.5 7.6 8.3 0 4.4-2.1 7.8-4.5 9.2L12 18.4l-3.1 2.1c-2.4-1.4-4.5-4.8-4.5-9.2C4.4 6.5 7.4 3 12 3z" fill="#3a7d58" stroke="#183827" stroke-width="1.4"/><path d="M12 6.8c2.4 0 4 2.1 4 4.8 0 2.4-1.3 4.3-4 5.2-2.7-.9-4-2.8-4-5.2 0-2.7 1.6-4.8 4-4.8z" fill="#1e2420"/></svg>`;
    case 'mage_circlet':
    case 'circlet':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.2 14.5c2.2-2.5 5-3.7 7.8-3.7s5.6 1.2 7.8 3.7l-1.3 2.5c-2-1.8-4.2-2.6-6.5-2.6s-4.5.8-6.5 2.6z" fill="#d9b25a" stroke="#5e4314" stroke-width="1.2"/><polygon points="12,6.5 14.8,11.2 12,14.8 9.2,11.2" fill="#70b8ff" stroke="#1f3e61" stroke-width="1.2"/></svg>`;
    case 'iron_helm':
    case 'open_helm':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 12.2C5.5 7.4 8.3 4 12 4s6.5 3.4 6.5 8.2V17l-2.6 2-1.6-5.2h-4.6L8.1 19l-2.6-2z" fill="#a8b1ba" stroke="#2c3238" stroke-width="1.4"/><path d="M12 4v6.5" stroke="#d9b45d" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8" stroke="#5e6861" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
}

export function renderArmorIconSvg(armorType) {
  switch (armorType) {
    case 'heavy':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 6.5l3.5-2h7L19 6.5l2 4.5-3 1.5v7H6v-7L3 11z" fill="#8b96a0" stroke="#252b30" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 4.5v15M8 9.5h8" stroke="#d8b45c" stroke-width="1.2"/></svg>`;
    case 'light':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6.2l3.2-1.7h5.6L18 6.2l1.8 4-2.5 1.3v8H6.7v-8L4.2 10.2z" fill="#8c5a37" stroke="#332011" stroke-width="1.4" stroke-linejoin="round"/><path d="M7.5 12h9M12 5v14" stroke="#c9a168" stroke-width="1.1"/></svg>`;
    case 'robe':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5l2.5-1.5h5L17 5l2.5 5-2.5 1.5L18.5 20h-13L7 11.5 4.5 10z" fill="#3a5e8f" stroke="#18273d" stroke-width="1.4" stroke-linejoin="round"/><path d="M12 3.8v16.2" stroke="#e0bc68" stroke-width="1.4"/><path d="M9.5 14h5" stroke="#8ec8ff" stroke-width="1.2"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="4" fill="#525a54"/></svg>`;
  }
}

export function renderBootsIconSvg(bootsType) {
  const color =
    bootsType === 'plate_greaves'
      ? '#9ea7b0'
      : bootsType === 'wind_boots'
        ? '#58a8c4'
        : bootsType === 'scout_boots'
          ? '#4f7a52'
          : bootsType === 'leather_boots'
            ? '#8f5a38'
            : null;
  if (!color) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8" stroke="#5e6861" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 4h5v9l4.5 1.8c1 .4 1.5 1.4 1.5 2.4V19H6.5v-3.5L8 13V4z" fill="${color}" stroke="#231c15" stroke-width="1.3" stroke-linejoin="round"/><path d="M6.5 16.5h12.5" stroke="#e0bc68" stroke-width="1.1"/></svg>`;
}

export function renderWeaponIconSvg(type) {
  switch (type) {
    case 'sword':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.5 3.5l-9.2 9.2-2.8-2.8-1.4 1.4 2.8 2.8-3.4 3.4 2 2 3.4-3.4 2.8 2.8 1.4-1.4-2.8-2.8 9.2-9.2z" fill="#cbd5dc" stroke="#22282d" stroke-width="1.2" stroke-linejoin="round"/><path d="M17.5 4.5l-7 7" stroke="#f5f8fa" stroke-width="1.2"/></svg>`;
    case 'axe':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 19.5l9.5-13" stroke="#8a5e36" stroke-width="2.6" stroke-linecap="round"/><path d="M11 5.5c4.5-1.5 7.5.5 8.5 4.2-2.2 1.6-4.8 1.8-7.4.6z" fill="#b4bec7" stroke="#22282d" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
    case 'dagger':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M17.5 6.5l-6.5 6.5-2.2-2.2-1.2 1.2 2.2 2.2-3 3 1.8 1.8 3-3 2.2 2.2 1.2-1.2-2.2-2.2 6.5-6.5z" fill="#d5dfe6" stroke="#22282d" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
    case 'bow':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7.5 4c6.5 2 8.5 6 8.5 8s-2 6-8.5 8" fill="none" stroke="#9b6c3c" stroke-width="2.4" stroke-linecap="round"/><path d="M7.5 4.5v15" stroke="#e4dcc4" stroke-width="1.2"/><path d="M5 12h13.5M15.5 9.5l3 2.5-3 2.5" fill="none" stroke="#e8eef5" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
    case 'staff':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 19.5l8.5-12.5" stroke="#7c5432" stroke-width="2.4" stroke-linecap="round"/><polygon points="17.2,3.5 20,6.5 17.2,9.5 14.4,6.5" fill="#70bfff" stroke="#1e3c5c" stroke-width="1.2"/></svg>`;
    case 'wand':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 18.5l9.2-9.2" stroke="#9e6d3f" stroke-width="2.2" stroke-linecap="round"/><path d="M15.7 9.3l2.3-2.3" stroke="#d9c69e" stroke-width="2.4" stroke-linecap="round"/><circle cx="18.2" cy="5.8" r="2.2" fill="#9ed4ff" stroke="#1f3e5e" stroke-width="1.1"/><path d="M18.2 1.8v1.5M22.2 5.8h-1.5M14.2 5.8h1.5" stroke="#d6f0ff" stroke-width="1.1" stroke-linecap="round"/></svg>`;
    case 'shield':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3l7.2 2.8v5.5c0 4.8-3 8.1-7.2 9.7-4.2-1.6-7.2-4.9-7.2-9.7V5.8z" fill="#8f9aa3" stroke="#22282d" stroke-width="1.3"/><path d="M12 5.5v12M8.2 10h7.6" stroke="#e0bc66" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    case 'tome':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="4" width="12" height="16" rx="1.8" fill="#78303b" stroke="#221014" stroke-width="1.3"/><circle cx="12" cy="11" r="2.8" fill="#6fbaff" stroke="#e0bc66" stroke-width="1.2"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8" stroke="#5e6861" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
}

export function renderGlovesIconSvg(glovesType) {
  const color =
    glovesType === 'iron_gauntlets'
      ? '#8f9aa3'
      : glovesType === 'ranger_gloves'
        ? '#4f7a52'
        : glovesType === 'mage_gloves'
          ? '#5a78b8'
          : glovesType === 'leather_gloves'
            ? '#8f5a38'
            : null;
  if (!color) {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8" stroke="#5e6861" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 11V6.5a1 1 0 0 1 2 0V10h1V5a1 1 0 0 1 2 0v5h1V5.5a1 1 0 0 1 2 0V10h1V7a1 1 0 0 1 2 0v7.5c0 2.8-2 5-4.8 5H10c-2.5 0-4.2-1.8-4.5-4.2L5 12a1 1 0 0 1 2-.5z" fill="${color}" stroke="#231c15" stroke-width="1.2" stroke-linejoin="round"/><path d="M6.5 16h10.5" stroke="#e0bc68" stroke-width="1.1"/></svg>`;
}

export function renderMountIconSvg(mountType) {
  switch (mountType) {
    case 'horse':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 17v-5l3-4 5-2 2.5-2.5 2 1-1 3.5 3 2-1.5 2-2.5-1-1.5 6h-2v-4H9v4z" fill="#8f5a38" stroke="#2c1a0e" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
    case 'wolf':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 17.5l1.5-5 4-3 5-1 1-3 2 2 2.5 1.5-1.5 2.5-2-.5-1 6.5h-2v-4h-5v4z" fill="#7e8891" stroke="#22272c" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
    case 'bear':
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 18v-5.5c0-3 2.5-5.5 6-5.5h3.5l2.5-2 2 1.5v3l2 2.5-2 2h-1.5v4h-2.5v-3.5h-5V18z" fill="#6e482c" stroke="#26170b" stroke-width="1.2" stroke-linejoin="round"/></svg>`;
    default:
      return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8" stroke="#5e6861" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  }
}

export function renderConsumableIconSvg(item) {
  const kind = item?.kind || '';
  const color = item?.color || '#d9a44a';
  if (kind === 'heal_hp' || kind === 'restore_mp') {
    return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.5 3h5v2.5l-1 1.5v2.2c2.8 1 4.5 3.6 4.5 6.3 0 3.2-2.6 5.5-6 5.5s-6-2.3-6-5.5c0-2.7 1.7-5.3 4.5-6.3V7l-1-1.5V3z" fill="${color}" stroke="#1c1814" stroke-width="1.3"/><path d="M9 14.5c.8-1 2.2-1.5 3.5-1.2" stroke="rgba(255,255,255,0.65)" stroke-width="1.4" stroke-linecap="round" fill="none"/></svg>`;
  }
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 4.5h11v15h-11z" fill="#e6d3a5" stroke="#4a341c" stroke-width="1.3"/><circle cx="12" cy="12" r="3.4" fill="${color}" stroke="#332011" stroke-width="1.1"/><path d="M5 5h14M5 19h14" stroke="#8a5e36" stroke-width="2" stroke-linecap="round"/></svg>`;
}

export function renderItemIconSvg(item) {
  if (!item) return `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 12h8" stroke="#5e6861" stroke-width="1.8" stroke-linecap="round"/></svg>`;
  if (item.slot === 'consumable') return renderConsumableIconSvg(item);
  if (item.slot === 'weapon') {
    if (item.isMount || ['horse', 'wolf', 'bear'].includes(item.weaponType)) {
      return renderMountIconSvg(item.weaponType || item.mountType || 'horse');
    }
    return renderWeaponIconSvg(item.weaponType || 'sword');
  }
  if (item.slot === 'offhand') return renderWeaponIconSvg(item.itemType || 'shield');
  if (item.slot === 'armor') return renderArmorIconSvg(item.armorType || 'heavy');
  if (item.slot === 'helmet') return renderHelmetIconSvg(item.helmetType || 'knight_helm');
  if (item.slot === 'boots') return renderBootsIconSvg(item.bootsType || 'leather_boots');
  if (item.slot === 'gloves') return renderGlovesIconSvg(item.glovesType || 'leather_gloves');
  if (item.slot === 'mount') return renderMountIconSvg(item.mountType || 'horse');
  return `<svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="12,3 20,12 12,21 4,12" fill="#e0bc66" stroke="#3b2612" stroke-width="1.3"/></svg>`;
}
