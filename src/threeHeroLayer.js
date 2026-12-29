/**
 * Гибридный 3D-слой отображения героев на Three.js (CDN importmap: three + addons).
 * - Автомасштабирование моделей из сантиметров Mixamo к росту ~2.15 мировых единиц.
 * - Коррекция материалов Hunyuan3D + Mixamo (metalness = 0.25, roughness = 0.55) и яркий тёплый студийный свет.
 * - Подстановка запасной текстуры из assets/models/heroes/ (без 404 через /api/hero-3d-assets).
 * - Общая библиотека анимаций Mixamo (Without Skin) через AnimationMixer по нормализованным именам костей.
 * - Сокеты оружия на костях RightHand (меч/топор/посох/кинжал/жезл) и LeftHand (щит наружу, лук дугой вперёд).
 * - Прозрачный WebGL-оверлей (pointer-events: none), синхронизированный с 2D-канвасом арены и таверны.
 */

import {
  getHero3DModelFallbackTextureCandidates,
  getHero3DModelSource,
} from './hero3dRegistry.js';

const HERO_WORLD_HEIGHT = 2.15;
const SOFTWARE_GL_RE = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i;

let threeDepsPromise = null;
let assetManifestPromise = null;
let sharedAnimClipsPromise = null;

// Кэш базовых загруженных моделей: url -> Promise<ModelAsset>
const modelAssetCache = new Map();
// Кэш текстур: url -> Promise<THREE.Texture | null>
const textureCache = new Map();

function loadThreeDeps() {
  if (threeDepsPromise) return threeDepsPromise;
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.reject(new Error('Three.js доступен только в браузере.'));
  }
  threeDepsPromise = Promise.all([
    import('three'),
    import('three/addons/loaders/FBXLoader.js'),
    import('three/addons/loaders/GLTFLoader.js'),
    import('three/addons/utils/SkeletonUtils.js'),
    import('three/addons/environments/RoomEnvironment.js'),
  ]).then(([THREE, fbxMod, gltfMod, skelMod, envMod]) => {
    loadStudioLightingEnvCache.RoomEnvironment = envMod.RoomEnvironment;
    return {
      THREE,
      FBXLoader: fbxMod.FBXLoader,
      GLTFLoader: gltfMod.GLTFLoader,
      SkeletonUtils: skelMod,
      RoomEnvironment: envMod.RoomEnvironment,
    };
  });
  threeDepsPromise.catch(() => {
    threeDepsPromise = null;
  });
  return threeDepsPromise;
}

function fetchHero3DAssetManifest() {
  if (assetManifestPromise) return assetManifestPromise;
  if (typeof fetch !== 'function') {
    assetManifestPromise = Promise.resolve({ models: [], textures: [], animations: [] });
    return assetManifestPromise;
  }
  assetManifestPromise = fetch('/api/hero-3d-assets', { cache: 'no-cache' })
    .then((res) => (res.ok ? res.json() : { models: [], textures: [], animations: [] }))
    .then((data) => ({
      models: Array.isArray(data?.models) ? data.models : [],
      textures: Array.isArray(data?.textures) ? data.textures : [],
      animations: Array.isArray(data?.animations) ? data.animations : [],
    }))
    .catch(() => ({ models: [], textures: [], animations: [] }));
  return assetManifestPromise;
}

function detectSoftwareGl(gl) {
  if (!gl) return false;
  try {
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    if (dbg) {
      const rendererStr = String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) || '');
      if (SOFTWARE_GL_RE.test(rendererStr)) return true;
    }
    const fallbackStr = String(gl.getParameter(gl.RENDERER) || '');
    return SOFTWARE_GL_RE.test(fallbackStr);
  } catch {
    return false;
  }
}

function normalizeBoneKey(name = '') {
  return String(name)
    .toLowerCase()
    .replace(/^.*\|/, '')
    .replace(/^.*:/, '')
    .replace(/^mixamorig\d*_?/, '')
    .replace(/^armature_?/, '')
    .replace(/[^a-z0-9]/g, '');
}

function classifyAnimationName(rawName = '') {
  const s = String(rawName).toLowerCase();
  if (/idle|stand|breath|wait|стойк/.test(s)) return 'idle';
  if (/walk|run|move|stride|march|jog|ходьб|бег/.test(s)) return 'walk';
  if (/shoot|bow|arrow|arch|fire|ranged|выстрел/.test(s)) return 'ranged';
  if (/cast|spell|magic|heal|buff|каст/.test(s)) return 'cast';
  if (/hit|impact|damage|hurt|react|pain|урон/.test(s)) return 'hit';
  if (/death|die|dead|fall|смерт/.test(s)) return 'death';
  if (/attack|slash|swing|strike|punch|melee|sword|удар|атак/.test(s)) return 'attack';
  return null;
}

