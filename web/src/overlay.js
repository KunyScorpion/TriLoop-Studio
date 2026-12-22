/**
 * 参照画像オニオンスキン＆ブラウザ内蔵「赤ペン添削オーバーレイ」
 */
export class OverlayManager {
  constructor({
    refBgEl,
    refFgEl,
    annotCanvas,
    glCanvas,
    viewport,
    onModeChange,
    onNotify,
  }) {
    this.refBgEl = refBgEl;
    this.refFgEl = refFgEl;
    this.annotCanvas = annotCanvas;
    this.ctx = annotCanvas.getContext('2d');
    this.glCanvas = glCanvas;
    this.viewport = viewport;
    this.onModeChange = onModeChange || (() => {});
    this.onNotify = onNotify || (() => {});

    // 参照画像状態
    this.refImage = null;
    this.refDataUrl = '';
    this.refState = {
      visible: true,
      placement: 'background', // 'background' | 'foreground'
      targetPane: 'auto', // 'auto' | 'single' | 'quad_front' | 'quad_right'
      opacity: 0.45,
      scale: 1.0,
      offsetX: 0,
      offsetY: 0,
    };

    // 赤ペン状態
    this.annotActive = false;
    this.tool = 'red'; // 'red' | 'blue' | 'text'
    this.lineWidth = 4;
    this.actions = []; // { type: 'stroke', color, width, points } | { type: 'text', color, text, x, y, size }
    this.currentStroke = null;
    this.isDrawing = false;
    this.pendingTextPos = null;

    this.resize();
    this.bindEvents();
  }

  resize() {
    const w = this.glCanvas.clientWidth || window.innerWidth;
    const h = this.glCanvas.clientHeight || window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.annotCanvas.width = Math.round(w * dpr);
    this.annotCanvas.height = Math.round(h * dpr);
    this.annotCanvas.style.width = `${w}px`;
    this.annotCanvas.style.height = `${h}px`;
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    this.redrawAnnotations();
    this.renderReferenceLayer();
  }

