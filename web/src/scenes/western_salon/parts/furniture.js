import * as THREE from 'three';

// =====================================================================
// 高解像度プロシージャルテクスチャ群（CanvasTexture）
// すべて blender.material = 'custom' で使用し、Blender側での上書きを防止する
// =====================================================================

/**
 * 決定論的疑似乱数（テクスチャの自然なムラ・織目・石目用）
 */
function seededRandom(seed) {
  let s = seed % 2147483647;
  if (s <= 0) s += 2147483646;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/**
 * ペルシャ絨毯テクスチャ（1024×768）— 既存維持
 */
function createPersianRugTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#e7dac0';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#6c2924';
      ctx.lineWidth = 52;
      ctx.strokeRect(26, 26, w - 52, h - 52);

      ctx.strokeStyle = '#c9a66b';
      ctx.lineWidth = 8;
      ctx.strokeRect(56, 56, w - 112, h - 112);

      ctx.strokeStyle = '#334050';
      ctx.lineWidth = 22;
      ctx.strokeRect(72, 72, w - 144, h - 144);

      ctx.strokeStyle = '#9c4c3a';
      ctx.lineWidth = 6;
      ctx.strokeRect(92, 92, w - 184, h - 184);

      for (let x = 110; x < w - 110; x += 36) {
        for (const y of [26, h - 26]) {
          ctx.fillStyle = '#e3c78e';
          ctx.beginPath();
          ctx.arc(x, y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      for (let y = 110; y < h - 110; y += 36) {
        for (const x of [26, w - 26]) {
          ctx.fillStyle = '#e3c78e';
          ctx.beginPath();
          ctx.arc(x, y, 6, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      const motifCols = ['#8a3b2e', '#4d6a49', '#b88b48', '#415164'];
      for (let gx = 150; gx < w - 140; gx += 68) {
        for (let gy = 140; gy < h - 130; gy += 64) {
          const jx = gx + (gy % 128 === 0 ? 16 : -8);
          ctx.fillStyle = motifCols[Math.round(gx + gy) % motifCols.length];
          ctx.beginPath();
          ctx.ellipse(jx, gy, 11, 7, ((gx + gy) % 5) * 0.4, 0, Math.PI * 2);
          ctx.fill();
          ctx.fillStyle = '#d9b778';
          ctx.beginPath();
          ctx.arc(jx, gy, 3.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.fillStyle = '#7e2f28';
      ctx.beginPath();
      ctx.ellipse(0, 0, 175, 118, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#d4b270';
      ctx.lineWidth = 6;
      ctx.stroke();

      ctx.fillStyle = '#334050';
      ctx.beginPath();
      ctx.ellipse(0, 0, 112, 74, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#e4d5b6';
      ctx.beginPath();
      ctx.ellipse(0, 0, 62, 40, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },
    { width: 1024, height: 768, name: 'ws_persian_rug_tex' }
  );
}

/**
 * ベルベット布目織りノイズをキャンバスへ重ねる
 */
function paintVelvetWeave(ctx, w, h, seed = 101, strength = 1.0) {
  const rand = seededRandom(seed);
  // 繊細な縦横織りスジ（目立ちすぎない滑らかなベルベット質感）
  for (let i = 0; i < 420; i++) {
    const x = rand() * w;
    ctx.fillStyle = i % 2 === 0
      ? `rgba(255, 255, 240, ${0.01 * strength})`
      : `rgba(18, 28, 12, ${0.012 * strength})`;
    ctx.fillRect(x, 0, 1 + rand(), h);
  }
  for (let i = 0; i < 420; i++) {
    const y = rand() * h;
    ctx.fillStyle = i % 2 === 0
      ? `rgba(255, 255, 240, ${0.01 * strength})`
      : `rgba(18, 28, 12, ${0.012 * strength})`;
    ctx.fillRect(0, y, w, 1 + rand());
  }
  // 柔らかいベルベット起毛ムラ
  for (let i = 0; i < 220; i++) {
    const px = rand() * w;
    const py = rand() * h;
    const r = 18 + rand() * 48;
    const g = ctx.createRadialGradient(px, py, 2, px, py, r);
    const light = rand() > 0.48;
    g.addColorStop(0, light ? `rgba(195,220,165,${0.028 * strength})` : `rgba(25,40,18,${0.032 * strength})`);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(px, py, r, 0, Math.PI * 2);
    ctx.fill();
  }
}

/**
 * 菱形（ダイヤモンド）ボタン留めタフティング張地テクスチャ（1024×1024）
 * ソファ背もたれ前面用（ボタンの深い凹み・放射しわ・布目織り・外周暗み）
 */
function createTuftedVelvetTexture(H, { cols = 9, rows = 3, name = 'ws_tufted_velvet_1024' } = {}) {
  return H.canvasTexture(
    (ctx, w, h) => {
      // ベース：落ち着いたセージ〜オリーブグリーン
      const baseGrad = ctx.createLinearGradient(0, 0, 0, h);
      baseGrad.addColorStop(0.0, '#7e9a63');
      baseGrad.addColorStop(0.42, '#6f8d56');
      baseGrad.addColorStop(0.84, '#5e7947');
      baseGrad.addColorStop(1.0, '#4c6438');
      ctx.fillStyle = baseGrad;
      ctx.fillRect(0, 0, w, h);

      const cellW = w / cols;
      const cellH = h / (rows + 0.9);
      const topPad = cellH * 0.62;

      // ダイヤセルごとのふくらみ明部
      for (let r = -1; r <= rows + 1; r++) {
        for (let c = -1; c <= cols + 1; c++) {
          const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
          const cx = c * cellW + offsetX;
          const cy = topPad + r * cellH;
          const puffX = cx + cellW * 0.5;
          const puffY = cy;

          const puffGrad = ctx.createRadialGradient(
            puffX,
            puffY - cellH * 0.08,
            cellW * 0.06,
            puffX,
            puffY,
            Math.max(cellW, cellH) * 0.58
          );
          puffGrad.addColorStop(0.0, 'rgba(176, 206, 140, 0.34)');
          puffGrad.addColorStop(0.45, 'rgba(130, 160, 98, 0.14)');
          puffGrad.addColorStop(0.82, 'rgba(42, 60, 28, 0.18)');
          puffGrad.addColorStop(1.0, 'rgba(26, 38, 16, 0.34)');
          ctx.fillStyle = puffGrad;
          ctx.beginPath();
          ctx.moveTo(puffX, puffY - cellH * 0.56);
          ctx.lineTo(puffX + cellW * 0.52, puffY);
          ctx.lineTo(puffX, puffY + cellH * 0.56);
          ctx.lineTo(puffX - cellW * 0.52, puffY);
          ctx.closePath();
          ctx.fill();
        }
      }

      // 菱形ステッチ＆深い折り目ライン
      for (let r = 0; r <= rows; r++) {
        for (let c = -1; c <= cols + 1; c++) {
          const offsetX = r % 2 === 0 ? 0 : cellW * 0.5;
          const bx = c * cellW + offsetX;
          const by = topPad + r * cellH;

          // 上部方向への伸びしわ（最上段〜縁）
          if (r === 0) {
            ctx.strokeStyle = 'rgba(32, 48, 22, 0.42)';
            ctx.lineWidth = 4.2;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.quadraticCurveTo(bx - cellW * 0.04, by * 0.45, bx, 0);
            ctx.stroke();

            ctx.strokeStyle = 'rgba(195, 220, 160, 0.16)';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(bx + 5, by - 4);
            ctx.lineTo(bx + 5, 0);
            ctx.stroke();
          }

          // 斜め4方向タフト折り目
          const dirs = [
            [cellW * 0.5, -cellH],
            [-cellW * 0.5, -cellH],
            [cellW * 0.5, cellH],
            [-cellW * 0.5, cellH],
          ];
          for (const [dx, dy] of dirs) {
            const g = ctx.createLinearGradient(bx, by, bx + dx, by + dy);
            g.addColorStop(0.0, 'rgba(22, 34, 14, 0.68)');
            g.addColorStop(0.28, 'rgba(34, 50, 22, 0.46)');
            g.addColorStop(0.5, 'rgba(34, 50, 22, 0.28)');
            g.addColorStop(0.72, 'rgba(34, 50, 22, 0.46)');
            g.addColorStop(1.0, 'rgba(22, 34, 14, 0.68)');
            ctx.strokeStyle = g;
            ctx.lineWidth = 5.5;
            ctx.beginPath();
            ctx.moveTo(bx, by);
            ctx.lineTo(bx + dx, by + dy);
            ctx.stroke();

            // 折り目横のハイライトエッジ
            ctx.strokeStyle = 'rgba(192, 218, 155, 0.17)';
            ctx.lineWidth = 2.2;
            ctx.beginPath();
            ctx.moveTo(bx + 4, by + 3);
            ctx.lineTo(bx + dx + 4, by + dy + 3);
            ctx.stroke();
          }

          // ボタン周囲の放射しわ＋深い凹み陰影
          const pit = ctx.createRadialGradient(bx, by, 3, bx, by, cellW * 0.24);
          pit.addColorStop(0.0, 'rgba(14, 24, 9, 0.88)');
          pit.addColorStop(0.32, 'rgba(26, 42, 16, 0.58)');
          pit.addColorStop(0.65, 'rgba(42, 62, 26, 0.18)');
          pit.addColorStop(1.0, 'rgba(42, 62, 26, 0.0)');
          ctx.fillStyle = pit;
          ctx.beginPath();
          ctx.arc(bx, by, cellW * 0.24, 0, Math.PI * 2);
          ctx.fill();

          // 放射状小じわ8本
          for (let k = 0; k < 8; k++) {
            const ang = (k / 8) * Math.PI * 2 + 0.25;
            ctx.strokeStyle = k % 2 === 0 ? 'rgba(20, 32, 12, 0.34)' : 'rgba(195, 222, 160, 0.14)';
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.moveTo(bx + Math.cos(ang) * 7, by + Math.sin(ang) * 7);
            ctx.lineTo(bx + Math.cos(ang) * cellW * 0.18, by + Math.sin(ang) * cellH * 0.24);
            ctx.stroke();
          }

          // 布張りボタン粒
          const btnGrad = ctx.createRadialGradient(bx - 3, by - 3, 1, bx, by, 11);
          btnGrad.addColorStop(0.0, '#8ba86e');
          btnGrad.addColorStop(0.65, '#4b6336');
          btnGrad.addColorStop(1.0, '#223117');
          ctx.fillStyle = btnGrad;
          ctx.beginPath();
          ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // ベルベット織目ノイズ
      paintVelvetWeave(ctx, w, h, cols * 37 + rows, 0.9);

      // 外周エッジの暗み（木枠との馴染み）
      const edgeGrad = ctx.createRadialGradient(w * 0.5, h * 0.45, w * 0.26, w * 0.5, h * 0.5, w * 0.64);
      edgeGrad.addColorStop(0.0, 'rgba(0,0,0,0)');
      edgeGrad.addColorStop(0.75, 'rgba(24,36,16,0.14)');
      edgeGrad.addColorStop(1.0, 'rgba(18,28,12,0.42)');
      ctx.fillStyle = edgeGrad;
      ctx.fillRect(0, 0, w, h);
    },
    { width: 1024, height: 1024, name }
  );
}

/**
 * 無地ベルベット布テクスチャ（1024×1024）
 * ソファ背面（ボタン無し）・座面クッション・アーム・黄色系添えクッション用
 */
function createPlainVelvetTexture(
  H,
  {
    baseHex = '#6d8b54',
    highlightHex = '#88a66c',
    borderDarkHex = 'rgba(24, 36, 16, 0.36)',
    pipingHex = null,
    seed = 211,
    name = 'ws_plain_velvet_1024',
  } = {}
) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, highlightHex);
      grad.addColorStop(0.55, baseHex);
      grad.addColorStop(1.0, baseHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 中央ふくらみハイライト
      const center = ctx.createRadialGradient(w * 0.5, h * 0.44, w * 0.08, w * 0.5, h * 0.5, w * 0.62);
      center.addColorStop(0.0, 'rgba(255, 250, 226, 0.14)');
      center.addColorStop(0.65, 'rgba(0, 0, 0, 0.0)');
      center.addColorStop(1.0, borderDarkHex);
      ctx.fillStyle = center;
      ctx.fillRect(0, 0, w, h);

      paintVelvetWeave(ctx, w, h, seed, 1.0);

      // クッション縁のパイピング風暗帯・ステッチ線
      if (pipingHex) {
        ctx.strokeStyle = pipingHex;
        ctx.lineWidth = 18;
        ctx.strokeRect(24, 24, w - 48, h - 48);
        ctx.strokeStyle = 'rgba(255, 248, 218, 0.25)';
        ctx.lineWidth = 3;
        ctx.strokeRect(36, 36, w - 72, h - 72);
      }
    },
    { width: 1024, height: 1024, name }
  );
}

/**
 * アンティーク・ウォルナット木目テクスチャ（1024×1024）
 * mode: 'ovalTop'（楕円テーブル天板用・外周陰影あり） | 'frame'（木枠・脚用）
 */
function createWalnutWoodTexture(H, { mode = 'frame', name = 'ws_walnut_wood_1024' } = {}) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const rand = seededRandom(mode === 'ovalTop' ? 307 : 419);

      const base = ctx.createLinearGradient(0, 0, 0, h);
      if (mode === 'ovalTop') {
        base.addColorStop(0.0, '#6e4526');
        base.addColorStop(0.5, '#865632');
        base.addColorStop(1.0, '#623c20');
      } else {
        base.addColorStop(0.0, '#724728');
        base.addColorStop(0.5, '#5e381e');
        base.addColorStop(1.0, '#472a15');
      }
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);

      // 長軸方向（X方向）の豊かな木目ウェーブ
      const waveCount = mode === 'ovalTop' ? 96 : 64;
      for (let i = 0; i < waveCount; i++) {
        const y0 = (i / waveCount) * h;
        const amp = 4 + rand() * 14;
        const freq = 0.004 + rand() * 0.006;
        const phase = rand() * Math.PI * 2;
        const isDark = i % 3 !== 0;

        ctx.strokeStyle = isDark
          ? `rgba(42, 22, 9, ${0.14 + rand() * 0.22})`
          : `rgba(182, 126, 76, ${0.08 + rand() * 0.14})`;
        ctx.lineWidth = 2 + rand() * 6;
        ctx.beginPath();
        for (let x = 0; x <= w; x += 24) {
          const y = y0 + Math.sin(x * freq + phase) * amp + Math.sin(x * freq * 2.3 + i) * (amp * 0.25);
          if (x === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // 導管の繊細な横筋
      for (let i = 0; i < 1100; i++) {
        const px = rand() * w;
        const py = rand() * h;
        ctx.fillStyle = rand() > 0.3 ? 'rgba(34, 18, 7, 0.14)' : 'rgba(195, 142, 92, 0.08)';
        ctx.fillRect(px, py, 12 + rand() * 38, 1.2);
      }

      // 楕円天板は外周に上品な陰影と中央の柔らかい艶
      if (mode === 'ovalTop') {
        const sheen = ctx.createRadialGradient(w * 0.48, h * 0.44, w * 0.05, w * 0.5, h * 0.5, w * 0.54);
        sheen.addColorStop(0.0, 'rgba(235, 186, 132, 0.18)');
        sheen.addColorStop(0.55, 'rgba(0, 0, 0, 0.0)');
        sheen.addColorStop(0.84, 'rgba(36, 18, 8, 0.22)');
        sheen.addColorStop(1.0, 'rgba(22, 10, 4, 0.52)');
        ctx.fillStyle = sheen;
        ctx.fillRect(0, 0, w, h);
      }
    },
    {
      width: 1024,
      height: 1024,
      name,
      wrapS: mode === 'ovalTop' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
      wrapT: mode === 'ovalTop' ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping,
    }
  );
}

/**
 * 温かみのあるライトグレー〜グレージュ ライムストーン石材テクスチャ（1024×1024）
 */
function createLimestoneTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const rand = seededRandom(521);
      // 温かみのあるグレージュ〜トープ系ライムストーン（白い壁から上品に浮かび上がる明度）
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, '#afa595');
      grad.addColorStop(0.55, '#9b9181');
      grad.addColorStop(1.0, '#807668');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 石目ムラ（大理石・石灰岩風ソフト雲状）
      for (let i = 0; i < 280; i++) {
        const px = rand() * w;
        const py = rand() * h;
        const r = 24 + rand() * 88;
        const g = ctx.createRadialGradient(px, py, 2, px, py, r);
        const light = rand() > 0.48;
        g.addColorStop(0.0, light ? 'rgba(232, 224, 210, 0.14)' : 'rgba(92, 84, 72, 0.14)');
        g.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = g;
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }

      // 淡い石脈
      for (let i = 0; i < 18; i++) {
        let x = rand() * w;
        let y = rand() * h;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(72, 64, 54, 0.16)' : 'rgba(236, 230, 218, 0.18)';
        ctx.lineWidth = 1.5 + rand() * 2.5;
        ctx.beginPath();
        ctx.moveTo(x, y);
        for (let s = 0; s < 8; s++) {
          x += (rand() - 0.35) * 90;
          y += (rand() - 0.45) * 70;
          ctx.lineTo(x, y);
        }
        ctx.stroke();
      }

      // 微細鉱物斑点
      for (let i = 0; i < 2600; i++) {
        const px = rand() * w;
        const py = rand() * h;
        const sz = 1 + rand() * 2.6;
        ctx.fillStyle = rand() > 0.5 ? 'rgba(65, 58, 48, 0.14)' : 'rgba(240, 235, 224, 0.12)';
        ctx.fillRect(px, py, sz, sz);
      }

      // 下端の経年汚れグラデーション
      const dirt = ctx.createLinearGradient(0, h * 0.65, 0, h);
      dirt.addColorStop(0.0, 'rgba(54, 46, 38, 0.0)');
      dirt.addColorStop(1.0, 'rgba(50, 42, 34, 0.28)');
      ctx.fillStyle = dirt;
      ctx.fillRect(0, h * 0.65, w, h * 0.35);
    },
    {
      width: 1024,
      height: 1024,
      name: 'ws_limestone_1024',
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    }
  );
}

/**
 * 暖炉炉内の暗チャコール石積み／レンガ＋煤汚れテクスチャ（1024×1024）
 */
function createSootBrickTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const rand = seededRandom(613);
      ctx.fillStyle = '#1b1817';
      ctx.fillRect(0, 0, w, h);

      const rows = 14;
      const cols = 6;
      const rowH = h / rows;
      const colW = w / cols;

      for (let r = 0; r < rows; r++) {
        const offset = r % 2 === 0 ? 0 : colW * 0.5;
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset + 4;
          const y = r * rowH + 4;
          const tone = 42 + Math.floor(rand() * 24);
          ctx.fillStyle = `rgb(${tone + 4}, ${tone + 1}, ${tone - 1})`;
          ctx.fillRect(x, y, colW - 8, rowH - 8);

          // レンガ表面の微細ざらつき
          for (let k = 0; k < 22; k++) {
            ctx.fillStyle = rand() > 0.5 ? 'rgba(18,16,15,0.28)' : 'rgba(110,104,96,0.12)';
            ctx.fillRect(x + rand() * (colW - 10), y + rand() * (rowH - 10), 4 + rand() * 8, 3 + rand() * 5);
          }
        }
      }

      // 下・中央ほど煤けて暗いグラデーション
      const soot = ctx.createRadialGradient(w * 0.5, h * 0.72, w * 0.08, w * 0.5, h * 0.55, w * 0.75);
      soot.addColorStop(0.0, 'rgba(12, 10, 10, 0.74)');
      soot.addColorStop(0.55, 'rgba(20, 17, 16, 0.42)');
      soot.addColorStop(1.0, 'rgba(30, 26, 24, 0.18)');
      ctx.fillStyle = soot;
      ctx.fillRect(0, 0, w, h);
    },
    { width: 1024, height: 1024, name: 'ws_soot_brick_1024' }
  );
}

