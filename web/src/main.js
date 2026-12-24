import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import GUI from 'lil-gui';
import { H, disposeObject3D } from './helpers.js';
import { ViewportManager } from './viewport.js';
import { DebugManager, clearMaterialCachesForModel, computeSpatialReport } from './debug.js';
import { OverlayManager } from './overlay.js';
import { exportModelToGLB } from './exporter.js';
import * as initialSceneRegistry from './scenes/registry.js';

// ===== 基本セットアップ =====
const glCanvas = document.getElementById('gl-canvas');
const renderer = new THREE.WebGLRenderer({
  canvas: glCanvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();

// スタジオ環境光（PMREM）
const pmrem = new THREE.PMREMGenerator(renderer);
const envTexture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = envTexture;

// 3点ライト＋補助半球ライト
const hemiLight = new THREE.HemisphereLight(0xf3f7ff, 0x383e4d, 0.72);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfff6ea, 1.85);
keyLight.position.set(2.4, 3.6, 2.8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 0.5;
keyLight.shadow.camera.far = 12;
keyLight.shadow.camera.left = -1.8;
keyLight.shadow.camera.right = 1.8;
keyLight.shadow.camera.top = 1.8;
keyLight.shadow.camera.bottom = -1.8;
keyLight.shadow.bias = -0.0005;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xcbe0ff, 0.75);
fillLight.position.set(-2.6, 1.8, 1.8);
scene.add(fillLight);

const rimLight = new THREE.DirectionalLight(0xeef2ff, 0.9);
rimLight.position.set(-0.8, 2.2, -3.0);
scene.add(rimLight);

// 影受け用透明床面（GLBには含めない）
const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 16),
  new THREE.ShadowMaterial({ opacity: 0.28 })
);
shadowFloor.name = '__shadow_floor__';
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = -0.0006;
shadowFloor.receiveShadow = true;
scene.add(shadowFloor);

// ===== マネージャー初期化 =====
const paneOverlayEl = document.getElementById('pane-overlay');
const viewport = new ViewportManager(renderer, scene, glCanvas, paneOverlayEl);
const debugManager = new DebugManager(scene, renderer, envTexture);

// トースト通知
let toastTimer = null;
function showToast(message) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
}

const overlayManager = new OverlayManager({
  refBgEl: document.getElementById('ref-layer-bg'),
  refFgEl: document.getElementById('ref-layer-fg'),
  annotCanvas: document.getElementById('annotation-canvas'),
  glCanvas,
  viewport,
  onModeChange: (active) => {
    document.getElementById('btn-annot-toggle')?.classList.toggle('active', active);
    document.getElementById('annotation-bar')?.classList.toggle('hidden', !active);
    showToast(active ? '赤ペンモード ON（カメラ操作ロック中）' : '赤ペンモード OFF');
  },
  onNotify: showToast,
});

// ===== モデル構築・状態管理 =====
let sceneRegistry = initialSceneRegistry;
let currentSceneEntry = null;
let currentSceneId = '';
let currentModelModule = null;
let modelParams = {};
let currentModelRoot = null;
let lastFocusName = null;
let currentRefName = null;
let gui = null;
let initialReadyPromise = Promise.resolve();

function populateSceneSelect() {
  const sel = document.getElementById('scene-select');
  if (!sel) return;
  const scenes = sceneRegistry.listScenes();
  sel.innerHTML = '';
  for (const item of scenes) {
    const opt = document.createElement('option');
    opt.value = item.id;
    opt.textContent = item.name;
    sel.appendChild(opt);
  }
  syncSceneUI();
}

function syncSceneUI() {
  const sel = document.getElementById('scene-select');
  if (sel && currentSceneId) {
    sel.value = currentSceneId;
  }
  const exportBtn = document.getElementById('btn-export-glb');
  if (exportBtn && currentSceneId) {
    exportBtn.title = `exports/${currentSceneId}/model.glb と exports/latest.glb へ直接保存（Blender Live Watch連携）`;
  }
}

const RESERVED_URL_PARAMS = new Set([
  'scene',
  'view',
  'shading',
  'angle',
  'projection',
  'focus',
  'ref',
  'refOpacity',
  'refScale',
  'refFlipX',
  'refPane',
  'grid',
  'bbox',
  'colorId',
  'wireframe',
]);

const STANDARD_COMPARE_ANGLES = new Set([
  'front',
  'side',
  'left',
  'back',
  'top',
  '3/4',
  '+z',
  'right',
  '+x',
  'side_left',
  '-x',
  '-z',
  'plan',
  '+y',
  '34',
  'three_quarter',
  'three-quarter',
  'quarter',
  'persp',
]);

function updateUrlSceneParam(sceneId, { clearSceneSpecific = true } = {}) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('scene', sceneId);
    if (clearSceneSpecific) {
      url.searchParams.delete('ref');
      url.searchParams.delete('focus');
      const curAngle = url.searchParams.get('angle');
      if (curAngle && !STANDARD_COMPARE_ANGLES.has(curAngle.trim().toLowerCase())) {
        const available = viewport.listCameraPresets().map((p) => p.key.toLowerCase());
        if (!available.includes(curAngle.trim().toLowerCase())) {
          url.searchParams.delete('angle');
        }
      }
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // 履歴API非対応環境では無視
  }
}

function applyUrlModelParams(paramsObj, targetParams) {
  for (const [key, val] of paramsObj.entries()) {
    if (RESERVED_URL_PARAMS.has(key)) continue;
    if (!Object.prototype.hasOwnProperty.call(targetParams, key)) continue;
    const cur = targetParams[key];
    if (typeof cur === 'boolean') {
      targetParams[key] = parseBoolParam(val, cur);
    } else if (typeof cur === 'number') {
      const n = Number(val);
      if (Number.isFinite(n)) targetParams[key] = n;
    } else if (typeof cur === 'string') {
      targetParams[key] = val;
    }
  }
}

