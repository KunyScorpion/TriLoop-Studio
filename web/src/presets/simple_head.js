/**
 * 再利用プリセット: アニメ調デフォルメ頭部（H.loft + H.canvasTexture）
 * 正面 (+Z) が UV u = 0.5 に一致する H.loft の規約を利用し、
 * 大きな瞳（ハイライト入り）・眉・チーク・笑顔を Canvas 2D で描画する。
 */
export function createAnimeFaceTexture(H, opts = {}) {
  const skinColor = opts.skinColor || '#ffe3d2';
  const eyeColor = opts.eyeColor || '#2f6fe4';
  const eyeAccent = opts.eyeAccent || '#7ce0ff';
  const blushColor = opts.blushColor || 'rgba(255, 130, 145, 0.42)';
  const hairLineColor = opts.hairLineColor || '#3c292b';

  return H.canvasTexture(
    (ctx, w, h) => {
      // ベース肌色
      ctx.fillStyle = skinColor;
      ctx.fillRect(0, 0, w, h);

      // ほのかな上部グラデーション（髪落ち影ニュアンス）
      const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.28);
      topGrad.addColorStop(0, 'rgba(180, 120, 105, 0.14)');
      topGrad.addColorStop(1, 'rgba(180, 120, 105, 0.0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, h * 0.28);

      // 正面中心は u = 0.5（x = w * 0.5）
      const cx = w * 0.5;
      const eyeY = h * 0.5;
      const eyeOffsetX = w * 0.072;
      const eyeW = w * 0.044;
      const eyeH = h * 0.082;

      const drawEye = (side) => {
        const ex = cx + side * eyeOffsetX;

        // 白目
        ctx.save();
        ctx.fillStyle = '#fffdfb';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY, eyeW, eyeH, 0, 0, Math.PI * 2);
        ctx.fill();

        // 虹彩グラデーション
        const irisR = eyeW * 0.78;
        const irisGrad = ctx.createLinearGradient(ex, eyeY - eyeH * 0.7, ex, eyeY + eyeH * 0.75);
        irisGrad.addColorStop(0, '#132559');
        irisGrad.addColorStop(0.55, eyeColor);
        irisGrad.addColorStop(1, eyeAccent);
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.ellipse(ex, eyeY + eyeH * 0.06, irisR, eyeH * 0.78, 0, 0, Math.PI * 2);
        ctx.fill();

        // 瞳孔
        ctx.fillStyle = '#141936';
        ctx.beginPath();
        ctx.ellipse(ex, eyeY + eyeH * 0.04, irisR * 0.45, eyeH * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();

        // 上側ハイライト（大）
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(ex - side * irisR * 0.28, eyeY - eyeH * 0.26, irisR * 0.34, eyeH * 0.22, -0.25 * side, 0, Math.PI * 2);
        ctx.fill();

        // 下側サブハイライト（小）
        ctx.beginPath();
        ctx.arc(ex + side * irisR * 0.32, eyeY + eyeH * 0.32, irisR * 0.16, 0, Math.PI * 2);
        ctx.fill();

        // 上まつ毛（太め）
        ctx.strokeStyle = '#251a1d';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ex - eyeW * 1.15, eyeY - eyeH * 0.22);
        ctx.quadraticCurveTo(ex, eyeY - eyeH * 1.12, ex + eyeW * 1.15, eyeY - eyeH * 0.2);
        ctx.stroke();

        // 下まつ毛（繊細）
        ctx.strokeStyle = 'rgba(70, 45, 50, 0.55)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(ex - eyeW * 0.7, eyeY + eyeH * 0.85);
        ctx.quadraticCurveTo(ex, eyeY + eyeH * 1.02, ex + eyeW * 0.7, eyeY + eyeH * 0.85);
        ctx.stroke();

        // 眉
        ctx.strokeStyle = hairLineColor;
        ctx.lineWidth = 3.6;
        ctx.beginPath();
        ctx.moveTo(ex - eyeW * 0.9, eyeY - eyeH * 1.48);
        ctx.quadraticCurveTo(ex, eyeY - eyeH * 1.72, ex + eyeW * 0.9, eyeY - eyeH * 1.44);
        ctx.stroke();

        // チーク
        const cheekGrad = ctx.createRadialGradient(
          ex + side * eyeW * 0.45,
          eyeY + eyeH * 1.35,
          2,
          ex + side * eyeW * 0.45,
          eyeY + eyeH * 1.35,
          w * 0.042
        );
        cheekGrad.addColorStop(0, blushColor);
        cheekGrad.addColorStop(1, 'rgba(255, 130, 145, 0.0)');
        ctx.fillStyle = cheekGrad;
        ctx.beginPath();
        ctx.ellipse(ex + side * eyeW * 0.45, eyeY + eyeH * 1.35, w * 0.042, h * 0.032, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore();
      };

      drawEye(-1);
      drawEye(1);

      // 小さな鼻の点
      ctx.fillStyle = 'rgba(185, 115, 95, 0.55)';
      ctx.beginPath();
      ctx.arc(cx, h * 0.59, 2.2, 0, Math.PI * 2);
      ctx.fill();

      // 笑顔の口元
      ctx.strokeStyle = '#c45b68';
      ctx.lineWidth = 3.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.024, h * 0.65);
      ctx.quadraticCurveTo(cx, h * 0.688, cx + w * 0.024, h * 0.65);
      ctx.stroke();
    },
    { width: 512, height: 512, name: 'anime_face_tex' }
  );
}

/**
 * アニメ調ヘッドメッシュを生成する
 */
export function createSimpleHead(H, opts = {}) {
  const name = opts.name || 'MascotHead';
  const radius = opts.radius ?? 0.115;
  const height = opts.height ?? 0.225;
  const faceTex = createAnimeFaceTexture(H, opts);

  const head = H.loft({
    name,
    position: opts.position || [0, 0, 0],
    anchor: opts.anchor || 'bottom',
    radialSegments: 28,
    verticalSubdivs: 3,
    smooth: true,
    sections: [
      { y: 0.0, rx: radius * 0.28, rz: radius * 0.28, flattenFront: 0.04 },
      { y: height * 0.14, rx: radius * 0.72, rz: radius * 0.66, flattenFront: 0.08 },
      { y: height * 0.34, rx: radius * 0.96, rz: radius * 0.88, flattenFront: 0.1 },
      { y: height * 0.56, rx: radius * 1.0, rz: radius * 0.92, flattenFront: 0.08 },
      { y: height * 0.78, rx: radius * 0.9, rz: radius * 0.86, flattenFront: 0.03 },
      { y: height * 0.94, rx: radius * 0.52, rz: radius * 0.52 },
      { y: height * 1.0, rx: radius * 0.12, rz: radius * 0.12 },
    ],
    map: faceTex,
    color: 0xffffff,
    roughness: 0.68,
    metalness: 0.0,
    receiveShadow: false,
    blender: {
      style: 'anime_toon',
      category: 'organic',
      material: 'custom',
      subdiv: 2,
      outlineWidth: 0.0025,
    },
  });

  return head;
}