/**
 * 薪の樹皮テクスチャ（512×512）
 */
function createFirewoodBarkTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const rand = seededRandom(709);
      ctx.fillStyle = '#422b1c';
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 90; i++) {
        const y = (i / 90) * h;
        ctx.strokeStyle = i % 2 === 0 ? 'rgba(22, 12, 7, 0.58)' : 'rgba(104, 72, 46, 0.34)';
        ctx.lineWidth = 2 + rand() * 5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 28) {
          ctx.lineTo(x, y + (rand() - 0.5) * 9);
        }
        ctx.stroke();
      }
      // 焦げ・灰のニュアンス
      for (let i = 0; i < 40; i++) {
        const px = rand() * w;
        const py = rand() * h;
        ctx.fillStyle = rand() > 0.45 ? 'rgba(18, 14, 12, 0.25)' : 'rgba(148, 138, 126, 0.12)';
        ctx.beginPath();
        ctx.arc(px, py, 8 + rand() * 24, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { width: 512, height: 512, name: 'ws_firewood_bark_512' }
  );
}

/**
 * 割れた薪の切り口・割面テクスチャ（512×512）
 */
function createSplitWoodTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const rand = seededRandom(827);
      const grad = ctx.createLinearGradient(0, 0, w, 0);
      grad.addColorStop(0.0, '#a67b4f');
      grad.addColorStop(0.5, '#c89f70');
      grad.addColorStop(1.0, '#9a7046');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      for (let i = 0; i < 65; i++) {
        const y = (i / 65) * h;
        ctx.strokeStyle = i % 3 === 0 ? 'rgba(92, 58, 28, 0.28)' : 'rgba(235, 206, 166, 0.22)';
        ctx.lineWidth = 1.5 + rand() * 3.5;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.bezierCurveTo(w * 0.33, y + (rand() - 0.5) * 14, w * 0.66, y + (rand() - 0.5) * 14, w, y);
        ctx.stroke();
      }
      // 端部わずかな焦げ
      const char = ctx.createLinearGradient(0, 0, 0, h);
      char.addColorStop(0.0, 'rgba(32, 20, 12, 0.28)');
      char.addColorStop(0.22, 'rgba(0,0,0,0)');
      char.addColorStop(0.78, 'rgba(0,0,0,0)');
      char.addColorStop(1.0, 'rgba(32, 20, 12, 0.28)');
      ctx.fillStyle = char;
      ctx.fillRect(0, 0, w, h);
    },
    { width: 512, height: 512, name: 'ws_split_wood_512' }
  );
}