function isAllFocusToken(name) {
  if (!name) return true;
  return ['all', 'full', 'root', 'none'].includes(String(name).trim().toLowerCase());
}

/**
 * パーツ名・グループ名を柔軟に解決する
 * 優先順位: 完全一致 -> 大文字小文字無視完全一致 -> <name>Group一致 -> グループ前方/部分一致 -> メッシュ前方/部分一致
 */
function findPartByName(name) {
  if (isAllFocusToken(name) || !currentModelRoot) return null;
  const trimmed = String(name).trim();

  // 1. 完全一致
  const exact = currentModelRoot.getObjectByName(trimmed);
  if (exact) return exact;

  const q = trimmed.toLowerCase();
  const groupQuery = q.endsWith('group') ? q : `${q}group`;

  const groups = [];
  const meshes = [];
  currentModelRoot.traverse((obj) => {
    if (obj === currentModelRoot || !obj.name) return;
    if (obj.isMesh) {
      meshes.push(obj);
    } else {
      groups.push(obj);
    }
  });

  const all = [...groups, ...meshes];

  // 2. 大文字小文字無視の完全一致
  const exactCI = all.find((o) => o.name.toLowerCase() === q);
  if (exactCI) return exactCI;

  // 3. <name>Group 一致（例: Head -> HeadGroup, Tail -> TailGroup）
  const groupExact = groups.find((o) => o.name.toLowerCase() === groupQuery);
  if (groupExact) return groupExact;

  const pickShortest = (list) => {
    if (list.length === 0) return null;
    return list.sort((a, b) => a.name.length - b.name.length)[0];
  };

  // 4. グループ優先の前方一致・部分一致
  const gPrefix = pickShortest(groups.filter((o) => o.name.toLowerCase().startsWith(q)));
  if (gPrefix) return gPrefix;
  const gSub = pickShortest(groups.filter((o) => o.name.toLowerCase().includes(q)));
  if (gSub) return gSub;

  // 5. メッシュの前方一致・部分一致
  const mPrefix = pickShortest(meshes.filter((o) => o.name.toLowerCase().startsWith(q)));
  if (mPrefix) return mPrefix;
  const mSub = pickShortest(meshes.filter((o) => o.name.toLowerCase().includes(q)));
  if (mSub) return mSub;

  return null;
}

function collectFocusTargetNames() {
  if (!currentModelRoot) return [];
  const names = [];
  const seen = new Set();
  const add = (n) => {
    if (!n || seen.has(n)) return;
    seen.add(n);
    names.push(n);
  };

  // トップレベル子グループを優先
  for (const child of currentModelRoot.children) {
    if (!child.isMesh && child.name) add(child.name);
  }
  // 2階層目の主要サブグループ
  for (const child of currentModelRoot.children) {
    if (child.isMesh) continue;
    for (const sub of child.children) {
      if (!sub.isMesh && sub.name) add(sub.name);
    }
  }
  return names;
}

function populateCompareFocusSelect() {
  const sel = document.getElementById('compare-focus-select');
  if (!sel) return;
  const names = collectFocusTargetNames();
  sel.innerHTML = '';

  const allOpt = document.createElement('option');
  allOpt.value = '';
  allOpt.textContent = '全体 (All)';
  sel.appendChild(allOpt);

  for (const name of names) {
    const opt = document.createElement('option');
    opt.value = name;
    opt.textContent = name;
    sel.appendChild(opt);
  }
}

function populateComparePresetUI() {
  const sep = document.getElementById('compare-preset-sep');
  const group = document.getElementById('compare-preset-group');
  if (!group) return;

  const presets = viewport.listCameraPresets();
  group.innerHTML = '';

  const hasPresets = presets.length > 0;
  sep?.classList.toggle('hidden', !hasPresets);
  group.classList.toggle('hidden', !hasPresets);

  for (const p of presets) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cb-btn cb-preset-btn';
    btn.dataset.compareAngle = p.key;
    btn.dataset.comparePreset = p.key;
    btn.textContent = p.label;
    btn.title = `室内カメラプリセット: ${p.key} (FOV ${Math.round(p.fov)}°)`;
    btn.addEventListener('click', () => {
      applyCompareSettings({ angle: p.key });
    });
    group.appendChild(btn);
  }
}

function syncSceneLighting() {
  const isNight =
    Boolean(modelParams?.nightMode) &&
    debugManager.shading === 'pbr' &&
    !debugManager.flags.colorId;
  debugManager.setNightMode(isNight);

  if (isNight) {
    hemiLight.color.setHex(0x203052);
    hemiLight.groundColor.setHex(0x120c09);
    hemiLight.intensity = 0.14;

    keyLight.color.setHex(0x88a2d4);
    keyLight.intensity = 0.04;
    keyLight.castShadow = false;

    fillLight.color.setHex(0x3f5680);
    fillLight.intensity = 0.04;

    rimLight.color.setHex(0x4c648f);
    rimLight.intensity = 0.05;

    shadowFloor.visible = false;
  } else {
    hemiLight.color.setHex(0xf3f7ff);
    hemiLight.groundColor.setHex(0x383e4d);
    hemiLight.intensity = 0.72;

    keyLight.color.setHex(0xfff6ea);
    keyLight.intensity = 1.85;
    keyLight.castShadow = true;

    fillLight.color.setHex(0xcbe0ff);
    fillLight.intensity = 0.75;

    rimLight.color.setHex(0xeef2ff);
    rimLight.intensity = 0.9;

    shadowFloor.visible = true;
  }
}

