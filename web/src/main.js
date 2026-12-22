import './style.css';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import GUI from 'lil-gui';
import { H, disposeObject3D } from './helpers.js';
import { ViewportManager } from './viewport.js';
import { DebugManager, clearMaterialCachesForModel, computeSpatialReport } from './debug.js';
import { OverlayManager } from './overlay.js';
import { exportModelToGLB } from './exporter.js';
import * as initialModelModule from './model.js';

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
let currentModelModule = initialModelModule;
let modelParams = { ...(currentModelModule.defaultParams || {}) };
let currentModelRoot = null;
let lastFocusName = null;

function findPartByName(name) {
  if (!name || !currentModelRoot) return null;
  return currentModelRoot.getObjectByName(name) || null;
}

function rebuildModel({ fit = false } = {}) {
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

  if (fit) {
    const focusObj = findPartByName(lastFocusName) || findPartByName('MascotHead');
    viewport.fitCamera(currentModelRoot, focusObj);
  } else {
    const focusObj = findPartByName(lastFocusName) || findPartByName('MascotHead');
    viewport.setFocusTarget(focusObj);
  }

  overlayManager.renderReferenceLayer();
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
const initView = urlParams.get('view') || 'single';
const initShading = urlParams.get('shading') || 'pbr';
lastFocusName = urlParams.get('focus') || null;

debugManager.shading = initShading === 'toon' ? 'toon' : 'pbr';
debugManager.flags = {
  grid: parseBoolParam(urlParams.get('grid'), true),
  bbox: parseBoolParam(urlParams.get('bbox'), false),
  colorId: parseBoolParam(urlParams.get('colorId'), false),
  wireframe: parseBoolParam(urlParams.get('wireframe'), false),
};
viewport.setMode(initView);

// 初期モデル構築
rebuildModel({ fit: true });

// ===== ツールバー UI 連携 =====
function syncToolbarButtons() {
  document.querySelectorAll('[data-view]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.view === viewport.getMode());
  });
  document.querySelectorAll('[data-shading]').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.shading === debugManager.shading);
  });
}
syncToolbarButtons();

let gui = null;
function applyViewMode(view) {
  viewport.setMode(view);
  if (gui && (viewport.getMode() === 'quad' || viewport.getMode() === 'sheet')) {
    gui.close();
  }
  overlayManager.renderReferenceLayer();
  syncToolbarButtons();
}

document.querySelectorAll('[data-view]').forEach((btn) => {
  btn.addEventListener('click', () => {
    applyViewMode(btn.dataset.view);
  });
});