function createStudioLightingRig(THREE, scene, renderer, isSoftwareGl) {
  const disposables = [];
  scene.background = null;

  try {
    const { RoomEnvironment } = loadStudioLightingEnvCache;
    if (RoomEnvironment && renderer) {
      const pmrem = new THREE.PMREMGenerator(renderer);
      const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      scene.environment = envTex;
      if ('environmentIntensity' in scene) scene.environmentIntensity = 1.0;
      disposables.push(() => {
        scene.environment = null;
        envTex.dispose();
        pmrem.dispose();
      });
    }
  } catch {
    // ignore PMREM errors on restricted WebGL contexts
  }

  // Минимальный AmbientLight (≤ 0.25), чтобы не размывать контраст теней и металлических бликов
  const ambient = new THREE.AmbientLight(0xffffff, 0.22);
  scene.add(ambient);

  // Трёхточечная студийная схема освещения:
  // 1) Ключевой тёплый свет сверху-слева-спереди
  const keyLight = new THREE.DirectionalLight(0xfff0dd, 2.2);
  keyLight.position.set(-3, 5, 4);
  if (!isSoftwareGl) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.bias = -0.0006;
    keyLight.shadow.normalBias = 0.03;
  }
  scene.add(keyLight);

  // 2) Холодный заполняющий свет справа
  const fillLight = new THREE.DirectionalLight(0x88aadd, 0.7);
  fillLight.position.set(4, 2, 2);
  scene.add(fillLight);

  // 3) Тёплый контровой свет сзади для подсветки контура лат и плюмажа
  const rimLight = new THREE.DirectionalLight(0xffd29d, 1.5);
  rimLight.position.set(0, 4, -4);
  scene.add(rimLight);

  return () => {
    for (const d of disposables) d();
    scene.remove(ambient, keyLight, fillLight, rimLight);
  };
}

const loadStudioLightingEnvCache = { RoomEnvironment: null };

function configureRendererDefaults(THREE, renderer, isSoftwareGl) {
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setClearColor(0x000000, 0);
  if (!isSoftwareGl) {
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  } else {
    renderer.shadowMap.enabled = false;
  }
}

function loadTextureSafe(THREE, url) {
  if (!url) return Promise.resolve(null);
  if (textureCache.has(url)) return textureCache.get(url);
  const p = new Promise((resolve) => {
    const loader = new THREE.TextureLoader();
    loader.load(
      url,
      (tex) => {
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.needsUpdate = true;
        resolve(tex);
      },
      undefined,
      () => resolve(null)
    );
  });
  textureCache.set(url, p);
  return p;
}

async function resolveFallbackTexture(THREE, source) {
  if (!source || source.isTest) return null;
  const manifest = await fetchHero3DAssetManifest();
  if (!manifest.textures.length) return null;
  const availSet = new Set(manifest.textures.map((t) => t.toLowerCase()));
  const candidates = getHero3DModelFallbackTextureCandidates(source);
  for (const c of candidates) {
    if (availSet.has(c.name.toLowerCase())) {
      const match = manifest.textures.find((t) => t.toLowerCase() === c.name.toLowerCase()) || c.name;
      const dir = source.url.includes('/') ? source.url.slice(0, source.url.lastIndexOf('/') + 1) : '';
      return loadTextureSafe(THREE, `${dir}${match}`);
    }
  }
  return null;
}

let cachedFallbackSteelClothTex = null;

/**
 * Процедурная светлая текстура матовой стали и ткани (используется только если
 * в .fbx нет встроенной карты и рядом в папке не найдено *_color.png / *_albedo.png).
 */
function getFallbackSteelClothTexture(THREE) {
  if (cachedFallbackSteelClothTex) return cachedFallbackSteelClothTex;
  if (typeof document === 'undefined') return null;

  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;

  // Базовый светлый стально-льняной градиент
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#d8dde3');
  grad.addColorStop(0.5, '#c5ccd4');
  grad.addColorStop(1, '#dce0e6');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Лёгкий шум и фактура переплетения ткани / шлифованной стали
  for (let y = 0; y < size; y += 2) {
    const wave = Math.sin(y * 0.25) * 6;
    ctx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(92,98,108,0.08)';
    ctx.fillRect(0, y, size, 1);
    if (y % 16 === 0) {
      ctx.fillStyle = 'rgba(220,192,130,0.09)';
      ctx.fillRect(0, y + Math.round(wave * 0.2), size, 2);
    }
  }
  for (let x = 0; x < size; x += 6) {
    ctx.fillStyle = x % 12 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(80,86,96,0.06)';
    ctx.fillRect(x, 0, 2, size);
  }
  // Диагональные блики шлифовки металла
  ctx.strokeStyle = 'rgba(255,255,255,0.14)';
  ctx.lineWidth = 1;
  for (let i = -size; i < size * 2; i += 14) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i - size * 0.45, size);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.needsUpdate = true;
  cachedFallbackSteelClothTex = tex;
  return tex;
}

function fixHunyuanMixamoMaterial(THREE, oldMat, fallbackTex, maxAniso = 4) {
  const colorMap = oldMat?.map || fallbackTex || getFallbackSteelClothTexture(THREE) || null;
  if (colorMap) {
    colorMap.colorSpace = THREE.SRGBColorSpace;
    colorMap.anisotropy = Math.min(4, maxAniso);
    colorMap.needsUpdate = true;
  }

  // Студийный PBR-материал тёмной полированной стали (как в рендере Hunyuan3D):
  // сохраняем оригинальную текстуру map, усиливаем отражение RoomEnvironment и контрастные блики.
  const cleanMat = new THREE.MeshStandardMaterial({
    name: oldMat?.name || 'hero_studio_steel',
    map: colorMap,
    color: new THREE.Color(0xffffff),
    metalness: 0.72,
    roughness: 0.34,
    envMapIntensity: 1.35,
    metalnessMap: null,
    roughnessMap: null,
    aoMap: null,
    vertexColors: false,
    side: THREE.DoubleSide,
  });
  cleanMat.needsUpdate = true;

  if (oldMat && oldMat !== cleanMat && typeof oldMat.dispose === 'function') {
    oldMat.dispose();
  }

  return cleanMat;
}

function stripNonRenderableNodes(root) {
  if (!root) return;
  const toRemove = [];
  root.traverse((obj) => {
    if (obj === root) return;
    if (obj.isCamera || obj.isLight) {
      toRemove.push(obj);
    }
  });
  for (const obj of toRemove) {
    if (obj.parent) obj.parent.remove(obj);
  }
}