function rebuildModel({ fit = false } = {}) {
  syncSceneLighting();
  if (currentModelRoot) {
    clearMaterialCachesForModel(currentModelRoot);
    scene.remove(currentModelRoot);
    disposeObject3D(currentModelRoot);
    currentModelRoot = null;
  }

  const nextModel = currentModelModule.buildModel(modelParams, H);
  nextModel.name = nextModel.name || 'RootModel';

  currentModelRoot = nextModel;
  scene.add(currentModelRoot);
  debugManager.rebuildHelpers(currentModelRoot);
  populateCompareFocusSelect();

  const resolvedFocus =
    findPartByName(lastFocusName) ||
    (viewport.getMode() === 'sheet' ? findPartByName('MascotHead') : null);

  if (fit) {
    viewport.fitCamera(currentModelRoot, resolvedFocus);
  } else {
    viewport.updateModelBounds(currentModelRoot);
    viewport.setFocusTarget(resolvedFocus);
  }

  overlayManager.renderReferenceLayer();
  syncCompareUI();
  updateSpatialHUD();
}

function updateSpatialHUD() {
  const report = computeSpatialReport(currentModelRoot);
  const dimsEl = document.getElementById('hud-dims');
  const groundEl = document.getElementById('hud-ground');
  const groupGroundEl = document.getElementById('hud-group-ground');
  const countEl = document.getElementById('hud-count');
  const overlapCountEl = document.getElementById('hud-overlap-count');
  const overlapListEl = document.getElementById('hud-overlap-list');

  if (dimsEl) {
    const { width, height, depth } = report.dimensions;
    dimsEl.textContent = `${width.toFixed(2)}×${height.toFixed(2)}×${depth.toFixed(2)}m (${Math.round(width * 100)}×${Math.round(height * 100)}×${Math.round(depth * 100)}cm)`;
  }
  if (groundEl) {
    const mm = report.groundOffset * 1000;
    groundEl.textContent = `${report.groundOffset.toFixed(4)}m (${mm.toFixed(1)}mm)`;
    groundEl.className = `hud-value ${report.isGrounded ? 'ok' : 'warn'}`;
  }
  if (groupGroundEl) {
    const groups = report.groupGroundOffsets || [];
    if (groups.length === 0) {
      groupGroundEl.textContent = '--';
      groupGroundEl.className = 'hud-value';
    } else {
      groupGroundEl.textContent = groups
        .map((g) => `${g.name}: ${(g.minY * 1000).toFixed(1)}mm`)
        .join(' / ');
      const allGrounded = groups.every((g) => g.isGrounded);
      groupGroundEl.className = `hud-value ${allGrounded ? 'ok' : 'warn'}`;
    }
  }
  if (countEl) {
    countEl.textContent = `${report.meshCount}`;
  }
  if (overlapCountEl) {
    const n = report.interferences.length;
    overlapCountEl.textContent = `${n} 件`;
    overlapCountEl.className = `hud-value ${n === 0 ? 'ok' : 'err'}`;
  }
  if (overlapListEl) {
    overlapListEl.innerHTML = '';
    for (const pair of report.interferences.slice(0, 12)) {
      const li = document.createElement('li');
      li.textContent = `${pair.a} ⇄ ${pair.b} (${(pair.maxPenetration * 1000).toFixed(1)}mm)`;
      overlapListEl.appendChild(li);
    }
  }
}

// ===== URLクエリ初期反映 =====
function parseBoolParam(val, fallback) {
  if (val === null) return fallback;
  return val === '1' || val === 'true' || val === 'on';
}

const urlParams = new URLSearchParams(window.location.search);
const requestedScene = urlParams.get('scene');
const resolvedSceneEntry = requestedScene
  ? sceneRegistry.getScene(requestedScene)
  : sceneRegistry.getScene(sceneRegistry.DEFAULT_SCENE_ID);
if (resolvedSceneEntry) {
  currentSceneEntry = resolvedSceneEntry;
} else {
  currentSceneEntry = sceneRegistry.getScene(sceneRegistry.DEFAULT_SCENE_ID);
  if (requestedScene) {
    showToast(`未知のシーンID「${requestedScene}」のため既定シーンへ切替ました`);
  }
}
if (!currentSceneEntry) {
  throw new Error('利用可能なシーンが web/src/scenes/ に見つかりません。');
}
currentSceneId = currentSceneEntry.id;
currentModelModule = currentSceneEntry.module;
modelParams = { ...(currentModelModule.defaultParams || {}) };
applyUrlModelParams(urlParams, modelParams);

const initView = urlParams.get('view') || 'single';
const initShading = urlParams.get('shading') || 'pbr';
const initAngle = urlParams.get('angle') || 'front';
const initProjection = urlParams.get('projection') || 'auto';
const initRefOpacityParam = urlParams.get('refOpacity');
lastFocusName = urlParams.get('focus') || null;

// シーン固有カメラプリセットは initAngle 反映前に必ず登録する
viewport.setCameraPresets(currentModelModule.cameraPresets, { preserveSelection: false });
populateComparePresetUI();

debugManager.shading = initShading === 'toon' ? 'toon' : 'pbr';
debugManager.flags = {
  grid: parseBoolParam(urlParams.get('grid'), true),
  bbox: parseBoolParam(urlParams.get('bbox'), false),
  colorId: parseBoolParam(urlParams.get('colorId'), false),
  wireframe: parseBoolParam(urlParams.get('wireframe'), false),
};
if (initView === 'compare') {
  viewport.setCompareOptions({ angle: initAngle, projection: initProjection });
  if (initRefOpacityParam !== null) {
    overlayManager.compareOpacity = Number(initRefOpacityParam);
  }
}
viewport.setMode(initView);

