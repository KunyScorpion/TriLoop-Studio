import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

/**
 * マルチビュー（single / quad / sheet）＆ Auto-Fit カメラ管理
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

    // 自由操作カメラ（single および quad の PERSP で使用）
    this.perspCamera = new THREE.PerspectiveCamera(this.fov, 1, 0.02, 200);
    this.perspCamera.position.set(1.4, 1.05, 1.85);

    this.controls = new OrbitControls(this.perspCamera, domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.target.set(0, 0.45, 0);
    this.controls.update();

    // 補助カメラ（直交 / ターンテーブル透視）
    this.orthoCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.02, 200);
    this.sheetPerspCamera = new THREE.PerspectiveCamera(this.fov, 1, 0.02, 200);

    this.panesCache = [];
    this.lastWidth = 0;
    this.lastHeight = 0;
  }

  setMode(mode) {
    const allowed = ['single', 'quad', 'sheet'];
    this.mode = allowed.includes(mode) ? mode : 'single';
    this.rebuildOverlay();
  }

  getMode() {
    return this.mode;
  }

  setControlsEnabled(enabled) {
    this.controls.enabled = Boolean(enabled);
  }

  /**
   * 現在のモードに応じたペイン定義（左上原点 CSS 座標）を返す
   */
  getPanes(width, height) {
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
   * モデルのBBoxから全ビューを最適フレーミングする
   */
  fitCamera(modelRoot, focusObject = null) {
    if (modelRoot) {
      modelRoot.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(modelRoot);
      if (!box.isEmpty()) {
        this.lastBounds.copy(box);
        box.getCenter(this.lastCenter);
        box.getSize(this.lastSize);
      }
    }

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
      // WebGL の原点は左下なので Y を反転
      const glY = height - (p.y + p.h);
      renderer.setViewport(p.x, glY, p.w, p.h);
      renderer.setScissor(p.x, glY, p.w, p.h);

      const aspect = Math.max(0.1, p.w / Math.max(1, p.h));

      if (p.type === 'main_persp') {
        this.perspCamera.aspect = aspect;
        this.perspCamera.updateProjectionMatrix();
        renderer.render(this.scene, this.perspCamera);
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