// =====================================================================
// 共通ジオメトリヘルパー
// =====================================================================

/**
 * 既存他家具（ConsoleTable / AntiqueChest）用の簡易猫脚 — 維持
 */
function buildSimpleCabrioleLeg(H, height, woodOpts, name = 'CabrioleLeg') {
  const pts = [
    [0.016, 0.0],
    [0.02, 0.03],
    [0.015, height * 0.35],
    [0.028, height * 0.72],
    [0.036, height],
  ];
  return H.lathe({
    name,
    points: pts,
    segments: 12,
    anchor: 'bottom',
    ...woodOpts,
    blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 0 },
  });
}

/**
 * `ExtrudeGeometry` の前面/背面UVを BBox 基準 [0,1]×[0,1] に正規化し、
 * 必要に応じて前面(+Z)を滑らかに膨らませる（タフティング背もたれ等に使用）
 */
function normalizeShapeMeshUV(mesh, camberZ = 0) {
  const geo = mesh.geometry;
  geo.computeBoundingBox();
  const box = geo.boundingBox;
  const sizeX = Math.max(1e-5, box.max.x - box.min.x);
  const sizeY = Math.max(1e-5, box.max.y - box.min.y);
  const midZ = (box.min.z + box.max.z) * 0.5;
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const u = (x - box.min.x) / sizeX;
    const v = (y - box.min.y) / sizeY;
    if (uv) {
      uv.setXY(i, u, v);
    }
    if (camberZ !== 0 && z > midZ) {
      const archFactor = Math.sin(Math.min(1, Math.max(0, u)) * Math.PI);
      const vertFactor = Math.sin(Math.min(1, Math.max(0, v)) * Math.PI);
      pos.setZ(i, z + camberZ * (0.35 + 0.65 * archFactor) * vertFactor);
    }
  }
  if (uv) uv.needsUpdate = true;
  if (camberZ !== 0) {
    pos.needsUpdate = true;
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
}

/**
 * ソファ用・波型アーチ背もたれの高さプロファイル関数（xNorm ∈ [-1, 1] → 高さ Y）
 */
function sofaBackCrestY(xNorm, shoulderY, midDipY, peakY) {
  const a = Math.abs(xNorm);
  if (a < 0.22) {
    const t = a / 0.22;
    return THREE.MathUtils.lerp(peakY, midDipY + (peakY - midDipY) * 0.25, t * t);
  }
  if (a < 0.58) {
    const t = (a - 0.22) / 0.36;
    const wave = Math.sin(t * Math.PI) * 0.035;
    return THREE.MathUtils.lerp(midDipY + (peakY - midDipY) * 0.25, shoulderY, t) + wave;
  }
  const t = (a - 0.58) / 0.42;
  return shoulderY - Math.pow(t, 1.8) * (shoulderY - midDipY * 0.78);
}

/**
 * H.orientedTube で作る S字カブリオール脚（法線安定・負スケール非使用）
 */
function buildSculptedCabrioleLeg(H, { points, radii, matOpts, name, segments = 22, radialSegments = 14 }) {
  return H.orientedTube({
    name,
    points,
    segments,
    radialSegments,
    radiiX: radii,
    radiiY: radii,
    upFn: (_v, _c, t) => {
      // 垂直に近い脚に対して常に安定した前方基準ベクトルを与える
      return Math.abs(t.z) < 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0);
    },
    capStart: true,
    capEnd: true,
    anchor: 'raw',
    ...matOpts,
    blender: {
      style: 'pbr',
      category: 'organic',
      material: matOpts.map ? 'custom' : 'wood',
      subdiv: 1,
      outlineWidth: 0.002,
    },
  });
}

// =====================================================================
// ペルシャ絨毯ラグ（既存維持）
// =====================================================================
export function buildPersianRug(H, size = [4.3, 0.006, 3.3]) {
  const tex = createPersianRugTexture(H);
  return H.box({
    name: 'rug_main',
    width: size[0],
    height: Math.min(size[1], 0.008),
    depth: size[2],
    position: [0, 0, 0],
    map: tex,
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    spatial: { allowOverlap: true },
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.001 },
  });
}