/**
 * Вычисляет точный мировой Box3 по реальным (в т.ч. деформированным скелетом) вершинам мешей.
 * Обычный Box3.setFromObject() на Mixamo FBX с SkinnedMesh + embedded AnimationStack может
 * сильно искажать высоту из-за bind-pose, костей, камер и источников света из Blender.
 */
function computePosedMeshBounds(THREE, root, relativeToParent = false) {
  root.updateMatrixWorld(true);
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  const invParent =
    relativeToParent && root.parent ? new THREE.Matrix4().copy(root.parent.matrixWorld).invert() : null;
  const mat = new THREE.Matrix4();
  let found = false;

  root.traverse((obj) => {
    if (!obj.isMesh || !obj.visible) return;
    const posAttr = obj.geometry?.attributes?.position;
    if (!posAttr || posAttr.count === 0) return;

    if (obj.isSkinnedMesh && obj.skeleton) {
      obj.skeleton.update();
    }

    if (invParent) {
      mat.multiplyMatrices(invParent, obj.matrixWorld);
    } else {
      mat.copy(obj.matrixWorld);
    }

    // Берём достаточно плотную выборку вершин (для warior.fbx ~11k вершин — шаг 1–2 мгновенный)
    const step = posAttr.count > 16000 ? Math.ceil(posAttr.count / 12000) : 1;
    for (let i = 0; i < posAttr.count; i += step) {
      v.fromBufferAttribute(posAttr, i);
      if (obj.isSkinnedMesh && typeof obj.applyBoneTransform === 'function') {
        obj.applyBoneTransform(i, v);
      }
      v.applyMatrix4(mat);
      if (Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z)) {
        box.expandByPoint(v);
        found = true;
      }
    }
  });

  if (!found) {
    box.setFromObject(root);
  }
  return box;
}

function normalizeAndGroundModel(THREE, root, targetHeight = HERO_WORLD_HEIGHT, idleClip = null) {
  stripNonRenderableNodes(root);

  // Если в самом FBX/GLB есть встроенная анимация (например mixamo.com, которая поднимает Hips на +91.8 см),
  // прокручиваем её на кадр 0, чтобы замерить реальный рост и положение подошв в позе анимации.
  let tempMixer = null;
  if (idleClip) {
    try {
      tempMixer = new THREE.AnimationMixer(root);
      const act = tempMixer.clipAction(idleClip);
      act.play();
      tempMixer.setTime(0);
      root.updateMatrixWorld(true);
    } catch {
      tempMixer = null;
    }
  }

  const box = computePosedMeshBounds(THREE, root);
  const size = new THREE.Vector3();
  box.getSize(size);

  const height = Number.isFinite(size.y) && size.y > 0.001 ? size.y : 1;
  const scaleFactor = targetHeight / height;

  const wrapper = new THREE.Group();
  wrapper.name = 'hero_3d_normalized_root';
  root.scale.multiplyScalar(scaleFactor);
  wrapper.add(root);
  wrapper.updateMatrixWorld(true);

  const groundedBox = computePosedMeshBounds(THREE, wrapper);
  const groundedCenter = new THREE.Vector3();
  groundedBox.getCenter(groundedCenter);

  // Центрируем строго по X/Z и ставим подошвы ровно на y = 0
  root.position.x -= groundedCenter.x;
  root.position.z -= groundedCenter.z;
  root.position.y -= groundedBox.min.y;
  wrapper.updateMatrixWorld(true);

  if (tempMixer) {
    tempMixer.stopAllAction();
    tempMixer.uncacheRoot(root);
  }

  return { wrapper, scaleFactor };
}

function loadRawModel(deps, source) {
  const { THREE, FBXLoader, GLTFLoader } = deps;
  const ext = (source.ext || 'fbx').toLowerCase();
  const manager = new THREE.LoadingManager();

  // Временно подавляем 404 только для несуществующих внешних текстур внутри Mixamo FBX,
  // т.к. мы аккуратно подставляем sidecar-текстуру или чистый базовый PBR-материал.
  manager.onError = () => {};

  if (ext === 'glb' || ext === 'gltf') {
    const loader = new GLTFLoader(manager);
    return new Promise((resolve, reject) => {
      loader.load(
        source.url,
        (gltf) => {
          resolve({
            scene: gltf.scene || gltf.scenes?.[0],
            animations: Array.isArray(gltf.animations) ? gltf.animations : [],
          });
        },
        undefined,
        reject
      );
    });
  }

  const loader = new FBXLoader(manager);
  return new Promise((resolve, reject) => {
    loader.load(
      source.url,
      (fbx) => {
        resolve({
          scene: fbx,
          animations: Array.isArray(fbx.animations) ? fbx.animations : [],
        });
      },
      undefined,
      reject
    );
  });
}

async function getSharedExternalAnimations() {
  if (sharedAnimClipsPromise) return sharedAnimClipsPromise;
  sharedAnimClipsPromise = (async () => {
    const deps = await loadThreeDeps();
    const manifest = await fetchHero3DAssetManifest();
    const clipsByState = {};
    if (!manifest.animations.length) return clipsByState;

    await Promise.all(
      manifest.animations.map(async (fileName) => {
        const ext = fileName.includes('.') ? fileName.slice(fileName.lastIndexOf('.') + 1).toLowerCase() : 'fbx';
        try {
          const raw = await loadRawModel(deps, {
            url: `assets/models/animations/${fileName}`,
            fileName,
            ext,
            isTest: false,
          });
          if (!raw.animations.length) return;
          for (const clip of raw.animations) {
            const state = classifyAnimationName(fileName) || classifyAnimationName(clip.name);
            if (state && !clipsByState[state]) {
              clipsByState[state] = clip;
            }
          }
        } catch {
          // Игнорируем повреждённые или необязательные файлы анимаций
        }
      })
    );
    return clipsByState;
  })();
  return sharedAnimClipsPromise;
}