document.querySelectorAll('[data-shading]').forEach((btn) => {
  btn.addEventListener('click', () => {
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
    const res = await exportModelToGLB(currentModelRoot, debugManager, 'model.glb');
    const kb = (res.bytes / 1024).toFixed(1);
    if (res.mode === 'local') {
      showToast(`保存しました: ${res.relativePath} (${kb} KB)`);
    } else {
      showToast(`.GLB をダウンロードしました: ${res.filename} (${kb} KB)`);
    }
  } catch (err) {
    console.error(err);
    showToast(`.GLB 出力失敗: ${err.message}`);
  }
});

// 空間診断HUD 折りたたみ
document.getElementById('btn-hud-toggle')?.addEventListener('click', (e) => {
  const body = document.getElementById('hud-body');
  if (!body) return;
  const collapsed = body.classList.toggle('collapsed');
  e.currentTarget.textContent = collapsed ? '+' : '−';
});

// ===== lil-gui パネル =====
gui = new GUI({ title: 'Inspector' });
if (initView === 'quad' || initView === 'sheet') {
  gui.close();
}
const debugFolder = gui.addFolder('AI視覚デバッグ');
const debugControllers = [
  debugFolder.add(debugManager.flags, 'grid').name('床グリッド & XYZ軸').onChange(() => debugManager.applyAppearance(currentModelRoot)),
  debugFolder.add(debugManager.flags, 'bbox').name('バウンディングボックス').onChange(() => debugManager.applyAppearance(currentModelRoot)),
  debugFolder.add(debugManager.flags, 'colorId').name('カラーID表示').onChange(() => debugManager.applyAppearance(currentModelRoot)),
  debugFolder.add(debugManager.flags, 'wireframe').name('ワイヤーフレーム').onChange(() => debugManager.applyAppearance(currentModelRoot)),
];

const refFolder = gui.addFolder('参照画像オニオンスキン');
const refState = overlayManager.refState;
refFolder.add(refState, 'visible').name('表示').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add(refState, 'placement', ['background', 'foreground']).name('配置層').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add(refState, 'targetPane', ['auto', 'single', 'quad_front', 'quad_right']).name('対象ペイン').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add(refState, 'opacity', 0, 1, 0.02).name('不透明度').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add(refState, 'scale', 0.2, 3.0, 0.02).name('拡大率').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add(refState, 'offsetX', -400, 400, 1).name('Xオフセット').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add(refState, 'offsetY', -400, 400, 1).name('Yオフセット').onChange(() => overlayManager.renderReferenceLayer());
refFolder.add({ clearRef: () => overlayManager.clearReferenceImage() }, 'clearRef').name('参照画像をクリア');
refFolder.close();

let paramsFolder = null;
function rebuildParamsGUI() {
  if (paramsFolder) {
    paramsFolder.destroy();
  }
  paramsFolder = gui.addFolder('モデルパラメータ');
  for (const [key, val] of Object.entries(modelParams)) {
    if (typeof val === 'number') {
      const abs = Math.max(Math.abs(val), 0.2);
      paramsFolder
        .add(modelParams, key, Number((val - abs * 0.6).toFixed(3)), Number((val + abs * 0.6).toFixed(3)), 0.01)
        .onChange(() => rebuildModel({ fit: false }));
    } else if (typeof val === 'string' && /^#[0-9a-fA-F]{6}$/.test(val)) {
      paramsFolder.addColor(modelParams, key).onChange(() => rebuildModel({ fit: false }));
    } else if (typeof val === 'boolean') {
      paramsFolder.add(modelParams, key).onChange(() => rebuildModel({ fit: false }));
    }
  }
}
rebuildParamsGUI();

function syncDebugGUI() {
  debugControllers.forEach((c) => c.updateDisplay());
}

// ===== グローバル検証API (window.__MODELER__) =====
window.__MODELER__ = {
  setView(view) {
    applyViewMode(view);
    viewport.render();
    return viewport.getMode();
  },
  setShading(shading) {
    debugManager.setShading(shading, currentModelRoot);
    syncToolbarButtons();
    viewport.render();
    return debugManager.shading;
  },
  setDebug(opts = {}) {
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
    lastFocusName = partNameOrNull || null;
    viewport.setFocusTarget(findPartByName(lastFocusName));
    viewport.render();
    return lastFocusName;
  },
  getSpatialReport() {
    return computeSpatialReport(currentModelRoot);
  },
  getState() {
    return {
      view: viewport.getMode(),
      shading: debugManager.shading,
      debug: { ...debugManager.flags },
      focus: lastFocusName,
      params: { ...modelParams },
    };
  },
  exportGLB(filename = 'model.glb') {
    return exportModelToGLB(currentModelRoot, debugManager, filename);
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

// ===== 状態保持カスタム HMR (model.js 差替時にカメラ・赤ペン・参照画像を維持) =====
if (import.meta.hot) {
  import.meta.hot.accept('./model.js', (newMod) => {
    if (!newMod) return;
    currentModelModule = newMod;
    // 既存パラメータ値をなるべく維持しつつ新キーを取り込む
    modelParams = {
      ...(newMod.defaultParams || {}),
      ...modelParams,
    };
    rebuildModel({ fit: false });
    rebuildParamsGUI();
    showToast('model.js をホットリロードしました（状態保持）');
  });
}