  bindEvents() {
    const canvas = this.annotCanvas;

    const getPos = (e) => {
      const rect = canvas.getBoundingClientRect();
      return {
        x: e.clientX - rect.left,
        y: e.clientY - rect.top,
      };
    };

    canvas.addEventListener('pointerdown', (e) => {
      if (!this.annotActive) return;
      if (e.button !== 0) return;

      const pos = getPos(e);
      if (this.tool === 'text') {
        this.openTextStampPopup(pos.x, pos.y);
        return;
      }

      canvas.setPointerCapture(e.pointerId);
      this.isDrawing = true;
      this.currentStroke = {
        type: 'stroke',
        color: this.tool === 'blue' ? '#2b9cff' : '#ff2e4c',
        width: this.lineWidth,
        points: [pos],
      };
      this.redrawAnnotations();
    });

    canvas.addEventListener('pointermove', (e) => {
      if (!this.annotActive || !this.isDrawing || !this.currentStroke) return;
      this.currentStroke.points.push(getPos(e));
      this.redrawAnnotations();
    });

    const endStroke = () => {
      if (!this.isDrawing || !this.currentStroke) return;
      this.isDrawing = false;
      if (this.currentStroke.points.length >= 1) {
        this.actions.push(this.currentStroke);
      }
      this.currentStroke = null;
      this.redrawAnnotations();
    };

    canvas.addEventListener('pointerup', endStroke);
    canvas.addEventListener('pointercancel', endStroke);

    // テキストスタンプポップアップ
    const popup = document.getElementById('text-stamp-popup');
    const input = document.getElementById('text-stamp-input');
    const okBtn = document.getElementById('text-stamp-ok');
    const cancelBtn = document.getElementById('text-stamp-cancel');

    const commitText = () => {
      const text = input.value.trim();
      if (text && this.pendingTextPos) {
        this.actions.push({
          type: 'text',
          color: '#ff2e4c',
          text,
          x: this.pendingTextPos.x,
          y: this.pendingTextPos.y,
          size: Math.max(14, this.lineWidth * 3.5),
        });
        this.redrawAnnotations();
      }
      input.value = '';
      this.pendingTextPos = null;
      popup.classList.add('hidden');
    };

    okBtn?.addEventListener('click', commitText);
    cancelBtn?.addEventListener('click', () => {
      input.value = '';
      this.pendingTextPos = null;
      popup.classList.add('hidden');
    });
    input?.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') commitText();
      if (e.key === 'Escape') {
        input.value = '';
        this.pendingTextPos = null;
        popup.classList.add('hidden');
      }
    });
  }

  openTextStampPopup(x, y) {
    const popup = document.getElementById('text-stamp-popup');
    const input = document.getElementById('text-stamp-input');
    if (!popup || !input) return;
    this.pendingTextPos = { x, y };
    popup.style.left = `${Math.min(x, window.innerWidth - 330)}px`;
    popup.style.top = `${Math.min(y + 8, window.innerHeight - 50)}px`;
    popup.classList.remove('hidden');
    input.focus();
  }

  setAnnotationActive(active) {
    this.annotActive = Boolean(active);
    this.annotCanvas.classList.toggle('active', this.annotActive && this.tool !== 'text');
    this.annotCanvas.classList.toggle('text-mode', this.annotActive && this.tool === 'text');
    this.viewport.setControlsEnabled(!this.annotActive);
    this.onModeChange(this.annotActive);
  }

  setTool(tool) {
    this.tool = tool;
    if (this.annotActive) {
      this.annotCanvas.classList.toggle('active', tool !== 'text');
      this.annotCanvas.classList.toggle('text-mode', tool === 'text');
    }
  }

  setLineWidth(width) {
    this.lineWidth = Number(width) || 4;
  }

  undo() {
    this.actions.pop();
    this.redrawAnnotations();
  }

  clear() {
    this.actions = [];
    this.currentStroke = null;
    this.redrawAnnotations();
  }

  /**
   * 描画アクション列を任意の 2D コンテキストへ描く
   */
  drawActionsOnContext(ctx, actionsList = this.actions, extraStroke = null) {
    const all = extraStroke ? [...actionsList, extraStroke] : actionsList;
    for (const act of all) {
      if (act.type === 'stroke') {
        const pts = act.points;
        if (pts.length === 0) continue;
        ctx.save();
        ctx.strokeStyle = act.color;
        ctx.fillStyle = act.color;
        ctx.lineWidth = act.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (pts.length === 1) {
          ctx.beginPath();
          ctx.arc(pts[0].x, pts[0].y, act.width * 0.5, 0, Math.PI * 2);
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.moveTo(pts[0].x, pts[0].y);
          for (let i = 1; i < pts.length; i++) {
            ctx.lineTo(pts[i].x, pts[i].y);
          }
          ctx.stroke();
        }
        ctx.restore();
      } else if (act.type === 'text') {
        ctx.save();
        const fontSize = act.size || 16;
        ctx.font = `700 ${fontSize}px 'Segoe UI', 'Yu Gothic UI', sans-serif`;
        const metrics = ctx.measureText(act.text);
        const padX = 7;
        const padY = 4;
        const boxW = metrics.width + padX * 2;
        const boxH = fontSize + padY * 2;

        ctx.fillStyle = 'rgba(18, 12, 16, 0.85)';
        ctx.strokeStyle = act.color || '#ff2e4c';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(act.x, act.y - boxH + 4, boxW, boxH, 6);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.fillText(act.text, act.x + padX, act.y - padY);
        ctx.restore();
      }
    }
  }

  redrawAnnotations() {
    const w = this.glCanvas.clientWidth || window.innerWidth;
    const h = this.glCanvas.clientHeight || window.innerHeight;
    this.ctx.clearRect(0, 0, w, h);
    this.drawActionsOnContext(this.ctx, this.actions, this.currentStroke);
  }

  /**
   * 参照画像ファイルを読み込む
   */
  loadReferenceFile(file) {
    if (!file || !file.type.startsWith('image/')) {
      this.onNotify('画像ファイル（PNG/JPG/WebP等）を選択してください。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        this.refImage = img;
        this.refDataUrl = String(reader.result);
        this.refState.visible = true;
        this.renderReferenceLayer();
        this.onNotify(`参照画像を読み込みました: ${file.name}`);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  clearReferenceImage() {
    this.refImage = null;
    this.refDataUrl = '';
    this.renderReferenceLayer();
  }

  getActiveRefPaneRect(width, height) {
    const panes = this.viewport.getPanes(width, height);
    const mode = this.viewport.getMode();
    const target = this.refState.targetPane;

    if (target === 'auto') {
      if (mode === 'quad') return panes.find((p) => p.id === 'quad_front') || panes[0];
      return panes[0];
    }
    if (target === 'quad_front' || target === 'quad_right') {
      return panes.find((p) => p.id === target) || panes[0];
    }
    return panes[0];
  }

  renderReferenceLayer() {
    this.refBgEl.innerHTML = '';
    this.refFgEl.innerHTML = '';
    this.refBgEl.classList.add('hidden');
    this.refFgEl.classList.add('hidden');

    if (!this.refImage || !this.refState.visible) return;

    const w = this.glCanvas.clientWidth || window.innerWidth;
    const h = this.glCanvas.clientHeight || window.innerHeight;
    const pane = this.getActiveRefPaneRect(w, h);
    if (!pane) return;

    const layer = this.refState.placement === 'foreground' ? this.refFgEl : this.refBgEl;
    layer.classList.remove('hidden');

    const box = document.createElement('div');
    box.className = 'ref-pane-box';
    box.style.left = `${pane.x}px`;
    box.style.top = `${pane.y}px`;
    box.style.width = `${pane.w}px`;
    box.style.height = `${pane.h}px`;

    const img = document.createElement('img');
    img.src = this.refDataUrl;
    const fitScale = Math.min(pane.w / this.refImage.width, pane.h / this.refImage.height);
    const drawW = this.refImage.width * fitScale * this.refState.scale;
    const drawH = this.refImage.height * fitScale * this.refState.scale;
    img.style.width = `${drawW}px`;
    img.style.height = `${drawH}px`;
    img.style.opacity = String(this.refState.opacity);
    img.style.transform = `translate(calc(-50% + ${this.refState.offsetX}px), calc(-50% + ${this.refState.offsetY}px))`;

    box.appendChild(img);
    layer.appendChild(box);
  }

  /**
   * 合成 PNG（背景 + 参照画像 + 3D + 枠ラベル + 赤ペン層）を Canvas で生成
   */
  composeSnapshotCanvas() {
    const w = this.glCanvas.clientWidth || window.innerWidth;
    const h = this.glCanvas.clientHeight || window.innerHeight;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const ctx = out.getContext('2d');

    // 1. 背景グラデーション
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, '#1c222d');
    grad.addColorStop(1, '#11151d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    const drawRefOnCtx = () => {
      if (!this.refImage || !this.refState.visible) return;
      const pane = this.getActiveRefPaneRect(w, h);
      if (!pane) return;
      ctx.save();
      ctx.beginPath();
      ctx.rect(pane.x, pane.y, pane.w, pane.h);
      ctx.clip();
      ctx.globalAlpha = this.refState.opacity;
      const fitScale = Math.min(pane.w / this.refImage.width, pane.h / this.refImage.height);
      const drawW = this.refImage.width * fitScale * this.refState.scale;
      const drawH = this.refImage.height * fitScale * this.refState.scale;
      const dx = pane.x + (pane.w - drawW) * 0.5 + this.refState.offsetX;
      const dy = pane.y + (pane.h - drawH) * 0.5 + this.refState.offsetY;
      ctx.drawImage(this.refImage, dx, dy, drawW, drawH);
      ctx.restore();
    };

    // 2. 背面参照画像
    if (this.refState.placement === 'background') drawRefOnCtx();

    // 3. WebGL 描画（最新フレームをレンダリングしてから転写）
    this.viewport.render();
    ctx.drawImage(this.glCanvas, 0, 0, w, h);

    // 4. 前面参照画像
    if (this.refState.placement === 'foreground') drawRefOnCtx();

    // 5. ビュー分割枠＆ラベル
    const panes = this.viewport.getPanes(w, h);
    ctx.save();
    for (const p of panes) {
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.strokeRect(p.x + 0.5, p.y + 0.5, p.w - 1, p.h - 1);

      ctx.font = '600 11px "Segoe UI", sans-serif';
      const tw = ctx.measureText(p.label).width;
      ctx.fillStyle = 'rgba(10,14,22,0.75)';
      ctx.fillRect(p.x + 8, p.y + 8, tw + 14, 20);
      ctx.fillStyle = '#f3f6fb';
      ctx.fillText(p.label, p.x + 15, p.y + 22);
    }
    ctx.restore();

    // 6. 赤ペン・テキストスタンプ
    this.drawActionsOnContext(ctx, this.actions, null);
    return out;
  }

  downloadAnnotatedPNG(filename = 'ai-modeler-annotated.png') {
    const canvas = this.composeSnapshotCanvas();
    const link = document.createElement('a');
    link.download = filename;
    link.href = canvas.toDataURL('image/png');
    link.click();
    this.onNotify('赤ペン入りPNG画像をダウンロードしました。');
  }

  async copyAnnotatedPNG() {
    try {
      const canvas = this.composeSnapshotCanvas();
      const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG生成に失敗しました');
      if (navigator.clipboard && window.ClipboardItem) {
        await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
        this.onNotify('赤ペン入り画像をクリップボードへコピーしました！');
      } else {
        this.downloadAnnotatedPNG();
      }
    } catch (err) {
      this.onNotify(`コピーに失敗したため保存します: ${err.message}`);
      this.downloadAnnotatedPNG();
    }
  }
}