async function loadModelAsset(source) {
  const cacheKey = `${source.url}::${source.ext}`;
  if (modelAssetCache.has(cacheKey)) return modelAssetCache.get(cacheKey);

  const promise = (async () => {
    const deps = await loadThreeDeps();
    const { THREE } = deps;
    loadStudioLightingEnvCache.RoomEnvironment = deps.RoomEnvironment;

    const [raw, fallbackTex] = await Promise.all([
      loadRawModel(deps, source),
      resolveFallbackTexture(THREE, source),
    ]);

    if (!raw?.scene) {
      throw new Error(`Пустая 3D-модель: ${source.fileName}`);
    }

    stripNonRenderableNodes(raw.scene);

    raw.scene.traverse((obj) => {
      if (!obj.isMesh) return;
      obj.castShadow = true;
      obj.receiveShadow = true;
      if (Array.isArray(obj.material)) {
        obj.material = obj.material.map((m) => fixHunyuanMixamoMaterial(THREE, m, fallbackTex, 4));
      } else {
        obj.material = fixHunyuanMixamoMaterial(THREE, obj.material, fallbackTex, 4);
      }
    });

    const embeddedClips = {};
    for (const clip of raw.animations || []) {
      const cls = classifyAnimationName(clip.name);
      const dur = Number(clip.duration || 0);
      // Пропускаем короткие 2-кадровые заглушки (напр. T-pose `mixamo.com` длительностью ~0.067s),
      // чтобы они не перебивали естественную расслабленную боевую стойку модели.
      const isShortTPoseStub = !cls && dur <= 0.25;
      if (isShortTPoseStub) continue;
      if (cls && !embeddedClips[cls]) {
        embeddedClips[cls] = clip;
      } else if (!embeddedClips.idle && dur > 0.25) {
        embeddedClips.idle = clip;
      }
    }

    const previewIdleClip = embeddedClips.idle || null;
    const { wrapper, scaleFactor } = normalizeAndGroundModel(THREE, raw.scene, HERO_WORLD_HEIGHT, previewIdleClip);

    return {
      source,
      template: wrapper,
      scaleFactor,
      embeddedClips,
    };
  })();

  modelAssetCache.set(cacheKey, promise);
  promise.catch(() => {
    modelAssetCache.delete(cacheKey);
  });
  return promise;
}

/**
 * Перепривязывает треки AnimationClip по нормализованным именам костей скелета героя,
 * чтобы общие Mixamo-анимации ("Without Skin") работали с любым скелетом.
 */
function retargetClipToSkeleton(THREE, clip, boneNameMap) {
  if (!clip) return null;
  const tracks = [];
  for (const track of clip.tracks || []) {
    const dotIdx = track.name.indexOf('.');
    if (dotIdx <= 0) continue;
    const rawNodeName = track.name.slice(0, dotIdx);
    const prop = track.name.slice(dotIdx + 1);
    const norm = normalizeBoneKey(rawNodeName);
    const matchedName = boneNameMap.get(norm);
    if (!matchedName) continue;
    // Пропускаем scale-треки Mixamo, чтобы не исказить масштаб модели в мировых единицах
    if (prop === 'scale') continue;
    const cloned = track.clone();
    cloned.name = `${matchedName}.${prop}`;
    // Для корневой кости (hips) убираем горизонтальное смещение (X/Z),
    // чтобы герой оставался строго в центре своего гекса/пьедестала при проигрывании клипов Mixamo.
    if (norm === 'hips' && prop === 'position' && cloned.values?.length >= 3) {
      const baseX = cloned.values[0];
      const baseZ = cloned.values[2];
      for (let i = 0; i < cloned.values.length; i += 3) {
        cloned.values[i] = baseX;
        cloned.values[i + 2] = baseZ;
      }
    }
    tracks.push(cloned);
  }
  if (!tracks.length) return null;
  return new THREE.AnimationClip(clip.name, clip.duration, tracks);
}

/* ---------------- Утилиты очистки и пустые сокеты для внешних 3D-моделей оружия ---------------- */

function createGoldMat(THREE, color = 0xdfb350) {
  return new THREE.MeshStandardMaterial({ color, metalness: 0.72, roughness: 0.32 });
}

function disposeObjectTree(obj) {
  if (!obj) return;
  obj.traverse((node) => {
    if (node.geometry && typeof node.geometry.dispose === 'function') {
      node.geometry.dispose();
    }
    if (node.material) {
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m && typeof m.dispose === 'function') m.dispose();
      }
    }
  });
}