// シーン一覧UIと初期モデル構築
populateSceneSelect();
rebuildModel({ fit: true });

// ===== ツールバー UI 連携 =====
function setHudCollapsed(collapsed) {
  const body = document.getElementById('hud-body');
  const toggleBtn = document.getElementById('btn-hud-toggle');
  if (!body) return;
  body.classList.toggle('collapsed', collapsed);
  if (toggleBtn) toggleBtn.textContent = collapsed ? '+' : '−';
}

function syncToolbarButtons() {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewport.getMode());
  });
  document.querySelectorAll('[data-shading]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.shading === debugManager.shading);
  });
}

function syncCompareUI() {
  const mode = viewport.getMode();
  const compareBar = document.getElementById('compare-bar');
  if (compareBar) {
    compareBar.classList.toggle('hidden', mode !== 'compare');
  }

  const cState = viewport.getCompareState();
  document.querySelectorAll('[data-compare-angle]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.compareAngle === cState.angle);
  });
  document.querySelectorAll('[data-compare-proj]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.compareProj === cState.projection);
    btn.disabled = Boolean(cState.isPreset);
    btn.title = cState.isPreset
      ? '室内カメラプリセット使用中はプリセット固有の透視投影（FOV）を適用します'
      : '';
  });

  const refSel = document.getElementById('compare-ref-select');
  if (refSel) {
    const wanted = currentRefName ? currentRefName.toLowerCase() : '';
    let matchedValue = '';
    for (const opt of refSel.options) {
      if (opt.value && opt.value.toLowerCase() === wanted) {
        matchedValue = opt.value;
        break;
      }
    }
    refSel.value = matchedValue;
  }

  const focusSel = document.getElementById('compare-focus-select');
  if (focusSel) {
    const resolvedName = viewport.focusTarget ? viewport.focusTarget.name : '';
    let matchedValue = '';
    for (const opt of focusSel.options) {
      if (opt.value === resolvedName) {
        matchedValue = opt.value;
        break;
      }
    }
    focusSel.value = matchedValue;
  }
}

function applyViewMode(view) {
  viewport.setMode(view);
  const mode = viewport.getMode();
  if (gui && (mode === 'quad' || mode === 'sheet' || mode === 'compare')) {
    gui.close();
  }
  if (mode === 'compare') {
    setHudCollapsed(true);
  }
  overlayManager.renderReferenceLayer();
  syncToolbarButtons();
  syncCompareUI();
}

syncToolbarButtons();
syncCompareUI();
if (viewport.getMode() === 'compare') {
  setHudCollapsed(true);
}

document.getElementById('scene-select')?.addEventListener('change', (e) => {
  setScene(e.target.value);
});

document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyViewMode(btn.dataset.view);
  });
});

document.querySelectorAll('[data-shading]').forEach((btn) => {
  btn.addEventListener('click', () => {
    debugManager.shading = btn.dataset.shading === 'toon' ? 'toon' : 'pbr';
    syncSceneLighting();
    debugManager.setShading(btn.dataset.shading, currentModelRoot);
    syncToolbarButtons();
  });
});

document.getElementById('btn-fit')?.addEventListener('click', () => {
  viewport.fitCamera(currentModelRoot, findPartByName(lastFocusName));
});

const refFileInput = document.getElementById('ref-file-input');
document.getElementById('btn-ref-upload')?.addEventListener('click', () => refFileInput?.click());
refFileInput?.addEventListener('change', (e) => {
  const file = e.target.files?.[0];
  if (file) overlayManager.loadReferenceFile(file);
  e.target.value = '';
});

// ウィンドウへのドラッグ＆ドロップで参照画像読込
const dropOverlay = document.getElementById('drop-overlay');
let dragCounter = 0;
window.addEventListener('dragenter', (e) => {
  if (!e.dataTransfer?.types?.includes('Files')) return;
  dragCounter++;
  dropOverlay?.classList.remove('hidden');
});
window.addEventListener('dragleave', () => {
  dragCounter = Math.max(0, dragCounter - 1);
  if (dragCounter === 0) dropOverlay?.classList.add('hidden');
});
window.addEventListener('dragover', (e) => {
  e.preventDefault();
});
window.addEventListener('drop', (e) => {
  e.preventDefault();
  dragCounter = 0;
  dropOverlay?.classList.add('hidden');
  const file = e.dataTransfer?.files?.[0];
  if (file) overlayManager.loadReferenceFile(file);
});

