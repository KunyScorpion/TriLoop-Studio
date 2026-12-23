import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const THREE_QUARTER_AZ_RAD = THREE.MathUtils.degToRad(35);
const THREE_QUARTER_EL_RAD = THREE.MathUtils.degToRad(8);

const COMPARE_ANGLES = {
  front: { label: 'FRONT (+Z)', dir: [0, 0, 1], up: [0, 1, 0] },
  side: { label: 'SIDE (+X)', dir: [1, 0, 0], up: [0, 1, 0] },
  left: { label: 'LEFT (-X)', dir: [-1, 0, 0], up: [0, 1, 0] },
  back: { label: 'BACK (-Z)', dir: [0, 0, -1], up: [0, 1, 0] },
  top: { label: 'TOP (+Y)', dir: [0, 1, 0], up: [0, 0, -1] },
  '3/4': {
    label: '3/4',
    dir: [
      Math.sin(THREE_QUARTER_AZ_RAD) * Math.cos(THREE_QUARTER_EL_RAD),
      Math.sin(THREE_QUARTER_EL_RAD),
      Math.cos(THREE_QUARTER_AZ_RAD) * Math.cos(THREE_QUARTER_EL_RAD),
    ],
    up: [0, 1, 0],
  },
};

function toVec3Array(val, fallback = null) {
  if (Array.isArray(val) && val.length >= 3) {
    const x = Number(val[0]);
    const y = Number(val[1]);
    const z = Number(val[2]);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return [x, y, z];
    }
  } else if (val && typeof val === 'object') {
    const x = Number(val.x);
    const y = Number(val.y);
    const z = Number(val.z);
    if (Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)) {
      return [x, y, z];
    }
  }
  return fallback ? [...fallback] : null;
}

function normalizeCameraPresets(rawPresets, defaultFov = 38) {
  if (!rawPresets || typeof rawPresets !== 'object' || Array.isArray(rawPresets)) {
    return {};
  }
  const normalized = {};
  for (const [rawKey, def] of Object.entries(rawPresets)) {
    const key = String(rawKey || '').trim();
    if (!key || !def || typeof def !== 'object' || Array.isArray(def)) continue;
    const pos = toVec3Array(def.pos, null);
    const target = toVec3Array(def.target, null);
    if (!pos || !target) continue;

    const rawFov = Number(def.fov);
    const fov = Number.isFinite(rawFov) && rawFov > 0
      ? THREE.MathUtils.clamp(rawFov, 10, 140)
      : defaultFov;

    let up = toVec3Array(def.up, [0, 1, 0]);
    const upLenSq = up[0] * up[0] + up[1] * up[1] + up[2] * up[2];
    if (upLenSq < 1e-8) {
      up = [0, 1, 0];
    }

    const rawNear = Number(def.near);
    const near = def.near !== undefined && def.near !== null && Number.isFinite(rawNear) && rawNear > 0
      ? rawNear
      : null;
    const rawFar = Number(def.far);
    const far = def.far !== undefined && def.far !== null && Number.isFinite(rawFar) && rawFar > 0
      ? rawFar
      : null;

    const label = typeof def.label === 'string' && def.label.trim()
      ? def.label.trim()
      : key.toUpperCase();

    normalized[key] = { key, label, pos, target, fov, up, near, far };
  }
  return normalized;
}

function normalizeCompareAngle(raw, cameraPresets = {}) {
  const trimmed = String(raw || '').trim();
  const key = trimmed.toLowerCase();

  // 1. 標準正規キー一致
  if (Object.prototype.hasOwnProperty.call(COMPARE_ANGLES, key)) {
    return key;
  }

  // 2. シーン固有カメラプリセットキー一致（完全一致 → 大文字小文字無視）
  if (cameraPresets && typeof cameraPresets === 'object') {
    if (Object.prototype.hasOwnProperty.call(cameraPresets, trimmed)) {
      return trimmed;
    }
    const presetKey = Object.keys(cameraPresets).find((k) => k.toLowerCase() === key);
    if (presetKey) return presetKey;
  }

  // 3. 標準エイリアス一致
  if (key === '+z') return 'front';
  if (key === 'right' || key === '+x') return 'side';
  if (key === 'side_left' || key === '-x') return 'left';
  if (key === '-z') return 'back';
  if (key === 'plan' || key === '+y') return 'top';
  if (
    key === '34' ||
    key === 'three_quarter' ||
    key === 'three-quarter' ||
    key === 'quarter' ||
    key === 'persp'
  ) {
    return '3/4';
  }

  // 4. フォールバック
  return 'front';
}

