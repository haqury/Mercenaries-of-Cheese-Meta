/**
 * Реестр доступных 3D-моделей героев (Three.js: .fbx / .glb / .gltf)
 * и временное хранилище локально загруженных тестовых файлов (через blob URL).
 *
 * Чтобы добавить новую модель, достаточно указать путь к файлу в HERO_3D_MODEL_REGISTRY
 * по ID архетипа/роли (например, 'warrior', 'archer', 'healer', 'buffer') или по ID героя.
 * Файл на диске для воина сейчас называется warior.glb (с одной "r").
 */

export const HERO_3D_MODEL_REGISTRY = {
  warrior: 'assets/models/heroes/warior.glb',
  // Примеры для лёгкого добавления новых 3D-моделей:
  // archer: 'assets/models/heroes/archer.glb',
  // healer: 'assets/models/heroes/healer.glb',
  // buffer: 'assets/models/heroes/buffer.glb',
};

/**
 * Временные локальные модели, загруженные пользователем кнопкой «Загрузить .fbx/.glb».
 * Не сохраняются в localStorage (blob URL валиден до перезагрузки страницы).
 */
const testModelStore = new Map();
const registryListeners = new Set();

function notifyListeners(key) {
  for (const fn of registryListeners) {
    try {
      fn(key);
    } catch {
      // ignore listener errors
    }
  }
}

export function onHero3DRegistryChange(listener) {
  if (typeof listener !== 'function') return () => {};
  registryListeners.add(listener);
  return () => registryListeners.delete(listener);
}

function getFileExtension(nameOrUrl = '') {
  const clean = String(nameOrUrl).split('?')[0].split('#')[0].toLowerCase();
  const idx = clean.lastIndexOf('.');
  return idx >= 0 ? clean.slice(idx + 1) : '';
}

function resolveHeroLookupKeys(heroOrKey) {
  if (!heroOrKey) return [];
  if (typeof heroOrKey === 'string') return [heroOrKey];
  const keys = [];
  if (heroOrKey.id) keys.push(heroOrKey.id);
  if (heroOrKey.sourceHeroId && heroOrKey.sourceHeroId !== heroOrKey.id) {
    keys.push(heroOrKey.sourceHeroId);
  }
  if (heroOrKey.role) keys.push(heroOrKey.role);
  return keys;
}

/**
 * Возвращает описание доступной 3D-модели для героя/роли:
 * { url, fileName, ext, isTest, key } или null, если модель не добавлена.
 */
export function getHero3DModelSource(heroOrKey) {
  const keys = resolveHeroLookupKeys(heroOrKey);
  if (keys.length === 0) return null;

  // 1. Сначала проверяем загруженный пользователем локальный тестовый файл по конкретному герою/ключу
  for (const k of keys) {
    const testEntry = testModelStore.get(k);
    if (testEntry) return testEntry;
  }

  // 2. Затем проверяем зарегистрированные модели в репозитории
  for (const k of keys) {
    const regUrl = HERO_3D_MODEL_REGISTRY[k];
    if (typeof regUrl === 'string' && regUrl.trim()) {
      const cleanUrl = regUrl.trim();
      const parts = cleanUrl.split('/');
      return {
        url: cleanUrl,
        fileName: parts[parts.length - 1] || cleanUrl,
        ext: getFileExtension(cleanUrl) || 'fbx',
        isTest: false,
        key: k,
      };
    }
  }

  return null;
}

export function hasHero3DModel(heroOrKey) {
  return Boolean(getHero3DModelSource(heroOrKey));
}

export function registerHero3DModel(key, url) {
  if (!key || !url) return;
  HERO_3D_MODEL_REGISTRY[key] = url;
  notifyListeners(key);
}

/**
 * Регистрирует локальный .fbx/.glb/.gltf файл из <input type="file"> для быстрого теста в браузере.
 * Возвращает созданный descriptor или null, если расширение не поддерживается.
 */
export function setTestHero3DModel(key, file) {
  if (!key || !file) return null;
  const fileName = file.name || 'custom.fbx';
  const ext = getFileExtension(fileName);
  if (!['fbx', 'glb', 'gltf'].includes(ext)) return null;

  const prev = testModelStore.get(key);
  if (prev?.objectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
    try {
      URL.revokeObjectURL(prev.objectUrl);
    } catch {
      // ignore
    }
  }

  const objectUrl =
    typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
      ? URL.createObjectURL(file)
      : '';
  if (!objectUrl) return null;

  const entry = {
    url: objectUrl,
    objectUrl,
    fileName,
    ext,
    isTest: true,
    key,
  };
  testModelStore.set(key, entry);
  notifyListeners(key);
  return entry;
}

export function clearTestHero3DModel(key) {
  if (!key) return;
  const prev = testModelStore.get(key);
  if (prev?.objectUrl && typeof URL !== 'undefined' && URL.revokeObjectURL) {
    try {
      URL.revokeObjectURL(prev.objectUrl);
    } catch {
      // ignore
    }
  }
  if (testModelStore.delete(key)) {
    notifyListeners(key);
  }
}

export function getHero3DModelFallbackTextureCandidates(source) {
  if (!source || source.isTest || !source.url) return [];
  const base = source.url.replace(/\.[^/.]+$/, '');
  const dir = source.url.includes('/') ? source.url.slice(0, source.url.lastIndexOf('/') + 1) : '';
  const stem = base.includes('/') ? base.slice(base.lastIndexOf('/') + 1) : base;
  const list = [
    `${stem}_color.png`,
    `${stem}_color.jpg`,
    `${stem}_albedo.png`,
    `${stem}_diffuse.png`,
    `${stem}.png`,
  ];
  // Поддерживаем популярное альтернативное написание warior <-> warrior
  if (stem === 'warior') {
    list.push('warrior_color.png', 'warrior_color.jpg', 'warrior_albedo.png', 'warrior_diffuse.png', 'warrior.png');
  } else if (stem === 'warrior') {
    list.push('warior_color.png', 'warior_color.jpg', 'warior_albedo.png', 'warior_diffuse.png', 'warior.png');
  }
  return list.map((name) => ({ name, url: `${dir}${name}` }));
}