// 赤ペンツールバー
document.getElementById('btn-annot-toggle')?.addEventListener('click', () => {
  overlayManager.setAnnotationActive(!overlayManager.annotActive);
});
document.querySelectorAll('#annotation-bar [data-tool]').forEach((btn) => {
  btn.addEventListener('click', () => {
    overlayManager.setTool(btn.dataset.tool);
    document.querySelectorAll('#annotation-bar [data-tool]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});
document.querySelectorAll('#annotation-bar [data-width]').forEach((btn) => {
  btn.addEventListener('click', () => {
    overlayManager.setLineWidth(btn.dataset.width);
    document.querySelectorAll('#annotation-bar [data-width]').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
  });
});
document.getElementById('btn-annot-undo')?.addEventListener('click', () => overlayManager.undo());
document.getElementById('btn-annot-clear')?.addEventListener('click', () => overlayManager.clear());

// 保存 / コピー / GLB出力
document.getElementById('btn-export-png')?.addEventListener('click', () => {
  overlayManager.downloadAnnotatedPNG('ai-modeler-annotated.png');
});
document.getElementById('btn-copy-png')?.addEventListener('click', () => {
  overlayManager.copyAnnotatedPNG();
});
document.getElementById('btn-export-glb')?.addEventListener('click', async () => {
  try {
    const res = await exportModelToGLB(currentModelRoot, debugManager, 'model.glb', {
      scene: currentSceneId,
    });
    const kb = (res.bytes / 1024).toFixed(1);
    if (res.mode === 'local') {
      const latestNote = res.latestRelativePath ? ' (+ latest.glb)' : '';
      showToast(`保存しました: ${res.relativePath}${latestNote} (${kb} KB)`);
    } else {
      showToast(`.GLB をダウンロードしました: ${res.filename} (${kb} KB)`);
    }
  } catch (err) {
    console.error(err);
    showToast(`.GLB 出力失敗: ${err.message}`);
  }
});

// 空間診断HUD 折りたたみ
document.getElementById('btn-hud-toggle')?.addEventListener('click', () => {
  const body = document.getElementById('hud-body');
  if (!body) return;
  setHudCollapsed(!body.classList.contains('collapsed'));
});

// ===== lil-gui パネル =====
gui = new GUI({ title: 'Inspector' });
if (initView === 'quad' || initView === 'sheet' || initView === 'compare') {
  gui.close();
}
const debugFolder = gui.addFolder('AI視覚デバッグ');
const debugControllers = [
  debugFolder.add(debugManager.flags, 'grid').name('床グリッド & XYZ軸').onChange(() => { syncSceneLighting(); debugManager.applyAppearance(currentModelRoot); }),
  debugFolder.add(debugManager.flags, 'bbox').name('バウンディングボックス').onChange(() => { syncSceneLighting(); debugManager.applyAppearance(currentModelRoot); }),
  debugFolder.add(debugManager.flags, 'colorId').name('カラーID表示').onChange(() => { syncSceneLighting(); debugManager.applyAppearance(currentModelRoot); }),
  debugFolder.add(debugManager.flags, 'wireframe').name('ワイヤーフレーム').onChange(() => { syncSceneLighting(); debugManager.applyAppearance(currentModelRoot); }),
];

const refFolder = gui.addFolder('参照画像オニオンスキン');
const refState = overlayManager.refState;
const refControllers = [
  refFolder.add(refState, 'visible').name('表示').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'placement', ['background', 'foreground']).name('配置層').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'targetPane', ['auto', 'single', 'quad_front', 'quad_right']).name('対象ペイン').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'opacity', 0, 1, 0.02).name('不透明度').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'scale', 0.2, 3.0, 0.02).name('拡大率').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'offsetX', -400, 400, 1).name('Xオフセット').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'offsetY', -400, 400, 1).name('Yオフセット').onChange(() => overlayManager.renderReferenceLayer()),
  refFolder.add(refState, 'flipX').name('左右反転').onChange(() => overlayManager.renderReferenceLayer()),
];
function syncRefGUI() {
  refControllers.forEach((c) => c.updateDisplay());
}
const loadRefPreset = (url, opts) =>
  overlayManager.loadReferenceUrl(url, opts).then((res) => {
    const base = url.split('/').pop()?.replace(/\.[^.]+$/, '') || url;
    currentRefName = base;
    viewport.setCompareOptions({ refLabel: url.split('/').pop() || base });
    syncRefGUI();
    syncCompareUI();
    return res;
  });

async function fetchRefList() {
  try {
    const query = new URLSearchParams();
    if (currentSceneId) query.set('scene', currentSceneId);
    const qs = query.toString();
    const res = await fetch(qs ? `/api/refs?${qs}` : '/api/refs');
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      if (data.ok && Array.isArray(data.refs)) {
        return data.refs;
      }
    }
  } catch {
    // 静的配信環境等では空リストとして扱う
  }
  return [];
}

async function refreshCompareRefSelect() {
  const sel = document.getElementById('compare-ref-select');
  if (!sel) return [];
  const refs = await fetchRefList();
  sel.innerHTML = '';

  const emptyOpt = document.createElement('option');
  emptyOpt.value = '';
  emptyOpt.textContent = '参照: （未選択）';
  sel.appendChild(emptyOpt);

  for (const item of refs) {
    const opt = document.createElement('option');
    opt.value = item.name;
    opt.textContent = item.filename;
    sel.appendChild(opt);
  }
  syncCompareUI();
  return refs;
}

async function resolveReferenceUrl(refName) {
  const raw = String(refName || '').trim();
  if (!raw) return null;

  // フルURL・絶対パス・data URL はそのまま利用
  if (
    raw.startsWith('/') ||
    raw.startsWith('http://') ||
    raw.startsWith('https://') ||
    raw.startsWith('data:')
  ) {
    const label = raw.startsWith('data:') ? 'reference' : raw.split('/').pop() || raw;
    const base = label.replace(/\.[^.]+$/, '');
    return { url: raw, label, name: base, direct: true };
  }

  // Vite dev サーバーの 404 回避解決 API を優先利用
  try {
    const query = new URLSearchParams({ name: raw });
    if (currentSceneId) query.set('scene', currentSceneId);
    const res = await fetch(`/api/resolve-ref?${query.toString()}`);
    const ct = res.headers.get('content-type') || '';
    if (res.ok && ct.includes('application/json')) {
      const data = await res.json();
      if (data.ok) {
        if (data.found) {
          return {
            url: data.url,
            label: data.filename,
            name: data.name,
            source: data.source,
            direct: false,
          };
        }
        return null;
      }
    }
  } catch {
    // 静的配信環境向けのフォールバックへ進む
  }

  // 静的配信環境向けフォールバック（/refs/<scene>/ を優先し、直下 /refs/ も探索）
  const hasExt = /\.(png|jpe?g|webp)$/i.test(raw);
  const filenames = hasExt ? [raw] : ['.jpg', '.png', '.jpeg', '.webp'].map((ext) => `${raw}${ext}`);
  const candidates = [];
  if (currentSceneId) {
    const encodedScene = encodeURIComponent(currentSceneId);
    for (const filename of filenames) {
      candidates.push({
        url: `/refs/${encodedScene}/${encodeURIComponent(filename)}`,
        label: filename,
        name: filename.replace(/\.[^.]+$/, ''),
      });
    }
  }
  for (const filename of filenames) {
    candidates.push({
      url: `/refs/${encodeURIComponent(filename)}`,
      label: filename,
      name: filename.replace(/\.[^.]+$/, ''),
    });
  }
  return {
    candidates,
    direct: false,
    fallbackList: true,
  };
}