function normalizeCompareProjection(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (key === 'ortho' || key === 'orthographic') return 'ortho';
  if (key === 'tele' || key === 'telephoto' || key === 'persp' || key === 'perspective') return 'tele';
  return 'auto';
}

/**
 * マルチビュー（single / quad / sheet / compare）＆ Auto-Fit カメラ管理
 */
export class ViewportManager {
  constructor(renderer, scene, domElement, overlayEl) {
    this.renderer = renderer;
    this.scene = scene;
    this.domElement = domElement;
    this.overlayEl = overlayEl;

    this.mode = 'single';
    this.fov = 38;
    this.lastBounds = new THREE.Box3(
      new THREE.Vector3(-0.5, 0, -0.5),
      new THREE.Vector3(0.5, 1, 0.5)
    );
    this.lastCenter = new THREE.Vector3(0, 0.5, 0);
    this.lastSize = new THREE.Vector3(1, 1, 1);
    this.focusTarget = null;
    this.externalControlsEnabled = true;

    this.compareState = {
      angle: 'front',
      projection: 'auto', // 'auto' | 'ortho' | 'tele'
      refLabel: '',
    };

    // 自由操作カメラ（single および quad の PERSP で使用）
    this.perspCamera = new THREE.PerspectiveCamera(this.fov, 1, 0.02, 200);
    this.perspCamera.position.set(1.4, 1.05, 1.85);

    this.controls = new OrbitControls(this.perspCamera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.45, 0);
    this.controls.update();

    this.cameraPresets = {};

    // 補助カメラ（直交 / ターンテーブル透視 / 比較用望遠透視 / 室内プリセット透視）
    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.02, 200);
    this.sheetPerspCamera = new THREE.PerspectiveCamera(this.fov, 1, 0.02, 200);
    this.compareTeleCamera = new THREE.PerspectiveCamera(22, 1, 0.02, 200);
    this.comparePresetCamera = new THREE.PerspectiveCamera(this.fov, 1, 0.03, 200);