function createHeroRigInstance(deps, asset, externalClips, heroData) {
  const { THREE, SkeletonUtils } = deps;
  const root = SkeletonUtils.clone(asset.template);
  const boneNameMap = new Map();
  let rightHandBone = null;
  let leftHandBone = null;

  const boneRefs = {};
  const boneRestQuats = {};
  root.traverse((obj) => {
    if (obj.name) {
      const norm = normalizeBoneKey(obj.name);
      if (obj.isBone || norm.includes('hips') || norm.includes('spine') || norm.includes('hand') || norm.includes('leg') || norm.includes('arm') || norm.includes('head') || norm.includes('neck') || norm.includes('shoulder') || norm.includes('foot')) {
        if (!boneNameMap.has(norm)) boneNameMap.set(norm, obj.name);
        if (!boneRefs[norm]) {
          boneRefs[norm] = obj;
          boneRestQuats[norm] = obj.quaternion.clone();
        }
      }
      if (norm === 'righthand' && !rightHandBone) rightHandBone = obj;
      if (norm === 'lefthand' && !leftHandBone) leftHandBone = obj;
    }
  });

  // Вычисляем обратный масштаб кости руки для будущих внешних 3D-моделей оружия/щитов
  const computeSocketScale = (bone) => {
    if (!bone) return 1;
    root.updateMatrixWorld(true);
    const ws = new THREE.Vector3();
    bone.getWorldScale(ws);
    const avg = (Math.abs(ws.x) + Math.abs(ws.y) + Math.abs(ws.z)) / 3;
    return avg > 0.0001 ? 1 / avg : 1;
  };

  const rightSocket = new THREE.Group();
  rightSocket.name = 'hero_socket_right';
  const leftSocket = new THREE.Group();
  leftSocket.name = 'hero_socket_left';

  if (rightHandBone) {
    rightSocket.scale.setScalar(computeSocketScale(rightHandBone));
    rightHandBone.add(rightSocket);
  }
  if (leftHandBone) {
    leftSocket.scale.setScalar(computeSocketScale(leftHandBone));
    leftHandBone.add(leftSocket);
  }

  // Внешние клипы Mixamo ("Without Skin") всегда имеют приоритет над встроенными
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  const mergedClips = { ...asset.embeddedClips, ...externalClips };
  for (const [state, rawClip] of Object.entries(mergedClips)) {
    if (!rawClip) continue;
    const retargeted = retargetClipToSkeleton(THREE, rawClip, boneNameMap);
    if (!retargeted) continue;
    const key = state === '_embedded' ? 'idle' : state;
    if (actions[key]) continue;
    const act = mixer.clipAction(retargeted);
    if (key === 'attack' || key === 'ranged' || key === 'cast' || key === 'hit' || key === 'death') {
      act.setLoop(THREE.LoopOnce, 1);
      act.clampWhenFinished = key === 'death';
    } else {
      act.setLoop(THREE.LoopRepeat, Infinity);
    }
    actions[key] = act;
  }

  const groundYOffsetCache = new Map();
  const baseRootPosY = root.position.y;
  const computeGroundCorrection = (cacheKey) => {
    if (groundYOffsetCache.has(cacheKey)) return groundYOffsetCache.get(cacheKey);
    const savedPosY = root.position.y;
    const savedRotX = root.rotation.x;
    const savedRotZ = root.rotation.z;
    root.position.y = baseRootPosY;
    root.rotation.x = 0;
    root.rotation.z = 0;
    const box = computePosedMeshBounds(THREE, root, true);
    root.position.y = savedPosY;
    root.rotation.x = savedRotX;
    root.rotation.z = savedRotZ;
    const corr = Number.isFinite(box.min.y) ? -box.min.y : 0;
    groundYOffsetCache.set(cacheKey, corr);
    return corr;
  };

  let currentActionKey = null;
  let currentGroundCorr = 0;
  let equippedKey = '';
  const playAction = (state, { instant = false } = {}) => {
    const targetKey = actions[state] ? state : (actions.idle ? 'idle' : null);
    if (!targetKey || targetKey === currentActionKey) return;
    const next = actions[targetKey];
    const prev = currentActionKey ? actions[currentActionKey] : null;
    next.reset().setEffectiveTimeScale(1).setEffectiveWeight(1);
    if (instant || !prev) {
      if (prev && prev !== next) prev.stop();
      next.play();
    } else {
      next.fadeIn(0.14).play();
      if (prev !== next) prev.fadeOut(0.14);
    }
    currentActionKey = targetKey;
  };

  // Процедурные заглушки меча/щита/лука полностью удалены:
  // в сокетах отрисовываются только загруженные внешние 3D-модели оружия/щитов.
  const syncEquipment = (h) => {
    const wt = h?.mainHand?.weaponType || '';
    const ot = h?.offHand?.itemType || '';
    const nextKey = `${wt}|${ot}`;
    if (nextKey === equippedKey) return;
    equippedKey = nextKey;

    while (rightSocket.children.length) {
      disposeObjectTree(rightSocket.children.pop());
    }
    while (leftSocket.children.length) {
      disposeObjectTree(leftSocket.children.pop());
    }
  };

  const tmpEuler = new THREE.Euler();
  const tmpQuat = new THREE.Quaternion();
  const applyBoneDelta = (key, rx, ry, rz) => {
    const bone = boneRefs[key];
    const rest = boneRestQuats[key];
    if (!bone || !rest) return;
    tmpEuler.set(rx, ry, rz);
    tmpQuat.setFromEuler(tmpEuler);
    bone.quaternion.copy(rest).multiply(tmpQuat);
  };

  // Живая боевая стойка (A-pose/idle поверх расслабленных костей, когда внешний idle-клип ещё не добавлен)
  const applyCombatStanceBones = (timeSec) => {
    const breath = Math.sin(timeSec * 2.1);
    const sway = Math.sin(timeSec * 1.15);
    applyBoneDelta('spine', 0.03 + breath * 0.018, sway * 0.025, 0);
    applyBoneDelta('spine1', 0.02 + breath * 0.016, 0, 0);
    applyBoneDelta('spine2', -0.01 + breath * 0.014, 0, 0);
    applyBoneDelta('head', -0.03 - breath * 0.012, -sway * 0.04, 0);
    applyBoneDelta('leftarm', 0.08 + breath * 0.022, 0.05, 0.06);
    applyBoneDelta('rightarm', 0.1 + breath * 0.022, -0.05, -0.06);
    applyBoneDelta('leftforearm', 0.0, 0.0, 0.16 + breath * 0.025);
    applyBoneDelta('rightforearm', 0.0, 0.0, -0.18 - breath * 0.025);
  };

  syncEquipment(heroData);
  if (actions.idle) {
    playAction('idle', { instant: true });
    mixer.update(0);
    currentGroundCorr = computeGroundCorrection('idle');
  } else {
    applyCombatStanceBones(0);
    currentGroundCorr = computeGroundCorrection('__stance__');
  }
  root.position.y = baseRootPosY + currentGroundCorr;

  return {
    root,
    mixer,
    actions,
    sourceUrl: asset.source.url,
    playAction,
    syncEquipment,
    applyMotion(animState, timeSec, animProgress = 0, dt = 0.016) {
      const state = animState || 'idle';
      const hasExactClip = Boolean(actions[state]);
      const prevAction = currentActionKey;
      if (actions[state] || actions.idle) {
        playAction(state);
        mixer.update(dt);
        if (currentActionKey !== prevAction) {
          if (!groundYOffsetCache.has(currentActionKey)) {
            currentGroundCorr = computeGroundCorrection(currentActionKey);
          } else {
            currentGroundCorr = groundYOffsetCache.get(currentActionKey);
          }
        }
      }

      // Процедурная живая боевая стойка / движения поверх скелета, когда нужного Mixamo-клипа нет
      root.rotation.x = 0;
      root.rotation.z = 0;
      let yOffset = baseRootPosY + currentGroundCorr;
      let zOffset = 0;

      if (!hasExactClip && !actions.idle) {
        applyCombatStanceBones(timeSec);
      }

      if (state === 'idle') {
        if (!hasExactClip) {
          yOffset += Math.sin(timeSec * 2.1) * 0.012;
        }
      } else if (state === 'walk') {
        if (!hasExactClip) {
          yOffset += Math.abs(Math.sin(timeSec * 9.5)) * 0.07;
          root.rotation.x = 0.08;
          root.rotation.z = Math.sin(timeSec * 9.5) * 0.035;
        }
      } else if (state === 'attack' || state === 'ranged') {
        const p = Math.max(0, Math.min(1, animProgress || (timeSec % 0.5) / 0.5));
        const swing = Math.sin(p * Math.PI);
        if (!hasExactClip) {
          root.rotation.x = swing * (state === 'ranged' ? -0.05 : 0.2);
          zOffset = swing * (state === 'ranged' ? -0.04 : 0.16);
          applyBoneDelta('rightarm', 0.1 - swing * 0.65, -0.05, -0.06);
          applyBoneDelta('spine1', 0.02 + swing * 0.12, -swing * 0.22, 0);
        }
      } else if (state === 'cast') {
        const p = Math.max(0, Math.min(1, animProgress || (timeSec % 0.5) / 0.5));
        const lift = Math.sin(p * Math.PI);
        if (!hasExactClip) {
          yOffset += lift * 0.05;
          root.rotation.x = -lift * 0.06;
          applyBoneDelta('leftarm', 0.08 - lift * 0.45, 0.05, 0.06);
          applyBoneDelta('rightarm', 0.1 - lift * 0.45, -0.05, -0.06);
        }
      } else if (state === 'hit') {
        const p = Math.max(0, Math.min(1, animProgress || 0.4));
        const recoil = Math.sin(p * Math.PI);
        if (!hasExactClip) {
          root.rotation.x = -recoil * 0.18;
          zOffset = -recoil * 0.12;
        }
      } else if (state === 'death') {
        if (!hasExactClip) {
          const p = Math.max(0, Math.min(1, animProgress || timeSec * 1.8));
          root.rotation.x = -p * 1.25;
        }
      }

      return { yOffset, zOffset };
    },
    dispose() {
      mixer.stopAllAction();
      mixer.uncacheRoot(root);
      while (rightSocket.children.length) disposeObjectTree(rightSocket.children.pop());
      while (leftSocket.children.length) disposeObjectTree(leftSocket.children.pop());
      // Не диспоузим shared geometry/textures из кэша, только локальные материалы сокетов
    },
  };
}