async function loadReferenceByName(refName, opts = {}) {
  if (!refName) {
    overlayManager.clearReferenceImage();
    currentRefName = null;
    viewport.setCompareOptions({ refLabel: '' });
    syncRefGUI();
    syncCompareUI();
    return { ok: true, refLoaded: false, ref: null, refUrl: null, refError: null };
  }

  const resolved = await resolveReferenceUrl(refName);
  if (!resolved) {
    const msg = `参照画像が見つかりません: ${refName}`;
    overlayManager.clearReferenceImage();
    currentRefName = null;
    viewport.setCompareOptions({ refLabel: '' });
    syncRefGUI();
    syncCompareUI();
    showToast(msg);
    return { ok: false, refLoaded: false, ref: null, refUrl: null, refError: msg };
  }

  if (resolved.fallbackList) {
    for (const cand of resolved.candidates) {
      try {
        await overlayManager.loadReferenceUrl(cand.url, { ...opts, silent: true });
        currentRefName = cand.name;
        viewport.setCompareOptions({ refLabel: cand.label });
        syncRefGUI();
        syncCompareUI();
        return { ok: true, refLoaded: true, ref: currentRefName, refUrl: cand.url, refError: null };
      } catch {
        // 次の拡張子候補を試す
      }
    }
    const msg = `参照画像が見つかりません: ${refName}`;
    showToast(msg);
    return { ok: false, refLoaded: false, ref: null, refUrl: null, refError: msg };
  }

  try {
    await overlayManager.loadReferenceUrl(resolved.url, { ...opts, silent: true });
    currentRefName = resolved.name || String(refName);
    viewport.setCompareOptions({ refLabel: resolved.label || String(refName) });
    syncRefGUI();
    syncCompareUI();
    return {
      ok: true,
      refLoaded: true,
      ref: currentRefName,
      refUrl: resolved.url,
      refError: null,
    };
  } catch (err) {
    const msg = err?.message || `参照画像の読み込みに失敗しました: ${resolved.url}`;
    showToast(msg);
    return { ok: false, refLoaded: false, ref: null, refUrl: null, refError: msg };
  }
}

async function applyCompareSettings(opts = {}) {
  const nextAngle = opts.preset !== undefined ? opts.preset : opts.angle;
  if (nextAngle !== undefined) {
    viewport.setCompareOptions({ angle: nextAngle });
  }
  if (opts.projection !== undefined) {
    viewport.setCompareOptions({ projection: opts.projection });
  }
  if (opts.opacity !== undefined) {
    overlayManager.compareOpacity = opts.opacity === null ? null : Number(opts.opacity);
  }
  if (opts.focus !== undefined) {
    lastFocusName = isAllFocusToken(opts.focus) ? null : String(opts.focus).trim();
    const resolvedObj = findPartByName(lastFocusName);
    viewport.setFocusTarget(resolvedObj);
  }

  applyViewMode('compare');

  let refError = null;
  if (opts.ref !== undefined) {
    const refOpts = {};
    if (opts.scale !== undefined) refOpts.scale = Number(opts.scale);
    if (opts.flipX !== undefined) refOpts.flipX = Boolean(opts.flipX);
    if (opts.offsetX !== undefined) refOpts.offsetX = Number(opts.offsetX);
    if (opts.offsetY !== undefined) refOpts.offsetY = Number(opts.offsetY);
    const r = await loadReferenceByName(opts.ref, refOpts);
    refError = r.refError || null;
  }

  syncCompareUI();
  overlayManager.renderReferenceLayer();
  viewport.render();

  const cState = viewport.getCompareState();
  return {
    view: viewport.getMode(),
    ref: currentRefName,
    refUrl: overlayManager.refDataUrl || null,
    refLoaded: Boolean(overlayManager.refImage),
    refError,
    angle: cState.angle,
    projection: cState.projection,
    effectiveProjection: cState.effectiveProjection,
    isPreset: cState.isPreset,
    preset: cState.preset,
    availablePresets: cState.availablePresets,
    focusRequested: lastFocusName,
    focusResolved: viewport.focusTarget ? viewport.focusTarget.name : null,
  };
}

// Compare サブツールバーのイベント連携
document.getElementById('compare-ref-select')?.addEventListener('change', (e) => {
  applyCompareSettings({ ref: e.target.value || null });
});
document.querySelectorAll('[data-compare-angle]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyCompareSettings({ angle: btn.dataset.compareAngle });
  });
});
document.querySelectorAll('[data-compare-proj]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyCompareSettings({ projection: btn.dataset.compareProj });
  });
});
document.getElementById('compare-focus-select')?.addEventListener('change', (e) => {
  applyCompareSettings({ focus: e.target.value || null });
});