    this.panesCache = [];
    this.lastWidth = 0;
    this.lastHeight = 0;
  }

  syncControlsEnabled() {
    const modeAllowsOrbit = this.mode === 'single' || this.mode === 'quad';
    this.controls.enabled = this.externalControlsEnabled && modeAllowsOrbit;
  }

  setMode(mode) {
    const allowed = ['single', 'quad', 'sheet', 'compare'];
    this.mode = allowed.includes(mode) ? mode : 'single';
    this.syncControlsEnabled();
    this.rebuildOverlay();
  }

  getMode() {
    return this.mode;
  }

  setCameraPresets(rawPresets, { preserveSelection = true } = {}) {
    this.cameraPresets = normalizeCameraPresets(rawPresets, this.fov);
    if (!preserveSelection) {
      if (!Object.prototype.hasOwnProperty.call(COMPARE_ANGLES, this.compareState.angle)) {
        this.compareState.angle = 'front';
      }
    } else {
      this.compareState.angle = normalizeCompareAngle(this.compareState.angle, this.cameraPresets);
    }
    this.rebuildOverlay();
  }

  listCameraPresets() {
    return Object.values(this.cameraPresets).map((p) => ({
      ...p,
      pos: [...p.pos],
      target: [...p.target],
      up: [...p.up],
    }));
  }

  getActiveComparePreset() {
    return this.cameraPresets[this.compareState.angle] || null;
  }

  getEffectiveCompareProjection() {
    if (this.getActiveComparePreset()) return 'preset';
    if (this.compareState.projection === 'ortho') return 'ortho';
    if (this.compareState.projection === 'tele') return 'tele';
    return this.compareState.angle === '3/4' ? 'tele' : 'ortho';
  }

  setCompareOptions({ angle, projection, refLabel } = {}) {
    if (angle !== undefined) {
      this.compareState.angle = normalizeCompareAngle(angle, this.cameraPresets);
    }
    if (projection !== undefined) {
      this.compareState.projection = normalizeCompareProjection(projection);
    }
    if (refLabel !== undefined) {
      this.compareState.refLabel = String(refLabel || '');
    }
    this.rebuildOverlay();
  }

  getCompareState() {
    const activePreset = this.getActiveComparePreset();
    return {
      ...this.compareState,
      effectiveProjection: this.getEffectiveCompareProjection(),
      isPreset: Boolean(activePreset),
      preset: activePreset ? activePreset.key : null,
      availablePresets: Object.keys(this.cameraPresets),
    };
  }

  setControlsEnabled(enabled) {
    this.externalControlsEnabled = Boolean(enabled);
    this.syncControlsEnabled();
  }

  /**
   * 現在のモードに応じたペイン定義（左上原点 CSS 座標）を返す
   */
  getPanes(width, height) {
    if (this.mode === 'compare') {
      const hw = Math.floor(width / 2);
      const rw = width - hw;
      const activePreset = this.getActiveComparePreset();
      const angleDef = COMPARE_ANGLES[this.compareState.angle] || COMPARE_ANGLES.front;
      const effProj = this.getEffectiveCompareProjection();
      const projTag = effProj === 'ortho' ? 'ORTHO' : 'TELE';
      const focusTag = this.focusTarget ? ` / FOCUS: ${this.focusTarget.name}` : '';
      const refLabel = this.compareState.refLabel
        ? `REF: ${this.compareState.refLabel}`
        : 'REF (未選択)';
      const rightLabel = activePreset
        ? `3D: ${activePreset.label} [FOV ${Math.round(activePreset.fov)}°]`
        : `3D: ${angleDef.label} [${projTag}]${focusTag}`;

      return [
        { id: 'compare_ref', label: refLabel, x: 0, y: 0, w: hw, h: height, type: 'ref_only' },
        {
          id: 'compare_3d',
          label: rightLabel,
          x: hw,
          y: 0,
          w: rw,
          h: height,
          type: 'compare_3d',
        },
      ];
    }

    if (this.mode === 'quad') {
      const hw = Math.floor(width / 2);
      const hh = Math.floor(height / 2);
      const rw = width - hw;
      const bh = height - hh;
      return [
        { id: 'persp', label: 'PERSP', x: 0, y: 0, w: hw, h: hh, type: 'main_persp' },
        { id: 'quad_top', label: 'TOP (+Y)', x: hw, y: 0, w: rw, h: hh, type: 'ortho', dir: [0, 1, 0], up: [0, 0, -1] },
        { id: 'quad_front', label: 'FRONT (+Z)', x: 0, y: hh, w: hw, h: bh, type: 'ortho', dir: [0, 0, 1], up: [0, 1, 0] },
        { id: 'quad_right', label: 'RIGHT (+X)', x: hw, y: hh, w: rw, h: bh, type: 'ortho', dir: [1, 0, 0], up: [0, 1, 0] },
      ];
    }

    if (this.mode === 'sheet') {
      const cw = Math.floor(width / 3);
      const ch = Math.floor(height / 3);
      const defs = [
        { id: 's0', label: 'FRONT (0°)', az: 0, el: 8, focus: false },
        { id: 's1', label: 'FRONT-R (45°)', az: 45, el: 10, focus: false },
        { id: 's2', label: 'RIGHT (90°)', az: 90, el: 8, focus: false },
        { id: 's3', label: 'BACK-R (135°)', az: 135, el: 10, focus: false },
        { id: 's4', label: 'BACK (180°)', az: 180, el: 8, focus: false },
        { id: 's5', label: 'LEFT (-90°)', az: -90, el: 8, focus: false },
        { id: 's6', label: 'HIGH ANGLE (俯瞰)', az: 30, el: 52, focus: false },
        { id: 's7', label: 'LOW ANGLE (煽り)', az: 25, el: -16, focus: false },
        { id: 's8', label: this.focusTarget ? `FOCUS (${this.focusTarget.name})` : 'FOCUS ZOOM', az: 14, el: 6, focus: true },
      ];
      return defs.map((d, i) => {
        const col = i % 3;
        const row = Math.floor(i / 3);
        const x = col * cw;
        const y = row * ch;
        const w = col === 2 ? width - cw * 2 : cw;
        const h = row === 2 ? height - ch * 2 : ch;
        return { ...d, x, y, w, h, type: 'sheet_persp' };
      });
    }

    return [
      { id: 'single', label: 'PERSP (FREE)', x: 0, y: 0, w: width, h: height, type: 'main_persp' },
    ];
  }

  /**
   * オーバーレイHTML（枠線・視点ラベル）を再生成
   */
  rebuildOverlay() {
    if (!this.overlayEl) return;
    const width = this.domElement.clientWidth || window.innerWidth;
    const height = this.domElement.clientHeight || window.innerHeight;
    this.panesCache = this.getPanes(width, height);
    this.lastWidth = width;
    this.lastHeight = height;

    this.overlayEl.innerHTML = '';
    for (const p of this.panesCache) {
      const frame = document.createElement('div');
      frame.className = 'pane-frame';
      frame.dataset.paneId = p.id;
      frame.style.left = `${p.x}px`;
      frame.style.top = `${p.y}px`;
      frame.style.width = `${p.w}px`;
      frame.style.height = `${p.h}px`;

      const lbl = document.createElement('div');
      lbl.className = 'pane-label';
      lbl.textContent = p.label;
      frame.appendChild(lbl);
      this.overlayEl.appendChild(frame);
    }
  }

  /**
   * カメラやプリセット選択を変更せずモデルのバウンディングボックスのみを更新する
   */
  updateModelBounds(modelRoot) {
    if (!modelRoot) return;
    modelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(modelRoot);
    if (!box.isEmpty()) {
      this.lastBounds.copy(box);
      box.getCenter(this.lastCenter);
      box.getSize(this.lastSize);
    }
  }

  /**
   * モデルのBBoxから全ビューを最適フレーミングする
   */
  fitCamera(modelRoot, focusObject = null) {
    this.updateModelBounds(modelRoot);

    if (focusObject !== undefined) {
      this.focusTarget = focusObject;
    }

    const radius = Math.max(
      this.lastSize.length() * 0.5,
      0.25
    );
    const fovRad = THREE.MathUtils.degToRad(this.fov);
    const dist = (radius / Math.sin(fovRad * 0.5)) * 1.18;

    const dir = new THREE.Vector3(0.45, 0.28, 0.85).normalize();
    this.controls.target.copy(this.lastCenter);
    this.perspCamera.position.copy(this.lastCenter).addScaledVector(dir, dist);
    this.perspCamera.near = Math.max(0.01, dist * 0.02);
    this.perspCamera.far = Math.max(50, dist * 20);
    this.perspCamera.updateProjectionMatrix();
    this.controls.update();

    this.rebuildOverlay();
  }

  setFocusTarget(obj) {
    this.focusTarget = obj || null;
    this.rebuildOverlay();
  }

  /**
   * 1フレーム分のマルチビュー描画を実行
   */
  render() {
    const width = this.domElement.clientWidth || window.innerWidth;
    const height = this.domElement.clientHeight || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    if (width !== this.lastWidth || height !== this.lastHeight) {
      this.rebuildOverlay();
    }

    this.controls.update();

    const panes = this.panesCache.length > 0 ? this.panesCache : this.getPanes(width, height);
    const renderer = this.renderer;

    renderer.setScissorTest(false);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.setScissorTest(true);

    const center = this.lastCenter;
    const size = this.lastSize;
    const maxDim = Math.max(size.x, size.y, size.z, 0.35);

    for (const p of panes) {
      if (p.type === 'ref_only') {
        continue;
      }

      // WebGL の原点は左下なので Y を反転
      const glY = height - (p.y + p.h);
      renderer.setViewport(p.x, glY, p.w, p.h);
      renderer.setScissor(p.x, glY, p.w, p.h);

      const aspect = Math.max(0.1, p.w / Math.max(1, p.h));

      if (p.type === 'main_persp') {
        this.perspCamera.aspect = aspect;
        this.perspCamera.updateProjectionMatrix();
        renderer.render(this.scene, this.perspCamera);
      } else if (p.type === 'compare_3d') {
        const activePreset = this.getActiveComparePreset();
        if (activePreset) {
          const cam = this.comparePresetCamera;
          cam.fov = activePreset.fov;
          cam.aspect = aspect;
          cam.up.set(activePreset.up[0], activePreset.up[1], activePreset.up[2]).normalize();
          cam.position.set(activePreset.pos[0], activePreset.pos[1], activePreset.pos[2]);
          const modelMaxDim = Math.max(size.x, size.y, size.z, 0.35);
          cam.near = activePreset.near ?? 0.03;
          cam.far = activePreset.far ?? Math.max(100, modelMaxDim * 20);
          cam.lookAt(activePreset.target[0], activePreset.target[1], activePreset.target[2]);
          cam.updateProjectionMatrix();
          renderer.render(this.scene, cam);
        } else {
          const angleDef = COMPARE_ANGLES[this.compareState.angle] || COMPARE_ANGLES.front;
          const effProj = this.getEffectiveCompareProjection();

          let targetBox = this.lastBounds;
          if (this.focusTarget) {
            this.focusTarget.updateMatrixWorld(true);
            const fBox = new THREE.Box3().setFromObject(this.focusTarget);
            if (!fBox.isEmpty()) {
              targetBox = fBox;
            }
          }

          const targetCenter = new THREE.Vector3();
          targetBox.getCenter(targetCenter);

          const viewDir = new THREE.Vector3(angleDef.dir[0], angleDef.dir[1], angleDef.dir[2]).normalize();
          const preferredUp = Array.isArray(angleDef.up)
            ? new THREE.Vector3(angleDef.up[0], angleDef.up[1], angleDef.up[2]).normalize()
            : new THREE.Vector3(0, 1, 0);
          const right = new THREE.Vector3().crossVectors(preferredUp, viewDir);
          if (right.lengthSq() < 1e-6) {
            right.set(1, 0, 0);
          } else {
            right.normalize();
          }
          const camUp = new THREE.Vector3().crossVectors(viewDir, right).normalize();

          // BBox の 8 頂点をカメラ基底に射影して、斜め 3/4 でも確実に見切れない範囲を算出
          const min = targetBox.min;
          const max = targetBox.max;
          let halfWBox = 0;
          let halfHBox = 0;
          let halfDBox = 0;
          const corner = new THREE.Vector3();
          for (const cx of [min.x, max.x]) {
            for (const cy of [min.y, max.y]) {
              for (const cz of [min.z, max.z]) {
                corner.set(cx - targetCenter.x, cy - targetCenter.y, cz - targetCenter.z);
                halfWBox = Math.max(halfWBox, Math.abs(corner.dot(right)));
                halfHBox = Math.max(halfHBox, Math.abs(corner.dot(camUp)));
                halfDBox = Math.max(halfDBox, Math.abs(corner.dot(viewDir)));
              }
            }
          }

          const margin = 1.28;
          const modelMaxDim = Math.max(size.x, size.y, size.z, 0.35);

          if (effProj === 'ortho') {
            const cam = this.orthoCamera;
            let halfH = Math.max(halfHBox, 0.04) * margin;
            let halfW = halfH * aspect;
            const minHalfW = Math.max(halfWBox, 0.04) * margin;
            if (halfW < minHalfW) {
              halfW = minHalfW;
              halfH = halfW / aspect;
            }
            // 上部ドック分の視覚的余白を確保するため中心を少し下げる
            const shiftedCenter = targetCenter.clone().addScaledVector(camUp, halfH * 0.06);
            // 手前の他パーツが near クリップで切れないようモデル全体サイズ基準で距離確保
            const orthoDist = Math.max(5, modelMaxDim * 4);
            cam.left = -halfW;
            cam.right = halfW;
            cam.top = halfH;
            cam.bottom = -halfH;
            cam.near = 0.01;
            cam.far = orthoDist * 4;
            cam.up.copy(camUp);
            cam.position.copy(shiftedCenter).addScaledVector(viewDir, orthoDist);
            cam.lookAt(shiftedCenter);
            cam.updateProjectionMatrix();
            renderer.render(this.scene, cam);
          } else {
            const cam = this.compareTeleCamera;
            cam.aspect = aspect;
            const fovV = THREE.MathUtils.degToRad(cam.fov);
            const tanV = Math.tan(fovV * 0.5);
            const tanH = tanV * aspect;
            const distV = (Math.max(halfHBox, 0.04) * margin) / tanV;
            const distH = (Math.max(halfWBox, 0.04) * margin) / tanH;
            const fitDist = Math.max(distV, distH) + halfDBox;
            const shiftedCenter = targetCenter.clone().addScaledVector(camUp, Math.max(halfHBox, 0.04) * 0.07);

            cam.up.copy(camUp);
            cam.position.copy(shiftedCenter).addScaledVector(viewDir, fitDist);
            cam.lookAt(shiftedCenter);
            cam.near = Math.max(0.01, fitDist - modelMaxDim * 2);
            cam.far = Math.max(50, fitDist + modelMaxDim * 6);
            cam.updateProjectionMatrix();
            renderer.render(this.scene, cam);
          }
        }
      } else if (p.type === 'ortho') {
        const cam = this.orthoCamera;
        let viewW;
        let viewH;
        if (Math.abs(p.dir[1]) > 0.5) {
          // TOP (+Y)
          viewW = Math.max(size.x, 0.35);
          viewH = Math.max(size.z, 0.35);
        } else if (Math.abs(p.dir[2]) > 0.5) {
          // FRONT (+Z)
          viewW = Math.max(size.x, 0.35);
          viewH = Math.max(size.y, 0.35);
        } else {
          // RIGHT (+X)
          viewW = Math.max(size.z, 0.35);
          viewH = Math.max(size.y, 0.35);
        }

        const margin = 1.32;
        let halfH = viewH * 0.5 * margin;
        let halfW = halfH * aspect;
        if (halfW < viewW * 0.5 * margin) {
          halfW = viewW * 0.5 * margin;
          halfH = halfW / aspect;
        }

        cam.left = -halfW;
        cam.right = halfW;
        cam.top = halfH;
        cam.bottom = -halfH;
        const orthoDist = Math.max(5, maxDim * 4);
        cam.near = 0.01;
        cam.far = orthoDist * 4;
        cam.up.set(p.up[0], p.up[1], p.up[2]);
        cam.position.set(
          center.x + p.dir[0] * orthoDist,
          center.y + p.dir[1] * orthoDist,
          center.z + p.dir[2] * orthoDist
        );
        cam.lookAt(center);
        cam.updateProjectionMatrix();
        renderer.render(this.scene, cam);
      } else if (p.type === 'sheet_persp') {
        const cam = this.sheetPerspCamera;
        cam.aspect = aspect;

        let target = center.clone();
        let targetSize = size.clone();

        if (p.focus) {
          if (this.focusTarget) {
            this.focusTarget.updateMatrixWorld(true);
            const fBox = new THREE.Box3().setFromObject(this.focusTarget);
            if (!fBox.isEmpty()) {
              fBox.getCenter(target);
              fBox.getSize(targetSize);
            }
          } else {
            // 未指定時はモデル上部（頭・上半身ゾーン）へズーム
            target.set(
              center.x,
              this.lastBounds.min.y + size.y * 0.72,
              center.z
            );
            targetSize.set(size.x * 0.48, size.y * 0.48, size.z * 0.48);
          }
        }

        const r = Math.max(targetSize.length() * 0.5, 0.16);
        const fovRad = THREE.MathUtils.degToRad(this.fov);
        // 煽り時でも床下に潜りすぎないよう距離を調整
        const fitDist = (r / Math.sin(fovRad * 0.5)) * (p.focus ? 1.12 : 1.18);

        const az = THREE.MathUtils.degToRad(p.az);
        const el = THREE.MathUtils.degToRad(p.el);
        const cosEl = Math.cos(el);
        const dx = Math.sin(az) * cosEl;
        const dy = Math.sin(el);
        const dz = Math.cos(az) * cosEl;

        cam.up.set(0, 1, 0);
        cam.position.set(
          target.x + dx * fitDist,
          Math.max(0.06, target.y + dy * fitDist),
          target.z + dz * fitDist
        );
        cam.lookAt(target);
        cam.near = Math.max(0.01, fitDist * 0.02);
        cam.far = Math.max(50, fitDist * 20);
        cam.updateProjectionMatrix();
        renderer.render(this.scene, cam);
      }
    }

    renderer.setScissorTest(false);
  }
}