/**
 * Создаёт интерактивное 3D-превью героя в портретном окне (Экран героя / Найм).
 */
export function createHero3DPreview(mountEl, hero, options = {}) {
  if (!mountEl || typeof document === 'undefined') return () => {};
  const source = options.source || getHero3DModelSource(hero);
  if (!source) {
    options.onStatus?.({ status: 'missing' });
    return () => {};
  }

  let disposed = false;
  let rafId = null;
  let renderer = null;
  let cleanupLighting = null;
  let rig = null;
  let dragActive = false;
  let lastPointerX = 0;
  let yawOffset = 0;
  let canvas = null;

  const onPointerDown = (e) => {
    dragActive = true;
    lastPointerX = e.clientX;
  };
  const onPointerMove = (e) => {
    if (!dragActive) return;
    const dx = e.clientX - lastPointerX;
    lastPointerX = e.clientX;
    yawOffset += dx * 0.012;
  };
  const onPointerUp = () => {
    dragActive = false;
  };

  options.onStatus?.({ status: 'loading', fileName: source.fileName });

  (async () => {
    try {
      const [deps, asset, extClips] = await Promise.all([
        loadThreeDeps(),
        loadModelAsset(source),
        getSharedExternalAnimations(),
      ]);
      if (disposed) return;

      const { THREE } = deps;
      const width = Math.max(120, Math.floor(mountEl.clientWidth || options.width || 210));
      const height = Math.max(140, Math.floor(mountEl.clientHeight || options.height || 230));

      canvas = document.createElement('canvas');
      canvas.className = 'hero-3d-preview-canvas';
      canvas.width = width;
      canvas.height = height;
      canvas.style.width = '100%';
      canvas.style.height = '100%';
      canvas.style.display = 'block';
      canvas.style.cursor = 'grab';
      canvas.addEventListener('pointerdown', onPointerDown);
      window.addEventListener('pointermove', onPointerMove);
      window.addEventListener('pointerup', onPointerUp);

      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'default',
      });
      const isSoftwareGl = detectSoftwareGl(renderer.getContext());
      const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
      renderer.setPixelRatio(dpr);
      renderer.setSize(width, height, false);
      configureRendererDefaults(THREE, renderer, isSoftwareGl);

      const scene = new THREE.Scene();
      cleanupLighting = createStudioLightingRig(THREE, scene, renderer, isSoftwareGl);

      const camera = new THREE.PerspectiveCamera(34, width / height, 0.1, 40);
      camera.position.set(0, 1.38, 4.35);
      camera.lookAt(0, 1.02, 0);

      // Аккуратный круглый пьедестал под ногами
      const ped = new THREE.Mesh(
        new THREE.CylinderGeometry(0.72, 0.82, 0.08, 32),
        new THREE.MeshStandardMaterial({ color: 0x3b3022, roughness: 0.72, metalness: 0.25 })
      );
      ped.position.y = -0.04;
      ped.receiveShadow = true;
      scene.add(ped);
      const pedRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.74, 0.022, 8, 32),
        createGoldMat(THREE, 0xdfb350)
      );
      pedRing.rotation.x = Math.PI * 0.5;
      pedRing.position.y = 0.002;
      scene.add(pedRing);

      const holder = new THREE.Group();
      rig = createHeroRigInstance(deps, asset, extClips, hero);
      holder.add(rig.root);
      scene.add(holder);

      mountEl.innerHTML = '';
      mountEl.appendChild(canvas);
      options.onStatus?.({ status: 'ready', fileName: source.fileName, isTest: source.isTest });

      let lastTs = performance.now();
      const renderLoop = (ts) => {
        if (disposed) return;
        const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
        lastTs = ts;
        const t = ts * 0.001;
        const { yOffset, zOffset } = rig.applyMotion('idle', t, 0, dt);
        rig.root.position.set(0, yOffset, zOffset);
        holder.rotation.y = Math.sin(t * 0.45) * 0.24 + yawOffset;
        renderer.render(scene, camera);
        rafId = requestAnimationFrame(renderLoop);
      };
      rafId = requestAnimationFrame(renderLoop);
    } catch (err) {
      if (disposed) return;
      console.warn('3D preview load failed:', err);
      options.onStatus?.({ status: 'error', error: err?.message || 'Не удалось загрузить 3D-модель.' });
    }
  })();

  return () => {
    disposed = true;
    if (rafId) cancelAnimationFrame(rafId);
    if (canvas) canvas.removeEventListener('pointerdown', onPointerDown);
    window.removeEventListener('pointermove', onPointerMove);
    window.removeEventListener('pointerup', onPointerUp);
    if (rig) {
      rig.dispose();
      rig = null;
    }
    if (cleanupLighting) {
      cleanupLighting();
      cleanupLighting = null;
    }
    if (renderer) {
      renderer.dispose();
      renderer = null;
    }
  };
}