refFolder.add({ loadFront: () => loadReferenceByName('front', { targetPane: 'quad_front', flipX: false }) }, 'loadFront').name('正面図 (front)');
refFolder.add({ loadSide: () => loadReferenceByName('side', { targetPane: 'quad_right', flipX: false }) }, 'loadSide').name('側面図 (side)');
refFolder.add({ loadBack: () => loadReferenceByName('back', { targetPane: 'quad_front', flipX: false }) }, 'loadBack').name('背面図 (back)');
refFolder
  .add(
    {
      clearRef: () => {
        overlayManager.clearReferenceImage();
        currentRefName = null;
        viewport.setCompareOptions({ refLabel: '' });
        syncRefGUI();
        syncCompareUI();
      },
    },
    'clearRef'
  )
  .name('参照画像をクリア');
refFolder.close();

// 参照画像リストの初期ロード & URLクエリ ?ref=... 自動読込
const initRef = urlParams.get('ref');
const refListPromise = refreshCompareRefSelect();
if (initRef) {
  if (initView === 'compare') {
    const opts = {
      scale: urlParams.get('refScale') !== null ? Number(urlParams.get('refScale')) : 1.0,
      flipX: urlParams.get('refFlipX') !== null ? parseBoolParam(urlParams.get('refFlipX'), false) : false,
    };
    initialReadyPromise = Promise.all([refListPromise, loadReferenceByName(initRef, opts)]).then(() => {});
  } else {
    const lowerRef = initRef.toLowerCase();
    const defaultPane = lowerRef === 'side' ? 'quad_right' : 'quad_front';
    const opts = {
      targetPane: urlParams.get('refPane') || defaultPane,
      opacity: initRefOpacityParam !== null ? Number(initRefOpacityParam) : 0.42,
      scale: urlParams.get('refScale') !== null ? Number(urlParams.get('refScale')) : 1.0,
      flipX: urlParams.get('refFlipX') !== null ? parseBoolParam(urlParams.get('refFlipX'), false) : false,
    };
    initialReadyPromise = Promise.all([refListPromise, loadReferenceByName(initRef, opts)]).then(() => {});
  }
} else {
  initialReadyPromise = refListPromise.then(() => {});
}

let paramsFolder = null;
let paramsControllers = [];
function rebuildParamsGUI() {
  if (paramsFolder) {
    paramsFolder.destroy();
  }
  paramsControllers = [];
  paramsFolder = gui.addFolder('モデルパラメータ');
  for (const [key, val] of Object.entries(modelParams)) {
    let ctrl = null;
    if (typeof val === 'number') {
      const abs = Math.max(Math.abs(val), 0.2);
      ctrl = paramsFolder
        .add(modelParams, key, Number((val - abs * 0.6).toFixed(3)), Number((val + abs * 0.6).toFixed(3)), 0.01)
        .onChange(() => rebuildModel({ fit: false }));
    } else if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val)) {
      ctrl = paramsFolder.addColor(modelParams, key).onChange(() => rebuildModel({ fit: false }));
    } else if (typeof val === 'boolean') {
      ctrl = paramsFolder.add(modelParams, key).onChange(() => rebuildModel({ fit: false }));
    }
    if (ctrl) paramsControllers.push(ctrl);
  }
}
function syncParamsGUI() {
  paramsControllers.forEach((c) => c.updateDisplay());
}
rebuildParamsGUI();

function syncDebugGUI() {
  debugControllers.forEach((c) => c.updateDisplay());
}

/**
 * 制作シーンを切替え、パラメータ・フォーカス・参照画像一覧・URLクエリを同期する
 */
async function setScene(sceneId, opts = {}) {
  const nextEntry = sceneRegistry.getScene(sceneId);
  if (!nextEntry) {
    const error = `未知のシーンIDです: ${sceneId}`;
    showToast(error);
    return { ok: false, error, scene: currentSceneId };
  }

  currentSceneEntry = nextEntry;
  currentSceneId = nextEntry.id;
  currentModelModule = nextEntry.module;
  modelParams = { ...(currentModelModule.defaultParams || {}) };
  lastFocusName =
    opts.focus !== undefined
      ? isAllFocusToken(opts.focus)
        ? null
        : String(opts.focus).trim()
      : null;

  // 新シーンのカメラプリセットを登録し、前シーンの固有プリセット残留を防止
  viewport.setCameraPresets(currentModelModule.cameraPresets, { preserveSelection: false });
  populateComparePresetUI();
  const requestedAngle = opts.preset !== undefined ? opts.preset : opts.angle;
  if (requestedAngle !== undefined) {
    viewport.setCompareOptions({ angle: requestedAngle });
  }

  updateUrlSceneParam(currentSceneId, {
    clearSceneSpecific: !opts.preserveUrlParams,
  });

  // 切替前の参照画像をクリアして新シーンの混在を防止
  overlayManager.clearReferenceImage();
  currentRefName = null;
  viewport.setCompareOptions({ refLabel: '' });

  rebuildModel({ fit: opts.fit !== false });
  rebuildParamsGUI();
  syncSceneUI();
  syncRefGUI();
  syncCompareUI();

  const refs = await refreshCompareRefSelect();
  if (opts.ref) {
    await loadReferenceByName(opts.ref);
  }
  viewport.render();

  if (!opts.silent) {
    showToast(`シーンを切替えました: ${currentSceneEntry.name}`);
  }
  return {
    ok: true,
    scene: currentSceneId,
    meta: { ...currentSceneEntry.meta },
    refs,
  };
}