// =====================================================================
// 1 & 2. ロココ調 3人掛け / 2人掛けソファ（全面構造リビルド）
// =====================================================================
function buildRococoSofa(H, { width, height, depth, seatCount, tuftCols, name }) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const halfW = width * 0.5;
  const halfD = depth * 0.5;

  // テクスチャ（すべて 1024×1024・blender.material = 'custom'）
  const tuftedTex = createTuftedVelvetTexture(H, {
    cols: tuftCols,
    rows: 2,
    name: `${name}_tufted_tex`,
  });
  // 無地ベルベットに縦スジが出ないよう createPlainVelvetTexture の strength を制御
  const plainGreenTex = createPlainVelvetTexture(H, {
    baseHex: '#6c8a53',
    highlightHex: '#84a269',
    borderDarkHex: 'rgba(26, 38, 18, 0.34)',
    seed: seatCount === 3 ? 211 : 223,
    name: `${name}_plain_green_tex`,
  });
  const seatTex = createPlainVelvetTexture(H, {
    baseHex: '#739158',
    highlightHex: '#8fae72',
    borderDarkHex: 'rgba(24, 38, 16, 0.42)',
    pipingHex: 'rgba(42, 60, 26, 0.65)',
    seed: seatCount === 3 ? 251 : 263,
    name: `${name}_seat_tex`,
  });
  const pillowTex = createPlainVelvetTexture(H, {
    baseHex: '#e2c982',
    highlightHex: '#f1dd9e',
    borderDarkHex: 'rgba(130, 98, 42, 0.38)',
    pipingHex: 'rgba(154, 118, 52, 0.55)',
    seed: seatCount === 3 ? 277 : 283,
    name: `${name}_pillow_tex`,
  });
  const walnutTex = createWalnutWoodTexture(H, { mode: 'frame', name: `${name}_walnut_tex` });

  const woodOpts = { map: walnutTex, color: 0xffffff, roughness: 0.4, metalness: 0.06 };
  const velvetOpts = { map: plainGreenTex, color: 0xffffff, roughness: 0.88, metalness: 0.02 };
  const seatOpts = { map: seatTex, color: 0xffffff, roughness: 0.86, metalness: 0.02 };
  const tuftedOpts = { map: tuftedTex, color: 0xffffff, roughness: 0.85, metalness: 0.02 };
  const pillowOpts = { map: pillowTex, color: 0xffffff, roughness: 0.84, metalness: 0.01 };
  const carvingGoldWood = { color: 0x7b5230, roughness: 0.36, metalness: 0.1 };

  const legTopY = 0.21;
  const deckBottomY = 0.19;
  const deckTopY = 0.25;
  const seatTopY = 0.435;
  const armOuterX = halfW - 0.11;
  const seatTotalW = width - 0.36;

  // --- A. 4本の短いS字猫脚（+X側を作成し H.mirrorX で -X側を複製） ---
  const frontLegL = buildSculptedCabrioleLeg(H, {
    name: `${name}_FrontLeg_L`,
    points: [
      [halfW - 0.15, 0.0, halfD - 0.09],
      [halfW - 0.16, 0.045, halfD - 0.11],
      [halfW - 0.145, 0.115, halfD - 0.085],
      [halfW - 0.11, 0.175, halfD - 0.045],
      [halfW - 0.115, legTopY + 0.045, halfD - 0.065],
    ],
    radii: [0.024, 0.019, 0.022, 0.036, 0.034],
    matOpts: woodOpts,
  });
  const backLegL = buildSculptedCabrioleLeg(H, {
    name: `${name}_BackLeg_L`,
    points: [
      [halfW - 0.17, 0.0, -halfD + 0.05],
      [halfW - 0.165, 0.05, -halfD + 0.07],
      [halfW - 0.15, 0.125, -halfD + 0.09],
      [halfW - 0.125, legTopY + 0.04, -halfD + 0.08],
    ],
    radii: [0.022, 0.018, 0.023, 0.032],
    matOpts: woodOpts,
  });
  // 足先の丸み（スクロール足先）
  const frontFootL = H.sphere({
    name: `${name}_FrontFoot_L`,
    radius: 0.026,
    scale: [1.0, 0.72, 1.15],
    position: [halfW - 0.15, 0.0, halfD - 0.088],
    ...woodOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1 },
  });
  const backFootL = H.sphere({
    name: `${name}_BackFoot_L`,
    radius: 0.024,
    scale: [1.0, 0.72, 1.1],
    position: [halfW - 0.17, 0.0, -halfD + 0.05],
    ...woodOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1 },
  });

  const legGroupL = H.group(`${name}_Legs_L`, { spatial: { ignoreInternalOverlap: true } });
  legGroupL.add(frontLegL, backLegL, frontFootL, backFootL);
  g.add(legGroupL);
  g.add(H.mirrorX(legGroupL, { replaceFrom: '_L', replaceTo: '_R' }));

  // --- B. 座面下の暗めデッキ＋波型（スカラップ）木製幕板 ---
  g.add(
    H.roundedBox({
      name: `${name}_SeatDeck`,
      width: width - 0.24,
      height: deckTopY - deckBottomY,
      depth: depth - 0.16,
      radius: 0.015,
      segments: 2,
      position: [0, deckBottomY, -0.02],
      color: 0x3b4e2b,
      roughness: 0.9,
      blender: { style: 'pbr', category: 'raw', material: 'fabric' },
    })
  );

  // 波型前面幕板（スカラップ下辺＋中央垂れ飾り）
  const apronW = halfW - 0.11;
  const frontApronShape = new THREE.Shape();
  frontApronShape.moveTo(-apronW, deckTopY + 0.015);
  frontApronShape.lineTo(apronW, deckTopY + 0.015);
  frontApronShape.lineTo(apronW, 0.18);
  frontApronShape.quadraticCurveTo(apronW * 0.74, 0.155, apronW * 0.45, 0.19);
  frontApronShape.quadraticCurveTo(apronW * 0.18, 0.2, 0.1, 0.155);
  frontApronShape.quadraticCurveTo(0, 0.135, -0.1, 0.155);
  frontApronShape.quadraticCurveTo(-apronW * 0.18, 0.2, -apronW * 0.45, 0.19);
  frontApronShape.quadraticCurveTo(-apronW * 0.74, 0.155, -apronW, 0.18);
  frontApronShape.closePath();

  const frontApron = H.extrude({
    name: `${name}_FrontApron`,
    shape: frontApronShape,
    depth: 0.048,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    anchor: 'raw',
    position: [0, 0, halfD - 0.078],
    ...woodOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  normalizeShapeMeshUV(frontApron);
  g.add(frontApron);

  // 前面幕板中央の彫刻シェル垂れ飾り
  g.add(
    H.sphere({
      name: `${name}_ApronCarvingCenter`,
      radius: 0.042,
      scale: [2.1, 0.9, 0.45],
      position: [0, 0.15, halfD - 0.052],
      ...carvingGoldWood,
      blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
    })
  );

  // 背面幕板（-Z）
  g.add(
    H.box({
      name: `${name}_RearApron`,
      width: width - 0.24,
      height: 0.075,
      depth: 0.045,
      position: [0, 0.18, -halfD + 0.085],
      ...woodOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );

  // 側面波型幕板（+X → mirrorX）
  const sideApronShape = new THREE.Shape();
  const sBack = -halfD + 0.08;
  const sFront = halfD - 0.08;
  sideApronShape.moveTo(sBack, deckTopY + 0.015);
  sideApronShape.lineTo(sFront, deckTopY + 0.015);
  sideApronShape.lineTo(sFront, 0.185);
  sideApronShape.quadraticCurveTo(0, 0.155, sBack, 0.185);
  sideApronShape.closePath();

  const sideApronL = H.extrude({
    name: `${name}_SideApron_L`,
    shape: sideApronShape,
    depth: 0.044,
    bevelSize: 0.005,
    bevelThickness: 0.005,
    anchor: 'center',
    rotation: [0, Math.PI * 0.5, 0],
    position: [halfW - 0.135, 0.215, 0],
    ...woodOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  normalizeShapeMeshUV(sideApronL);
  g.add(sideApronL);
  g.add(H.mirrorX(sideApronL, { replaceFrom: '_L', replaceTo: '_R' }));

  // --- C. 独立座面クッション（3枚 or 2枚、明確な溝＋パイピング縁） ---
  const gap = 0.024;
  const slotW = seatTotalW / seatCount;
  const cushionW = slotW - gap;
  const cushionD = depth - 0.26;
  const cushionH = seatTopY - (deckTopY - 0.005);

  for (let i = 0; i < seatCount; i++) {
    const cx = -seatTotalW * 0.5 + (i + 0.5) * slotW;
    const cMesh = H.roundedBox({
      name: `${name}_SeatCushion_${i}`,
      width: cushionW,
      height: cushionH,
      depth: cushionD,
      radius: 0.052,
      segments: 4,
      position: [cx, deckTopY - 0.005, 0.06],
      ...seatOpts,
      blender: { style: 'pbr', category: 'raw', material: 'custom' },
    });
    g.add(cMesh);

    // 座面前面上縁のパイピング陰影ライン
    const piping = H.orientedTube({
      name: `${name}_SeatPiping_${i}`,
      points: [
        [cx - cushionW * 0.44, seatTopY - 0.012, 0.06 + cushionD * 0.5 - 0.012],
        [cx, seatTopY - 0.008, 0.06 + cushionD * 0.5 - 0.004],
        [cx + cushionW * 0.44, seatTopY - 0.012, 0.06 + cushionD * 0.5 - 0.012],
      ],
      segments: 10,
      radialSegments: 6,
      radii: [0.007, 0.008, 0.007],
      color: 0x526e3c,
      roughness: 0.88,
      blender: { style: 'pbr', category: 'organic', material: 'fabric', subdiv: 0 },
    });
    g.add(piping);
  }

  // --- D. 背もたれ（前面タフティング・背面無地グリーン＋ウォルナット木枠） ---
  const backInnerHalfW = halfW - 0.14;
  const backBottomY = 0.34;
  const shoulderY = height - 0.18;
  const midDipY = height - 0.15;
  const peakY = height - 0.06;
  const backZ = -halfD + 0.145;

  const makeBackArchShape = (hw, bY, sY, mY, pY, margin = 0) => {
    const sh = new THREE.Shape();
    const samples = 24;
    sh.moveTo(-hw + margin, bY + margin * 0.5);
    sh.lineTo(hw - margin, bY + margin * 0.5);
    for (let i = samples; i >= 0; i--) {
      const t = i / samples; // 1 -> 0
      const xn = t * 2 - 1; // +1 -> -1
      const x = xn * (hw - margin);
      const y = sofaBackCrestY(xn, sY - margin, mY - margin, pY - margin);
      sh.lineTo(x, y);
    }
    sh.closePath();
    return sh;
  };

  // 背面パネル（-Z）と幕板の間を完全に塞ぐ下段パネル（隙間・穴を解消）
  g.add(
    H.box({
      name: `${name}_RearLowerFill`,
      width: width - 0.24,
      height: 0.2,
      depth: 0.052,
      position: [0, 0.2, backZ - 0.072],
      ...velvetOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );

  // D1. 背面(-Z)の無地セージグリーン張りパネル（farside.jpg 準拠・ボタン無し）
  const rearPlainShape = makeBackArchShape(backInnerHalfW - 0.01, backBottomY - 0.06, shoulderY, midDipY, peakY, 0.015);
  const rearPlain = H.extrude({
    name: `${name}_BackPlainRear`,
    shape: rearPlainShape,
    depth: 0.058,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    anchor: 'raw',
    position: [0, 0, backZ - 0.07],
    ...velvetOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  normalizeShapeMeshUV(rearPlain, 0);
  g.add(rearPlain);

  // D2. 背もたれ前面(+Z)のダイヤモンド・タフティング張り地（膨らみキャンバー付）
  const frontTuftShape = makeBackArchShape(backInnerHalfW - 0.015, backBottomY + 0.02, shoulderY, midDipY, peakY, 0.022);
  const frontTuft = H.extrude({
    name: `${name}_BackTuftedFront`,
    shape: frontTuftShape,
    depth: 0.095,
    bevelSize: 0.022,
    bevelThickness: 0.022,
    anchor: 'raw',
    position: [0, 0, backZ - 0.005],
    ...tuftedOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
  });
  normalizeShapeMeshUV(frontTuft, 0.036);
  g.add(frontTuft);

  // D3. 前面タフト格子点に布張りボタン粒を実ジオメトリ配置（Toon/PBR双方で立体陰影を強調）
  const btnMatOpts = { color: 0x455c32, roughness: 0.85, metalness: 0.02 };
  const padMinY = backBottomY + 0.08;
  const padMaxY = peakY - 0.14;
  const btnCols = tuftCols - 1;
  for (let r = 0; r < 2; r++) {
    const v = 0.28 + r * 0.34;
    const by = THREE.MathUtils.lerp(padMinY, padMaxY, v);
    const count = r === 0 ? btnCols : btnCols - 1;
    for (let c = 0; c < count; c++) {
      const u = (c + 0.5 + (r === 1 ? 0.5 : 0)) / (btnCols + 0.2);
      const bx = (u - 0.5) * (backInnerHalfW * 1.8);
      if (Math.abs(bx) > backInnerHalfW - 0.12) continue;
      const archLimit = sofaBackCrestY(bx / backInnerHalfW, shoulderY, midDipY, peakY) - 0.11;
      if (by > archLimit) continue;
      const archF = Math.sin(u * Math.PI);
      const vertF = Math.sin(v * Math.PI);
      const bz = backZ + 0.056 + 0.036 * (0.35 + 0.65 * archF) * vertF;
      g.add(
        H.sphere({
          name: `${name}_TuftBtn_${r}_${c}`,
          radius: 0.011,
          scale: [1.0, 1.0, 0.55],
          position: [bx, by - 0.008, bz],
          ...btnMatOpts,
          blender: { style: 'pbr', category: 'organic', material: 'fabric', subdiv: 0 },
        })
      );
    }
  }

  // D4. 背面（-Z）＆外周を額縁状に囲むウォルナット木枠クレストレイル（+X → mirrorX）
  const crestPtsL = [];
  const crestSteps = 12;
  for (let i = 0; i <= crestSteps; i++) {
    const t = i / crestSteps; // 0 = 中央, 1 = 外端
    const x = t * (backInnerHalfW + 0.025);
    const y = sofaBackCrestY(t, shoulderY + 0.005, midDipY + 0.005, peakY + 0.012);
    crestPtsL.push([x, y, backZ - 0.035]);
  }
  // 肩から背面下端・後脚上端へ下りるサイドフレーム
  crestPtsL.push([backInnerHalfW + 0.035, shoulderY - 0.12, backZ - 0.045]);
  crestPtsL.push([halfW - 0.12, 0.44, -halfD + 0.095]);
  crestPtsL.push([halfW - 0.125, legTopY + 0.02, -halfD + 0.085]);

  const crestRailL = H.orientedTube({
    name: `${name}_CrestRail_L`,
    points: crestPtsL,
    segments: 28,
    radialSegments: 10,
    radiiX: [0.038, 0.032, 0.03, 0.028, 0.03, 0.032],
    radiiY: [0.044, 0.038, 0.036, 0.034, 0.036, 0.038],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...woodOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.002 },
  });
  g.add(crestRailL);
  g.add(H.mirrorX(crestRailL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 背面木枠の左右外側縁を締める下辺トリム（背面 -Z を茶枠で明確に囲む）
  g.add(
    H.box({
      name: `${name}_RearLowerWoodTrim`,
      width: width - 0.24,
      height: 0.055,
      depth: 0.048,
      position: [0, backBottomY - 0.06, backZ - 0.082],
      ...woodOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );

  // D5. クレスト頂点中央の彫刻ホタテ貝殻（ファンシェル）＆左右葉レリーフ
  const crestCarving = H.group(`${name}_CrestCarving`, { spatial: { ignoreInternalOverlap: true } });
  const shellFanShape = new THREE.Shape();
  shellFanShape.moveTo(-0.078, -0.012);
  shellFanShape.quadraticCurveTo(-0.095, 0.048, -0.052, 0.072);
  shellFanShape.quadraticCurveTo(0, 0.096, 0.052, 0.072);
  shellFanShape.quadraticCurveTo(0.095, 0.048, 0.078, -0.012);
  shellFanShape.quadraticCurveTo(0, -0.028, -0.078, -0.012);
  shellFanShape.closePath();

  const shellBase = H.extrude({
    name: `${name}_CrestShellBase`,
    shape: shellFanShape,
    depth: 0.036,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    anchor: 'raw',
    position: [0, peakY - 0.02, backZ - 0.042],
    ...woodOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  normalizeShapeMeshUV(shellBase);
  crestCarving.add(shellBase);

  // 放射状貝殻リブ（中央＋左右2対）
  for (let i = -2; i <= 2; i++) {
    const ang = i * 0.28;
    const ribLen = 0.068 - Math.abs(i) * 0.006;
    crestCarving.add(
      H.orientedTube({
        name: `${name}_CrestRib_${i + 2}`,
        points: [
          [Math.sin(ang) * 0.01, peakY - 0.012, backZ - 0.018],
          [Math.sin(ang) * ribLen * 0.6, peakY + Math.cos(ang) * ribLen * 0.52, backZ - 0.008],
          [Math.sin(ang) * ribLen, peakY + Math.cos(ang) * ribLen * 0.88 - 0.008, backZ - 0.014],
        ],
        segments: 6,
        radialSegments: 6,
        radii: [0.007, 0.011, 0.008],
        upFn: () => new THREE.Vector3(0, 0, 1),
        ...carvingGoldWood,
        blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 0 },
      })
    );
  }
  const scrollL = H.orientedTube({
    name: `${name}_CrestScroll_L`,
    points: [
      [0.065, peakY + 0.018, backZ - 0.018],
      [0.14, peakY + 0.006, backZ - 0.016],
      [0.21, peakY - 0.036, backZ - 0.024],
      [0.28, peakY - 0.056, backZ - 0.03],
    ],
    segments: 10,
    radialSegments: 7,
    radii: [0.022, 0.018, 0.014, 0.009],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...carvingGoldWood,
    blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
  });
  crestCarving.add(scrollL);
  crestCarving.add(H.mirrorX(scrollL, { replaceFrom: '_L', replaceTo: '_R' }));
  g.add(crestCarving);

  // --- E. ロールアーム（外へ軽く巻き出す張り地）＆S字木製アームフェイシング ---
  const armGroupL = H.group(`${name}_Arm_L`, { spatial: { ignoreInternalOverlap: true } });

  // アーム本体側壁（少し外へふっくら膨らむ）
  armGroupL.add(
    H.roundedBox({
      name: `${name}_ArmPanel_L`,
      width: 0.16,
      height: 0.31,
      depth: depth - 0.18,
      radius: 0.045,
      segments: 3,
      position: [armOuterX - 0.03, deckTopY - 0.01, -0.02],
      ...velvetOpts,
      blender: { style: 'pbr', category: 'raw', material: 'custom' },
    })
  );

  // 外側へ巻くロールアーム上部（前後端を丸く閉じて段差を解消）
  const armRollLen = depth - 0.16;
  armGroupL.add(
    H.loft({
      name: `${name}_ArmRoll_L`,
      sections: [
        { y: 0.0, rx: 0.068, rz: 0.064, offsetX: 0.004 },
        { y: 0.035, rx: 0.098, rz: 0.092, offsetX: 0.008 },
        { y: armRollLen * 0.35, rx: 0.106, rz: 0.098, offsetX: 0.012 },
        { y: armRollLen * 0.72, rx: 0.11, rz: 0.1, offsetX: 0.016 },
        { y: armRollLen - 0.035, rx: 0.098, rz: 0.09, offsetX: 0.018 },
        { y: armRollLen, rx: 0.065, rz: 0.06, offsetX: 0.016 },
      ],
      radialSegments: 22,
      verticalSubdivs: 2,
      capBottom: true,
      capTop: true,
      anchor: 'center',
      rotation: [Math.PI * 0.5, 0, 0],
      position: [armOuterX + 0.006, 0.555, -0.015],
      ...velvetOpts,
      blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.002 },
    })
  );
  // ロールアーム下側とアームパネルの継ぎ目を滑らかに包むクッション遷移帯
  armGroupL.add(
    H.roundedBox({
      name: `${name}_ArmSideBolster_L`,
      width: 0.185,
      height: 0.18,
      depth: depth - 0.2,
      radius: 0.055,
      segments: 3,
      position: [armOuterX - 0.018, 0.39, -0.015],
      ...velvetOpts,
      blender: { style: 'pbr', category: 'raw', material: 'custom' },
    })
  );

  // 肘掛け正面を包んで前脚膝へ繋がるS字ウォルナット製アームフェイシング
  armGroupL.add(
    H.orientedTube({
      name: `${name}_ArmWoodFacing_L`,
      points: [
        [halfW - 0.112, legTopY + 0.02, halfD - 0.06],
        [halfW - 0.098, 0.34, halfD - 0.075],
        [halfW - 0.092, 0.46, halfD - 0.065],
        [armOuterX + 0.04, 0.57, halfD - 0.052],
        [armOuterX + 0.01, 0.615, halfD - 0.06],
      ],
      segments: 16,
      radialSegments: 8,
      radiiX: [0.032, 0.028, 0.024, 0.028, 0.024],
      radiiY: [0.028, 0.026, 0.024, 0.024, 0.022],
      upFn: () => new THREE.Vector3(0, 0, 1),
      ...woodOpts,
      blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.002 },
    })
  );
  // 肘掛け前面の小さな渦巻き飾り
  armGroupL.add(
    H.sphere({
      name: `${name}_ArmScroll_L`,
      radius: 0.032,
      scale: [1.0, 1.0, 0.58],
      position: [armOuterX + 0.02, 0.575, halfD - 0.044],
      ...carvingGoldWood,
      blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
    })
  );

  g.add(armGroupL);
  g.add(H.mirrorX(armGroupL, { replaceFrom: '_L', replaceTo: '_R' }));

  // --- F. 黄色系添えクッション2個（角のある柔らかい薄型正方形クッション、+X → mirrorX） ---
  const pillowShape = new THREE.Shape();
  const ps = 0.165;
  const pc = 0.032;
  pillowShape.moveTo(-ps + pc, -ps);
  pillowShape.lineTo(ps - pc, -ps);
  pillowShape.quadraticCurveTo(ps, -ps, ps, -ps + pc);
  pillowShape.lineTo(ps, ps - pc);
  pillowShape.quadraticCurveTo(ps, ps, ps - pc, ps);
  pillowShape.lineTo(-ps + pc, ps);
  pillowShape.quadraticCurveTo(-ps, ps, -ps, ps - pc);
  pillowShape.lineTo(-ps, -ps + pc);
  pillowShape.quadraticCurveTo(-ps, -ps, -ps + pc, -ps);
  pillowShape.closePath();

  const pillowMeshL = H.extrude({
    name: `${name}_ThrowPillow_L`,
    shape: pillowShape,
    depth: 0.038,
    bevelSize: 0.018,
    bevelThickness: 0.022,
    anchor: 'center',
    rotation: [-0.26, -0.44, 0.14],
    position: [halfW - 0.42, seatTopY + 0.14, -halfD + 0.34],
    ...pillowOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.004 },
  });
  normalizeShapeMeshUV(pillowMeshL, 0.024);
  g.add(pillowMeshL);
  g.add(H.mirrorX(pillowMeshL, { replaceFrom: '_L', replaceTo: '_R' }));

  H.groundTo(g, 0);
  return g;
}

export function buildSofa3Seater(H) {
  return buildRococoSofa(H, {
    width: 2.24,
    height: 0.98,
    depth: 0.9,
    seatCount: 3,
    tuftCols: 9,
    name: 'Sofa3Seater',
  });
}

export function buildSofa2Seater(H) {
  return buildRococoSofa(H, {
    width: 1.62,
    height: 0.96,
    depth: 0.88,
    seatCount: 2,
    tuftCols: 6,
    name: 'Sofa2Seater',
  });
}

// =====================================================================
// 3. 楕円ローテーブル（1.60 × 0.50 × 0.96, topSurface maxY = 0.500m）
// =====================================================================
export function buildCoffeeTable(H) {
  const g = H.group('CoffeeTable');
  g.userData.spatial = { ignoreInternalOverlap: true };

  const rx = 0.8;
  const rz = 0.48;
  const topTex = createWalnutWoodTexture(H, { mode: 'ovalTop', name: 'ws_coffee_top_1024' });
  const frameTex = createWalnutWoodTexture(H, { mode: 'frame', name: 'ws_coffee_frame_1024' });

  const topOpts = { map: topTex, color: 0xffffff, roughness: 0.32, metalness: 0.08 };
  const frameOpts = { map: frameTex, color: 0xffffff, roughness: 0.38, metalness: 0.07 };
  const carvingOpts = { color: 0x7b512e, roughness: 0.36, metalness: 0.09 };

  // --- A. 多段モールディング縁を持つ立体楕円天板（H.loft） ---
  const rimBody = H.loft({
    name: 'CoffeeTable_TopRim',
    sections: [
      { y: 0.436, rx: rx - 0.056, rz: rz - 0.044 },
      { y: 0.448, rx: rx - 0.036, rz: rz - 0.028 },
      { y: 0.458, rx: rx - 0.042, rz: rz - 0.032 }, // 一段くびれ
      { y: 0.474, rx: rx, rz: rz },                 // ブルノーズ最大張り出し
      { y: 0.488, rx: rx - 0.006, rz: rz - 0.005 },
      { y: 0.498, rx: rx - 0.022, rz: rz - 0.018 }, // 肩面取り
      { y: 0.499, rx: rx - 0.04, rz: rz - 0.03 },
    ],
    radialSegments: 52,
    verticalSubdivs: 1,
    smooth: false,
    capBottom: true,
    capTop: true,
    anchor: 'raw',
    ...frameOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.002 },
  });
  g.add(rimBody);

  // 長軸方向へ木目が綺麗に流れる平面UV付き楕円天面（厳密 maxY = 0.500m）
  const topCapGeo = new THREE.CylinderGeometry(1, 1, 0.006, 56, 1, false);
  topCapGeo.scale(rx - 0.016, 1, rz - 0.012);
  // 上面 UV を X/Z 平面投影へ再設定
  const posAttr = topCapGeo.attributes.position;
  const uvAttr = topCapGeo.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const pz = posAttr.getZ(i);
    uvAttr.setXY(i, px / (rx * 2) + 0.5, pz / (rz * 2) + 0.5);
  }
  uvAttr.needsUpdate = true;
  topCapGeo.computeVertexNormals();
  const topSurface = new THREE.Mesh(
    topCapGeo,
    new THREE.MeshStandardMaterial({
      map: topTex,
      color: 0xffffff,
      roughness: 0.3,
      metalness: 0.08,
    })
  );
  topSurface.name = 'CoffeeTable_Top';
  topSurface.position.set(0, 0.497, 0); // 0.494〜0.500
  topSurface.castShadow = true;
  topSurface.receiveShadow = true;
  topSurface.userData.blender = {
    style: 'pbr',
    category: 'hard_surface',
    material: 'custom',
    bevelWidth: 0.001,
    subdiv: 0,
    outlineWidth: 0.002,
  };
  g.add(topSurface);

  // --- B. 曲線エプロン（幕板）＆下部ビードモールディング＆中央垂れ飾り ---
  const apron = H.loft({
    name: 'CoffeeTable_Apron',
    sections: [
      { y: 0.366, rx: rx - 0.115, rz: rz - 0.095 },
      { y: 0.378, rx: rx - 0.092, rz: rz - 0.075 },
      { y: 0.405, rx: rx - 0.098, rz: rz - 0.08 },
      { y: 0.442, rx: rx - 0.092, rz: rz - 0.074 },
    ],
    radialSegments: 48,
    verticalSubdivs: 1,
    smooth: false,
    capBottom: true,
    capTop: true,
    anchor: 'raw',
    ...frameOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.002 },
  });
  g.add(apron);

  // 前後中央のシェル垂れ飾り（+Z 側と rotation.y = PI で -Z 側）
  const dropFront = H.group('CoffeeTable_CenterCarving_F', { spatial: { ignoreInternalOverlap: true } });
  dropFront.add(
    H.sphere({
      name: 'CoffeeTable_CarvingShell_F',
      radius: 0.052,
      scale: [2.4, 0.9, 0.42],
      position: [0, 0.362, rz - 0.086],
      ...carvingOpts,
      blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
    })
  );
  const scrollL = H.orientedTube({
    name: 'CoffeeTable_ApronScroll_L',
    points: [
      [0.05, 0.37, rz - 0.082],
      [0.14, 0.374, rz - 0.088],
      [0.24, 0.388, rz - 0.1],
    ],
    segments: 8,
    radialSegments: 6,
    radii: [0.018, 0.015, 0.011],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...carvingOpts,
    blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
  });
  dropFront.add(scrollL);
  dropFront.add(H.mirrorX(scrollL, { replaceFrom: '_L', replaceTo: '_R' }));
  g.add(dropFront);

  const dropBack = dropFront.clone(true);
  dropBack.name = 'CoffeeTable_CenterCarving_B';
  dropBack.rotation.y = Math.PI;
  g.add(dropBack);

  // --- C. 細長いS字猫脚 4本（+X/+Z と +X/-Z を明示生成 → H.mirrorX で -X 側複製、負スケール禁止） ---
  const frontLegL = buildSculptedCabrioleLeg(H, {
    name: 'CoffeeTable_FrontLeg_L',
    points: [
      [0.54, 0.0, 0.28],
      [0.53, 0.055, 0.265],
      [0.505, 0.16, 0.26],
      [0.545, 0.275, 0.305],
      [0.565, 0.355, 0.315],
      [0.515, 0.425, 0.285],
    ],
    radii: [0.021, 0.016, 0.017, 0.029, 0.036, 0.033],
    matOpts: frameOpts,
    segments: 26,
    radialSegments: 14,
  });
  const frontFootL = H.sphere({
    name: 'CoffeeTable_FrontFoot_L',
    radius: 0.023,
    scale: [1.0, 0.65, 1.18],
    position: [0.54, 0.0, 0.282],
    ...frameOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1 },
  });
  // 膝上部のアカンサス彫刻アクセント（item_coffee_table.jpg 準拠）
  const frontKneeCarvingL = H.sphere({
    name: 'CoffeeTable_FrontKneeCarving_L',
    radius: 0.022,
    scale: [1.05, 2.0, 0.72],
    rotation: [0.22, 0.52, 0],
    position: [0.574, 0.34, 0.312],
    ...carvingOpts,
    blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
  });

  const backLegL = buildSculptedCabrioleLeg(H, {
    name: 'CoffeeTable_BackLeg_L',
    points: [
      [0.54, 0.0, -0.28],
      [0.53, 0.055, -0.265],
      [0.505, 0.16, -0.26],
      [0.545, 0.275, -0.305],
      [0.565, 0.355, -0.315],
      [0.515, 0.425, -0.285],
    ],
    radii: [0.021, 0.016, 0.017, 0.029, 0.036, 0.033],
    matOpts: frameOpts,
    segments: 26,
    radialSegments: 14,
  });
  const backFootL = H.sphere({
    name: 'CoffeeTable_BackFoot_L',
    radius: 0.023,
    scale: [1.0, 0.65, 1.18],
    position: [0.54, 0.0, -0.282],
    ...frameOpts,
    blender: { style: 'pbr', category: 'organic', material: 'custom', subdiv: 1 },
  });
  const backKneeCarvingL = H.sphere({
    name: 'CoffeeTable_BackKneeCarving_L',
    radius: 0.022,
    scale: [1.05, 2.0, 0.72],
    rotation: [-0.22, -0.52, 0],
    position: [0.574, 0.34, -0.312],
    ...carvingOpts,
    blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
  });

  const legsL = H.group('CoffeeTable_Legs_L', { spatial: { ignoreInternalOverlap: true } });
  legsL.add(frontLegL, frontFootL, frontKneeCarvingL, backLegL, backFootL, backKneeCarvingL);
  g.add(legsL);
  g.add(H.mirrorX(legsL, { replaceFrom: '_L', replaceTo: '_R' }));

  H.groundTo(g, 0);
  return { group: g, topSurface };
}

// =====================================================================
// 4. マントルピース・暖炉（1.56 × 1.28 × 0.52, topSurface maxY = 1.280m）
//    ※炎・発光エフェクトは lighting_decor.js の担当のため含めない
// =====================================================================
export function buildFireplace(H, _opts = {}) {
  const g = H.group('Fireplace');
  g.userData.spatial = { ignoreInternalOverlap: true };

  const stoneTex = createLimestoneTexture(H);
  const brickTex = createSootBrickTexture(H);
  const barkTex = createFirewoodBarkTexture(H);
  const splitTex = createSplitWoodTexture(H);

  const stoneOpts = { map: stoneTex, color: 0xffffff, roughness: 0.8, metalness: 0.03 };
  const stoneTrimOpts = { map: stoneTex, color: 0xeae1d2, roughness: 0.75, metalness: 0.03 };
  const stoneCarveOpts = { color: 0x998f80, roughness: 0.72, metalness: 0.04 };
  const brickOpts = { map: brickTex, color: 0xffffff, roughness: 0.94, metalness: 0.02 };
  const ironOpts = { color: 0x2a2726, roughness: 0.44, metalness: 0.82 };
  const barkOpts = { map: barkTex, color: 0xffffff, roughness: 0.92, metalness: 0.01 };
  const splitOpts = { map: splitTex, color: 0xffffff, roughness: 0.86, metalness: 0.01 };

  const hearthTopY = 0.1;

  // --- 第1層: ハースベース（左右・前方に張り出す2段ステップ台座） ---
  g.add(
    H.roundedBox({
      name: 'Fireplace_HearthLower',
      width: 1.56,
      height: 0.056,
      depth: 0.5,
      radius: 0.012,
      segments: 3,
      position: [0, 0.0, 0.01], // minZ = -0.24 (WallWest から 20mm 余裕)
      ...stoneOpts,
      blender: { style: 'pbr', category: 'raw', material: 'custom' },
    })
  );
  g.add(
    H.roundedBox({
      name: 'Fireplace_HearthUpper',
      width: 1.44,
      height: 0.046,
      depth: 0.44,
      radius: 0.008,
      segments: 2,
      position: [0, 0.054, -0.02], // minZ = -0.24
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'raw', material: 'custom' },
    })
  );

  // --- 第2層: 左右ピラスター（縦凹みパネル＋上下葉飾り＋上部S字渦巻きコーベル） ---
  const pilasterL = H.group('Fireplace_Pilaster_L', { spatial: { ignoreInternalOverlap: true } });
  const px = 0.56;

  // 下部台座ブロック（背面を -0.245 以降に収め WallWest 干渉 0 を確保）
  pilasterL.add(
    H.box({
      name: 'Fireplace_PilasterBase_L',
      width: 0.25,
      height: 0.21,
      depth: 0.32,
      position: [px, hearthTopY, -0.075], // minZ = -0.235
      ...stoneOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
    })
  );
  pilasterL.add(
    H.box({
      name: 'Fireplace_PilasterBaseCap_L',
      width: 0.275,
      height: 0.042,
      depth: 0.345,
      position: [px, hearthTopY + 0.21, -0.068], // minZ = -0.2405 (2cm 余裕)
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
    })
  );

  // ピラスター本体柱
  pilasterL.add(
    H.box({
      name: 'Fireplace_PilasterBody_L',
      width: 0.23,
      height: 0.72,
      depth: 0.31,
      position: [px, hearthTopY + 0.252, -0.08], // minZ = -0.235
      ...stoneOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
    })
  );

  // 前面の額縁モールディング凹み縦パネル
  pilasterL.add(
    H.box({
      name: 'Fireplace_PilasterPanelTop_L',
      width: 0.16,
      height: 0.026,
      depth: 0.022,
      position: [px, 0.92, 0.08],
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );
  pilasterL.add(
    H.box({
      name: 'Fireplace_PilasterPanelBot_L',
      width: 0.16,
      height: 0.026,
      depth: 0.022,
      position: [px, 0.4, 0.08],
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );
  for (const sx of [-1, 1]) {
    pilasterL.add(
      H.box({
        name: `Fireplace_PilasterPanelSide_${sx > 0 ? 'O' : 'I'}_L`,
        width: 0.022,
        height: 0.54,
        depth: 0.022,
        position: [px + sx * 0.07, 0.4, 0.08],
        ...stoneTrimOpts,
        blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
      })
    );
  }

  // 上部のS字渦巻き持ち送り飾り（コーベル・石材テクスチャ適用＋縦溝リブ＋葉彫刻）
  const corbelShape = new THREE.Shape();
  corbelShape.moveTo(0, 0);
  corbelShape.lineTo(0.048, 0);
  corbelShape.bezierCurveTo(0.075, 0.14, 0.032, 0.28, 0.092, 0.42);
  corbelShape.quadraticCurveTo(0.105, 0.5, 0.06, 0.54);
  corbelShape.lineTo(0, 0.54);
  corbelShape.closePath();

  const corbelL = H.extrude({
    name: 'Fireplace_Corbel_L',
    shape: corbelShape,
    depth: 0.15,
    bevelSize: 0.008,
    bevelThickness: 0.008,
    anchor: 'raw',
    rotation: [0, -Math.PI * 0.5, 0],
    position: [px, 0.56, 0.068],
    ...stoneOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
  });
  normalizeShapeMeshUV(corbelL);
  pilasterL.add(corbelL);

  // コーベル前面のS字縦溝リブ3本（陰影のくっきりした繊細リブ）
  for (let i = -1; i <= 1; i++) {
    pilasterL.add(
      H.orientedTube({
        name: `Fireplace_CorbelFlute_${i + 1}_L`,
        points: [
          [px + i * 0.038, 0.6, 0.114],
          [px + i * 0.038, 0.78, 0.114],
          [px + i * 0.038, 0.96, 0.152],
          [px + i * 0.038, 1.06, 0.14],
        ],
        segments: 12,
        radialSegments: 6,
        radii: [0.008, 0.009, 0.01, 0.008],
        upFn: () => new THREE.Vector3(0, 0, 1),
        ...stoneCarveOpts,
        blender: { style: 'pbr', category: 'organic', material: 'ground', subdiv: 0 },
      })
    );
  }

  // コーベル上下の渦巻き・葉レリーフ飾り
  pilasterL.add(
    H.cylinder({
      name: 'Fireplace_CorbelScrollTop_L',
      radius: 0.032,
      height: 0.175,
      anchor: 'center',
      rotation: [0, 0, Math.PI * 0.5],
      position: [px, 1.045, 0.14],
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );
  pilasterL.add(
    H.cylinder({
      name: 'Fireplace_CorbelScrollBot_L',
      radius: 0.026,
      height: 0.165,
      anchor: 'center',
      rotation: [0, 0, Math.PI * 0.5],
      position: [px, 0.575, 0.108],
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );
  // 下部台座直上の扇形葉飾り
  for (let i = -1; i <= 1; i++) {
    const a = i * 0.34;
    pilasterL.add(
      H.sphere({
        name: `Fireplace_BaseLeaf_${i + 1}_L`,
        radius: 0.022,
        scale: [0.75, 1.65, 0.45],
        rotation: [0, 0, -a],
        position: [px + Math.sin(a) * 0.028, 0.388, 0.094],
        ...stoneCarveOpts,
        blender: { style: 'pbr', category: 'organic', material: 'ground', subdiv: 0 },
      })
    );
  }

  // 左右ピラスターの柱頭ブロック（WallWest 非干渉位置）
  pilasterL.add(
    H.box({
      name: 'Fireplace_PilasterCapBlock_L',
      width: 0.275,
      height: 0.07,
      depth: 0.35,
      position: [px, 1.072, -0.06], // minZ = -0.235
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
    })
  );

  g.add(pilasterL);
  g.add(H.mirrorX(pilasterL, { replaceFrom: '_L', replaceTo: '_R' }));

  // --- 第3層: アーチ開口フレーム＋内側段差縁取り＋中央彫刻カルトゥーシュ ---
  const archW = 0.46;
  const openW = 0.36;
  const archSpringY = 0.62;
  const archCrownY = 0.88;

  const frontShape = new THREE.Shape();
  frontShape.moveTo(-archW, hearthTopY);
  frontShape.lineTo(archW, hearthTopY);
  frontShape.lineTo(archW, 1.15);
  frontShape.lineTo(-archW, 1.15);
  frontShape.closePath();

  const archHole = new THREE.Path();
  archHole.moveTo(-openW, hearthTopY);
  archHole.lineTo(openW, hearthTopY);
  archHole.lineTo(openW, archSpringY);
  archHole.quadraticCurveTo(openW, archCrownY - 0.04, 0, archCrownY);
  archHole.quadraticCurveTo(-openW, archCrownY - 0.04, -openW, archSpringY);
  archHole.closePath();
  frontShape.holes.push(archHole);

  const archFrame = H.extrude({
    name: 'Fireplace_ArchFront',
    shape: frontShape,
    depth: 0.14,
    bevelSize: 0.01,
    bevelThickness: 0.01,
    anchor: 'raw',
    position: [0, 0, 0.02],
    ...stoneOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
  });
  normalizeShapeMeshUV(archFrame);
  g.add(archFrame);

  // 内側の段差アーチ縁取りモールディング
  const archTrimShape = new THREE.Shape();
  archTrimShape.moveTo(-openW - 0.055, hearthTopY);
  archTrimShape.lineTo(openW + 0.055, hearthTopY);
  archTrimShape.lineTo(openW + 0.055, archSpringY + 0.04);
  archTrimShape.quadraticCurveTo(openW + 0.055, archCrownY + 0.025, 0, archCrownY + 0.068);
  archTrimShape.quadraticCurveTo(-openW - 0.055, archCrownY + 0.025, -openW - 0.055, archSpringY + 0.04);
  archTrimShape.closePath();

  const trimHole = new THREE.Path();
  trimHole.moveTo(-openW, hearthTopY);
  trimHole.lineTo(openW, hearthTopY);
  trimHole.lineTo(openW, archSpringY);
  trimHole.quadraticCurveTo(openW, archCrownY - 0.04, 0, archCrownY);
  trimHole.quadraticCurveTo(-openW, archCrownY - 0.04, -openW, archSpringY);
  trimHole.closePath();
  archTrimShape.holes.push(trimHole);

  const innerTrim = H.extrude({
    name: 'Fireplace_ArchInnerTrim',
    shape: archTrimShape,
    depth: 0.036,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    anchor: 'raw',
    position: [0, 0, 0.095],
    ...stoneTrimOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  normalizeShapeMeshUV(innerTrim);
  g.add(innerTrim);

  // 頂上中央の彫刻カルトゥーシュ（ホタテ貝殻ファンシェル＋二重アカンサス葉スクロール）
  const cartouche = H.group('Fireplace_Cartouche', { spatial: { ignoreInternalOverlap: true } });
  const fpShellShape = new THREE.Shape();
  fpShellShape.moveTo(-0.082, -0.035);
  fpShellShape.quadraticCurveTo(-0.105, 0.045, -0.055, 0.078);
  fpShellShape.quadraticCurveTo(0, 0.105, 0.055, 0.078);
  fpShellShape.quadraticCurveTo(0.105, 0.045, 0.082, -0.035);
  fpShellShape.quadraticCurveTo(0, -0.062, -0.082, -0.035);
  fpShellShape.closePath();

  const fpShellBase = H.extrude({
    name: 'Fireplace_CartoucheShellBase',
    shape: fpShellShape,
    depth: 0.04,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    anchor: 'raw',
    position: [0, 0.995, 0.095],
    ...stoneOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  normalizeShapeMeshUV(fpShellBase);
  cartouche.add(fpShellBase);

  // 放射状貝殻リブ7本（丸みと陰影を強めたファンシェル）
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.24;
    const len = 0.092 - Math.abs(i) * 0.005;
    cartouche.add(
      H.orientedTube({
        name: `Fireplace_CartoucheRib_${i + 3}`,
        points: [
          [Math.sin(a) * 0.012, 0.968, 0.132],
          [Math.sin(a) * len * 0.58, 0.968 + Math.cos(a) * len * 0.58, 0.156],
          [Math.sin(a) * len, 0.968 + Math.cos(a) * len, 0.138],
        ],
        segments: 8,
        radialSegments: 7,
        radii: [0.0085, 0.0135, 0.0095],
        upFn: () => new THREE.Vector3(0, 0, 1),
        ...stoneCarveOpts,
        blender: { style: 'pbr', category: 'organic', material: 'ground', subdiv: 0 },
      })
    );
  }
  cartouche.add(
    H.sphere({
      name: 'Fireplace_CartoucheKnot',
      radius: 0.028,
      scale: [1.3, 0.85, 0.75],
      position: [0, 0.962, 0.134],
      ...stoneCarveOpts,
      blender: { style: 'pbr', category: 'organic', material: 'ground', subdiv: 1 },
    })
  );

  // 二重アカンサス葉スクロール（+X → mirrorX）
  const cLeafUpperL = H.orientedTube({
    name: 'Fireplace_CartoucheLeafUpper_L',
    points: [
      [0.07, 1.02, 0.118],
      [0.15, 1.055, 0.116],
      [0.24, 1.025, 0.11],
      [0.33, 0.975, 0.104],
    ],
    segments: 12,
    radialSegments: 7,
    radii: [0.025, 0.022, 0.017, 0.009],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...stoneCarveOpts,
    blender: { style: 'pbr', category: 'organic', material: 'ground', subdiv: 1 },
  });
  const cLeafLowerL = H.orientedTube({
    name: 'Fireplace_CartoucheLeafLower_L',
    points: [
      [0.075, 0.985, 0.114],
      [0.16, 1.005, 0.112],
      [0.25, 0.97, 0.106],
    ],
    segments: 10,
    radialSegments: 6,
    radii: [0.02, 0.017, 0.01],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...stoneCarveOpts,
    blender: { style: 'pbr', category: 'organic', material: 'ground', subdiv: 1 },
  });
  cartouche.add(cLeafUpperL, cLeafLowerL);
  cartouche.add(H.mirrorX(cLeafUpperL, { replaceFrom: '_L', replaceTo: '_R' }));
  cartouche.add(H.mirrorX(cLeafLowerL, { replaceFrom: '_L', replaceTo: '_R' }));
  g.add(cartouche);

  // --- 第4層: 奥行きのある暗い炉内石室（レンガ＋スス汚れ） ---
  g.add(
    H.box({
      name: 'Fireplace_FireboxBack',
      width: 0.86,
      height: 0.98,
      depth: 0.06,
      position: [0, hearthTopY, -0.22],
      ...brickOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    })
  );
  g.add(
    H.box({
      name: 'Fireplace_FireboxFloor',
      width: 0.82,
      height: 0.016,
      depth: 0.34,
      position: [0, hearthTopY, -0.06],
      color: 0x2a2523,
      roughness: 0.95,
      blender: { style: 'pbr', category: 'hard_surface', material: 'ground', bevelWidth: 0.001 },
    })
  );
  const sideBrickL = H.box({
    name: 'Fireplace_FireboxSide_L',
    width: 0.055,
    height: 0.92,
    depth: 0.32,
    position: [0.4, hearthTopY, -0.07],
    ...brickOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
  });
  g.add(sideBrickL);
  g.add(H.mirrorX(sideBrickL, { replaceFrom: '_L', replaceTo: '_R' }));

  // --- 第5層: 多段コーニス・マントルシェルフ（厳密 maxY = 1.280m） ---
  g.add(
    H.box({
      name: 'Fireplace_CorniceLower',
      width: 1.44,
      height: 0.042,
      depth: 0.42,
      position: [0, 1.14, -0.04],
      ...stoneOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
    })
  );
  g.add(
    H.box({
      name: 'Fireplace_CorniceMid',
      width: 1.5,
      height: 0.046,
      depth: 0.45,
      position: [0, 1.182, -0.03],
      ...stoneTrimOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
    })
  );
  const topSurface = H.box({
    name: 'Fireplace_MantelTop',
    width: 1.56,
    height: 0.052,
    depth: 0.48,
    position: [0, 1.228, -0.02], // 1.228 + 0.052 = 1.280
    ...stoneTrimOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.003 },
  });
  g.add(topSurface);

  // --- 湾曲鉄グレート（バスケット型・脚＋縦格子バー7本＋上下横枠） ---
  const grate = H.group('Fireplace_IronGrate', { spatial: { ignoreInternalOverlap: true } });
  const grateBaseY = hearthTopY + 0.016; // 炉内床上面 = 0.116

  // アンダイン前面親柱＆アーチ脚（+X → mirrorX）
  const andironL = H.group('Fireplace_Andiron_L', { spatial: { ignoreInternalOverlap: true } });
  const legOut = H.orientedTube({
    name: 'Fireplace_AndironLegOut_L',
    points: [
      [0.245, grateBaseY, 0.06],
      [0.23, grateBaseY + 0.055, 0.05],
      [0.2, grateBaseY + 0.095, 0.04],
    ],
    segments: 8,
    radialSegments: 6,
    radii: [0.015, 0.014, 0.015],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...ironOpts,
    blender: { style: 'pbr', category: 'organic', material: 'dark_metal', subdiv: 0 },
  });
  const legIn = H.orientedTube({
    name: 'Fireplace_AndironLegIn_L',
    points: [
      [0.155, grateBaseY, 0.06],
      [0.17, grateBaseY + 0.055, 0.05],
      [0.2, grateBaseY + 0.095, 0.04],
    ],
    segments: 8,
    radialSegments: 6,
    radii: [0.015, 0.014, 0.015],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...ironOpts,
    blender: { style: 'pbr', category: 'organic', material: 'dark_metal', subdiv: 0 },
  });
  andironL.add(legOut, legIn);

  // 後ろ脚
  andironL.add(
    H.cylinder({
      name: 'Fireplace_GrateRearLeg_L',
      radius: 0.012,
      height: 0.11,
      position: [0.22, grateBaseY, -0.14],
      ...ironOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'dark_metal', bevelWidth: 0.001 },
    })
  );

  // 前面縦親柱＋フィニアル宝珠
  andironL.add(
    H.lathe({
      name: 'Fireplace_AndironPost_L',
      points: [
        [0.018, 0.0],
        [0.014, 0.08],
        [0.022, 0.12],
        [0.012, 0.2],
        [0.024, 0.24],
        [0.01, 0.285],
        [0.004, 0.31],
      ],
      segments: 12,
      position: [0.2, grateBaseY + 0.08, 0.04],
      ...ironOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'dark_metal', subdiv: 0 },
    })
  );

  grate.add(andironL);
  grate.add(H.mirrorX(andironL, { replaceFrom: '_L', replaceTo: '_R' }));

  // バスケット底板格子枠
  grate.add(
    H.box({
      name: 'Fireplace_GrateBasketFloor',
      width: 0.44,
      height: 0.02,
      depth: 0.19,
      position: [0, grateBaseY + 0.095, -0.05],
      ...ironOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'dark_metal', bevelWidth: 0.002 },
    })
  );

  // 湾曲上下横バー（前側）
  for (const [bName, by] of [
    ['Fireplace_GrateBarBot', grateBaseY + 0.125],
    ['Fireplace_GrateBarTop', grateBaseY + 0.255],
  ]) {
    grate.add(
      H.orientedTube({
        name: bName,
        points: [
          [-0.22, by, 0.015],
          [-0.11, by, 0.055],
          [0, by, 0.068],
          [0.11, by, 0.055],
          [0.22, by, 0.015],
        ],
        segments: 14,
        radialSegments: 6,
        radii: [0.011, 0.011, 0.011],
        upFn: () => new THREE.Vector3(0, 1, 0),
        ...ironOpts,
        blender: { style: 'pbr', category: 'organic', material: 'dark_metal', subdiv: 0 },
      })
    );
  }

  // 湾曲縦格子バー 7本
  for (let i = -3; i <= 3; i++) {
    const t = i / 3;
    const bx = t * 0.19;
    const bz = 0.064 - t * t * 0.036;
    grate.add(
      H.orientedTube({
        name: `Fireplace_GrateRib_${i + 3}`,
        points: [
          [bx, grateBaseY + 0.105, bz - 0.025],
          [bx, grateBaseY + 0.19, bz + 0.005],
          [bx, grateBaseY + 0.268, bz],
        ],
        segments: 6,
        radialSegments: 6,
        radii: [0.0085, 0.009, 0.0085],
        upFn: () => new THREE.Vector3(0, 0, 1),
        ...ironOpts,
        blender: { style: 'pbr', category: 'organic', material: 'dark_metal', subdiv: 0 },
      })
    );
  }

  // サイド柵バー（+X → mirrorX）
  const sideBarL = H.box({
    name: 'Fireplace_GrateSideBar_L',
    width: 0.016,
    height: 0.14,
    depth: 0.19,
    position: [0.22, grateBaseY + 0.115, -0.05],
    ...ironOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'dark_metal', bevelWidth: 0.001 },
  });
  grate.add(sideBarL);
  grate.add(H.mirrorX(sideBarL, { replaceFrom: '_L', replaceTo: '_R' }));

  g.add(grate);

  // --- 割れた薪 4本（樹皮と割面を塗り分け、炎・発光なし） ---
  const buildSplitLog = (logName, length, radius, pos, rot) => {
    const lg = H.group(logName, { position: pos, rotation: rot, spatial: { ignoreInternalOverlap: true } });
    // 外側の樹皮（半円弧）
    const bark = new THREE.Mesh(
      new THREE.CylinderGeometry(radius, radius * 0.94, length, 10, 1, false, 0, Math.PI * 1.18),
      new THREE.MeshStandardMaterial({ map: barkTex, color: 0xffffff, roughness: 0.92 })
    );
    bark.name = `${logName}_Bark`;
    bark.rotation.z = Math.PI * 0.5;
    bark.castShadow = true;
    bark.receiveShadow = true;
    bark.userData.blender = { style: 'pbr', category: 'hard_surface', material: 'custom', subdiv: 0 };
    lg.add(bark);

    // 内側の割面（明るいベージュ木目）
    const splitFace = H.box({
      name: `${logName}_SplitFace`,
      width: length,
      height: radius * 0.72,
      depth: radius * 1.72,
      anchor: 'center',
      position: [0, -radius * 0.12, 0],
      ...splitOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'custom', bevelWidth: 0.002 },
    });
    lg.add(splitFace);
    return lg;
  };

  const logBaseY = grateBaseY + 0.155;
  g.add(buildSplitLog('Fireplace_Log_0', 0.39, 0.052, [-0.03, logBaseY, -0.075], [0.18, 0.18, 0.04]));
  g.add(buildSplitLog('Fireplace_Log_1', 0.37, 0.048, [0.05, logBaseY + 0.018, -0.03], [-0.14, -0.26, -0.08]));
  g.add(buildSplitLog('Fireplace_Log_2', 0.41, 0.054, [0.0, logBaseY + 0.082, -0.045], [0.42, 0.3, 0.22]));
  g.add(buildSplitLog('Fireplace_Log_3', 0.34, 0.044, [-0.09, logBaseY + 0.058, -0.012], [-0.32, -0.48, -0.2]));

  H.groundTo(g, 0);
  return { group: g, topSurface };
}

// =====================================================================
// 既存維持アイテム（ConsoleTable / AntiqueChest / SideTable）
// =====================================================================

/**
 * コンソールテーブル（1.48 × 0.84 × 0.48, 正面 +Z）
 */
export function buildConsoleTable(H, opts = {}) {
  const g = H.group(opts.name || 'ConsoleTable');
  g.userData.spatial = { ignoreInternalOverlap: true };

  const w = 1.48;
  const h = 0.84;
  const d = 0.48;
  const woodOpts = { color: 0x6c4529, roughness: 0.42, metalness: 0.07 };
  const brassOpts = { color: 0xcfa44e, roughness: 0.3, metalness: 0.85 };

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = buildSimpleCabrioleLeg(H, h - 0.14, woodOpts, `Console_Leg_${sx}_${sz}`);
      leg.position.set(sx * (w * 0.5 - 0.1), 0, sz * (d * 0.5 - 0.08));
      g.add(leg);
    }
  }

  g.add(
    H.box({
      name: 'Console_Apron',
      width: w - 0.08,
      height: 0.14,
      depth: d - 0.06,
      position: [0, h - 0.18, 0],
      color: 0x5c3920,
      roughness: 0.46,
    })
  );
  for (let i = -1; i <= 1; i++) {
    g.add(
      H.box({
        name: `Console_Drawer_${i}`,
        width: 0.38,
        height: 0.09,
        depth: 0.016,
        position: [i * 0.44, h - 0.155, d * 0.5 - 0.026],
        ...woodOpts,
      })
    );
    g.add(
      H.sphere({
        name: `Console_Knob_${i}`,
        radius: 0.013,
        position: [i * 0.44, h - 0.11, d * 0.5 - 0.008],
        ...brassOpts,
      })
    );
  }

  const topSurface = H.roundedBox({
    name: 'Console_Top',
    width: w,
    height: 0.04,
    depth: d,
    radius: 0.01,
    position: [0, h - 0.04, 0],
    ...woodOpts,
    blender: { style: 'pbr', category: 'raw', material: 'wood' },
  });
  g.add(topSurface);

  H.groundTo(g, 0);
  return { group: g, topSurface };
}

/**
 * アンティークチェスト / 北中央サイドボード（1.06 × 0.92 × 0.52, 正面 +Z）
 */
export function buildAntiqueChest(H, opts = {}) {
  const isSideboard = opts.variant === 'north_sideboard';
  const g = H.group(opts.name || (isSideboard ? 'NorthSideboard' : 'AntiqueChest'));
  g.userData.spatial = { ignoreInternalOverlap: true };

  const w = 1.06;
  const h = 0.92;
  const d = 0.52;
  const woodOpts = { color: 0x674025, roughness: 0.42, metalness: 0.07 };
  const brassOpts = { color: 0xd0a44d, roughness: 0.3, metalness: 0.85 };

  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const leg = buildSimpleCabrioleLeg(H, 0.16, woodOpts, `Chest_Leg_${sx}_${sz}`);
      leg.position.set(sx * (w * 0.5 - 0.08), 0, sz * (d * 0.5 - 0.08));
      g.add(leg);
    }
  }

  g.add(
    H.roundedBox({
      name: 'Chest_Body',
      width: w - 0.06,
      height: h - 0.2,
      depth: d - 0.06,
      radius: 0.025,
      position: [0, 0.15, 0],
      color: 0x5c371e,
      roughness: 0.46,
      blender: { style: 'pbr', category: 'raw', material: 'wood' },
    })
  );

  if (isSideboard) {
    for (let i = 0; i < 3; i++) {
      const y = 0.23 + i * 0.21;
      g.add(
        H.box({
          name: `Sideboard_MidDrawer_${i}`,
          width: 0.34,
          height: 0.16,
          depth: 0.022,
          position: [0, y, d * 0.5 - 0.02],
          ...woodOpts,
        })
      );
      g.add(
        H.sphere({
          name: `Sideboard_Knob_${i}`,
          radius: 0.013,
          position: [0, y + 0.08, d * 0.5 + 0.005],
          ...brassOpts,
        })
      );
    }
    for (const sx of [-1, 1]) {
      g.add(
        H.box({
          name: `Sideboard_Door_${sx > 0 ? 'R' : 'L'}`,
          width: 0.28,
          height: 0.58,
          depth: 0.02,
          position: [sx * 0.34, 0.23, d * 0.5 - 0.022],
          ...woodOpts,
        })
      );
    }
  } else {
    for (let i = 0; i < 4; i++) {
      const y = 0.21 + i * 0.16;
      g.add(
        H.roundedBox({
          name: `Chest_Drawer_${i}`,
          width: w - 0.14,
          height: 0.13,
          depth: 0.04,
          radius: 0.014,
          position: [0, y, d * 0.5 - 0.02],
          ...woodOpts,
          blender: { style: 'pbr', category: 'raw', material: 'wood' },
        })
      );
      for (const sx of [-1, 1]) {
        g.add(
          H.box({
            name: `Chest_Pull_${i}_${sx > 0 ? 'R' : 'L'}`,
            width: 0.075,
            height: 0.022,
            depth: 0.02,
            position: [sx * 0.22, y + 0.055, d * 0.5 + 0.012],
            ...brassOpts,
          })
        );
      }
    }
  }

  const topSurface = H.roundedBox({
    name: 'Chest_Top',
    width: w,
    height: 0.048,
    depth: d,
    radius: 0.012,
    position: [0, h - 0.048, 0],
    ...woodOpts,
    blender: { style: 'pbr', category: 'raw', material: 'wood' },
  });
  g.add(topSurface);

  H.groundTo(g, 0);
  return { group: g, topSurface };
}

/**
 * 丸型サイドテーブル（直径0.56m, 天板高0.62m）
 */
export function buildSideTable(H, name = 'SideTable') {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const woodOpts = { color: 0x6f4629, roughness: 0.4, metalness: 0.07 };

  for (let i = 0; i < 3; i++) {
    const ang = (i * Math.PI * 2) / 3;
    const leg = H.box({
      name: `${name}_Foot_${i}`,
      width: 0.048,
      height: 0.055,
      depth: 0.24,
      anchor: 'center',
      rotation: [0.35, ang, 0],
      position: [Math.sin(ang) * 0.12, 0.055, Math.cos(ang) * 0.12],
      ...woodOpts,
    });
    g.add(leg);
  }

  g.add(
    H.lathe({
      name: `${name}_Pedestal`,
      points: [
        [0.06, 0.05],
        [0.045, 0.14],
        [0.07, 0.24],
        [0.036, 0.36],
        [0.058, 0.48],
        [0.042, 0.56],
        [0.08, 0.585],
      ],
      segments: 18,
      anchor: 'raw',
      position: [0, 0, 0],
      ...woodOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', subdiv: 1 },
    })
  );

  const topSurface = H.cylinder({
    name: `${name}_Top`,
    radius: 0.28,
    height: 0.036,
    radialSegments: 28,
    position: [0, 0.584, 0],
    ...woodOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
  });
  g.add(topSurface);

  H.groundTo(g, 0);
  return { group: g, topSurface };
}