/**
 * Создаёт прозрачный WebGL-оверлей (pointer-events: none), синхронизированный с 2D-канвасом
 * боевой арены или таверны по пиксельным координатам (x, footY, drawSize, facing, animState).
 */
export function createScene3DOverlay(containerEl) {
  if (!containerEl || typeof document === 'undefined') {
    return {
      sync() {},
      getReadyIds() {
        return new Set();
      },
      dispose() {},
    };
  }

  let disposed = false;
  let ready = false;
  let initStarted = false;
  let deps = null;
  let extClips = {};
  let renderer = null;
  let scene = null;
  let camera = null;
  let cleanupLighting = null;
  let overlayCanvas = null;
  let curWidth = 0;
  let curHeight = 0;
  let isSoftwareGl = false;

  // unitId -> { holder, rig, loadingUrl, errorUrl }
  const instances = new Map();
  const pendingLoads = new Set();

  const ensureInitialized = async () => {
    if (ready || initStarted || disposed) return;
    initStarted = true;
    try {
      const [loadedDeps, loadedClips] = await Promise.all([
        loadThreeDeps(),
        getSharedExternalAnimations(),
      ]);
      if (disposed) return;
      deps = loadedDeps;
      extClips = loadedClips;
      const { THREE } = deps;
      loadStudioLightingEnvCache.RoomEnvironment = deps.RoomEnvironment;

      overlayCanvas = document.createElement('canvas');
      overlayCanvas.className = 'scene-3d-overlay-canvas';
      overlayCanvas.style.position = 'absolute';
      overlayCanvas.style.inset = '0';
      overlayCanvas.style.width = '100%';
      overlayCanvas.style.height = '100%';
      overlayCanvas.style.pointerEvents = 'none';
      overlayCanvas.style.zIndex = '1';

      renderer = new THREE.WebGLRenderer({
        canvas: overlayCanvas,
        alpha: true,
        antialias: true,
        powerPreference: 'default',
      });
      isSoftwareGl = detectSoftwareGl(renderer.getContext());
      configureRendererDefaults(THREE, renderer, isSoftwareGl);

      scene = new THREE.Scene();
      cleanupLighting = createStudioLightingRig(THREE, scene, renderer, isSoftwareGl);

      camera = new THREE.OrthographicCamera(0, 800, 600, 0, -2000, 2000);
      camera.position.set(0, 0, 1000);
      camera.lookAt(0, 0, 0);

      // Вставляем строго поверх 2D-канваса, но под HTML-бейджами/модалками
      const baseCanvas = containerEl.querySelector('canvas');
      if (baseCanvas && baseCanvas.nextSibling) {
        containerEl.insertBefore(overlayCanvas, baseCanvas.nextSibling);
      } else {
        containerEl.appendChild(overlayCanvas);
      }
      ready = true;
    } catch (err) {
      initStarted = false;
      console.warn('3D scene overlay init failed:', err);
    }
  };

  const ensureInstanceLoaded = (desc) => {
    const source = getHero3DModelSource(desc.hero);
    if (!source) return;
    const existing = instances.get(desc.id);
    if (existing && existing.rig && existing.rig.sourceUrl === source.url) return;
    const loadKey = `${desc.id}::${source.url}`;
    if (pendingLoads.has(loadKey)) return;
    pendingLoads.add(loadKey);

    (async () => {
      try {
        const asset = await loadModelAsset(source);
        if (disposed || !ready || !deps) return;
        const { THREE } = deps;
        const prev = instances.get(desc.id);
        if (prev) {
          scene.remove(prev.holder);
          prev.rig.dispose();
        }
        const holder = new THREE.Group();
        const rig = createHeroRigInstance(deps, asset, extClips, desc.hero);
        holder.add(rig.root);
        scene.add(holder);
        instances.set(desc.id, { holder, rig, sourceUrl: source.url });
      } catch (err) {
        console.warn('3D hero overlay model failed:', source.fileName, err);
      } finally {
        pendingLoads.delete(loadKey);
      }
    })();
  };

  const resize = (w, h) => {
    if (!renderer || !camera || w <= 0 || h <= 0) return;
    if (curWidth === w && curHeight === h) return;
    curWidth = w;
    curHeight = h;
    const dpr = isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 2);
    renderer.setPixelRatio(dpr);
    renderer.setSize(w, h, false);
    camera.left = 0;
    camera.right = w;
    camera.top = 0;
    camera.bottom = -h;
    camera.updateProjectionMatrix();
  };

  return {
    getReadyIds() {
      const ids = new Set();
      if (!ready) return ids;
      for (const [id, inst] of instances.entries()) {
        if (inst?.rig) ids.add(id);
      }
      return ids;
    },

    sync(descriptors, width, height, dt = 0.016, timeSec = 0) {
      if (disposed) return;
      const list = Array.isArray(descriptors) ? descriptors.filter((d) => d && d.hero?.use3DModel && getHero3DModelSource(d.hero)) : [];
      if (list.length === 0) {
        if (ready && renderer && scene && camera) {
          for (const inst of instances.values()) inst.holder.visible = false;
          renderer.clear();
        }
        return;
      }

      if (!ready) {
        ensureInitialized();
        return;
      }

      resize(width, height);
      const activeIds = new Set();

      for (const desc of list) {
        activeIds.add(desc.id);
        ensureInstanceLoaded(desc);
        const inst = instances.get(desc.id);
        if (!inst) continue;

        inst.holder.visible = (desc.alpha ?? 1) > 0.02;
        inst.rig.syncEquipment(desc.hero);

        const scalePx = (desc.drawSize || 120) / HERO_WORLD_HEIGHT * 0.96;
        const altPx = desc.altitude || 0;
        const recoilPx = desc.recoilX || 0;

        inst.holder.scale.set(scalePx, scalePx, scalePx);
        // Позиционируем ноги ровно на 2D-координате (x, footY) с учётом Y-вниз у orthographic камеры
        inst.holder.position.set(desc.x + recoilPx, -(desc.footY - altPx), desc.footY * 0.1);

        // Поворот лицом в сторону цели/взгляда: вправо (+1) -> ~+62°, влево (-1) -> ~-62°
        const facing = desc.facing < 0 ? -1 : 1;
        const targetYaw = typeof desc.yaw === 'number' ? desc.yaw : facing * 0.88;
        inst.holder.rotation.set(0.18, targetYaw, 0);

        const { yOffset, zOffset } = inst.rig.applyMotion(
          desc.animState || 'idle',
          timeSec,
          desc.animProgress || 0,
          Math.min(0.05, Math.max(0.001, dt))
        );
        inst.rig.root.position.set(0, yOffset, zOffset);
      }

      // Скрываем или чистим экземпляры, которых больше нет на экране
      for (const [id, inst] of instances.entries()) {
        if (!activeIds.has(id)) {
          scene.remove(inst.holder);
          inst.rig.dispose();
          instances.delete(id);
        }
      }

      renderer.render(scene, camera);
    },

    dispose() {
      disposed = true;
      for (const inst of instances.values()) {
        if (scene) scene.remove(inst.holder);
        inst.rig.dispose();
      }
      instances.clear();
      pendingLoads.clear();
      if (cleanupLighting) {
        cleanupLighting();
        cleanupLighting = null;
      }
      if (renderer) {
        renderer.dispose();
        renderer = null;
      }
      if (overlayCanvas && overlayCanvas.parentElement) {
        overlayCanvas.parentElement.removeChild(overlayCanvas);
      }
      overlayCanvas = null;
      scene = null;
      camera = null;
      ready = false;
    },
  };
}