// ===== グローバル検証API (window.__MODELER__) =====
window.__MODELER__ = {
  setScene(sceneId, opts = {}) {
    return setScene(sceneId, opts);
  },
  getScene() {
    return currentSceneEntry ? { ...currentSceneEntry.meta } : null;
  },
  listScenes() {
    return sceneRegistry.listScenes();
  },
  setView(view) {
    applyViewMode(view);
    viewport.render();
    return viewport.getMode();
  },
  setShading(shading) {
    debugManager.shading = shading === 'toon' ? 'toon' : 'pbr';
    syncSceneLighting();
    debugManager.setShading(shading, currentModelRoot);
    syncToolbarButtons();
    viewport.render();
    return debugManager.shading;
  },
  setDebug(opts = {}) {
    debugManager.flags = { ...debugManager.flags, ...opts };
    syncSceneLighting();
    debugManager.setFlags(opts, currentModelRoot);
    syncDebugGUI();
    viewport.render();
    return { ...debugManager.flags };
  },
  fitCamera() {
    viewport.fitCamera(currentModelRoot, findPartByName(lastFocusName));
    viewport.render();
  },
  focusOn(partNameOrNull) {
    lastFocusName = isAllFocusToken(partNameOrNull) ? null : String(partNameOrNull).trim();
    viewport.setFocusTarget(findPartByName(lastFocusName));
    syncCompareUI();
    viewport.render();
    return viewport.focusTarget ? viewport.focusTarget.name : null;
  },
  setCompare(opts = {}) {
    return applyCompareSettings(opts);
  },
  listRefs() {
    return fetchRefList();
  },
  listCameraPresets() {
    return viewport.listCameraPresets();
  },
  listFocusTargets() {
    return collectFocusTargetNames();
  },
  setParams(partial = {}) {
    if (partial && typeof partial === 'object') {
      let changed = false;
      for (const [key, val] of Object.entries(partial)) {
        if (!Object.prototype.hasOwnProperty.call(modelParams, key)) continue;
        if (modelParams[key] !== val) {
          modelParams[key] = val;
          changed = true;
        }
      }
      if (changed) {
        rebuildModel({ fit: false });
        syncParamsGUI();
        viewport.render();
      }
    }
    return { ...modelParams };
  },
  waitUntilReady() {
    return initialReadyPromise;
  },
  getSpatialReport() {
    return computeSpatialReport(currentModelRoot);
  },
  getState() {
    const cState = viewport.getCompareState();
    return {
      scene: currentSceneId,
      sceneMeta: currentSceneEntry ? { ...currentSceneEntry.meta } : null,
      view: viewport.getMode(),
      shading: debugManager.shading,
      debug: { ...debugManager.flags },
      focus: lastFocusName,
      params: { ...modelParams },
      compare: {
        ref: currentRefName,
        refUrl: overlayManager.refDataUrl || null,
        refLoaded: Boolean(overlayManager.refImage),
        angle: cState.angle,
        projection: cState.projection,
        effectiveProjection: cState.effectiveProjection,
        isPreset: cState.isPreset,
        preset: cState.preset,
        availablePresets: cState.availablePresets,
        refLabel: cState.refLabel,
        focusRequested: lastFocusName,
        focusResolved: viewport.focusTarget ? viewport.focusTarget.name : null,
      },
    };
  },
  exportGLB(filename = 'model.glb') {
    return exportModelToGLB(currentModelRoot, debugManager, filename, {
      scene: currentSceneId,
    });
  },
  loadReference(url, opts = {}) {
    return loadRefPreset(url, opts);
  },
  clearReference() {
    overlayManager.clearReferenceImage();
    currentRefName = null;
    viewport.setCompareOptions({ refLabel: '' });
    syncRefGUI();
    syncCompareUI();
  },
};

// ===== リサイズ＆描画ループ =====
window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  renderer.setSize(w, h);
  viewport.rebuildOverlay();
  overlayManager.resize();
});

function animate() {
  requestAnimationFrame(animate);
  debugManager.syncOverlayMatrices();
  viewport.render();
}
animate();

// ===== 状態保持カスタム HMR (scenes/<id>/index.js や parts/*.js 差替時にカメラ・赤ペン・参照画像を維持) =====
if (import.meta.hot) {
  import.meta.hot.accept('./scenes/registry.js', (newRegistry) => {
    if (!newRegistry) return;
    sceneRegistry = newRegistry;
    const nextEntry =
      sceneRegistry.getScene(currentSceneId) ||
      sceneRegistry.getScene(sceneRegistry.DEFAULT_SCENE_ID);
    if (!nextEntry) return;
    const sameScene = nextEntry.id === currentSceneId;
    currentSceneEntry = nextEntry;
    currentSceneId = nextEntry.id;
    currentModelModule = nextEntry.module;
    const nextDefaults = { ...(currentModelModule.defaultParams || {}) };
    if (sameScene) {
      // 既存パラメータのうち新スキーマに存在するキーの現在値を維持
      const merged = { ...nextDefaults };
      for (const key of Object.keys(nextDefaults)) {
        if (Object.prototype.hasOwnProperty.call(modelParams, key)) {
          merged[key] = modelParams[key];
        }
      }
      modelParams = merged;
    } else {
      modelParams = nextDefaults;
    }
    // 同一シーンなら選択中のカメラプリセット（最新定義へ更新）・パラメータ・参照画像を維持
    viewport.setCameraPresets(currentModelModule.cameraPresets, { preserveSelection: sameScene });
    populateComparePresetUI();
    populateSceneSelect();
    rebuildModel({ fit: !sameScene });
    rebuildParamsGUI();
    syncSceneUI();
    syncCompareUI();
    viewport.render();
    showToast(`シーン「${currentSceneEntry.name}」をホットリロードしました（状態保持）`);
  });
}
