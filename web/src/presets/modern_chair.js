/**
 * 再利用プリセット: PBR モダンウッドチェア
 * 木目 CanvasTexture + RoundedBoxGeometry + 回転脚の厳密接地（H.groundTo）+ mirrorX
 */

/**
 * 木目 Canvas テクスチャを生成する
 */
export function createWoodTexture(H, baseHex = '#b9824f') {
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = baseHex;
      ctx.fillRect(0, 0, w, h);

      // はっきり視認できる木目ストライプ
      for (let i = 0; i < 64; i++) {
        const y = (i / 64) * h;
        const alpha = 0.14 + ((i * 17) % 10) * 0.018;
        ctx.strokeStyle =
          i % 2 === 0
            ? `rgba(68, 36, 12, ${alpha})`
            : `rgba(255, 224, 182, ${alpha * 0.72})`;
        ctx.lineWidth = 3 + (i % 5);
        ctx.beginPath();
        ctx.moveTo(0, y);
        for (let x = 0; x <= w; x += 24) {
          const wave = Math.sin(x * 0.018 + i * 0.35) * 9;
          ctx.lineTo(x, y + wave);
        }
        ctx.stroke();
      }
    },
    { width: 512, height: 512, name: 'chair_wood_tex' }
  );
}

/**
 * モダンウッドチェアのグループを生成する（床面 Y = 0 接地済み）
 */
export function createModernChair(H, opts = {}) {
  const name = opts.name || 'ModernChair';
  const chairWidth = opts.chairWidth ?? 0.44;
  const chairSeatHeight = opts.chairSeatHeight ?? 0.42;
  const cushionColor = opts.cushionColor || '#3f6a8a';
  const woodTint = opts.woodTint || '#b9824f';
  const position = opts.position || [0, 0, 0];

  const chair = H.group(name, {
    position,
    spatial: { ignoreInternalOverlap: true },
  });

  const woodTex = createWoodTexture(H, woodTint);
  const legH = chairSeatHeight - 0.04;
  const legOffsetX = chairWidth * 0.5 - 0.048;
  const legOffsetZ = 0.175;

  // 前脚・後脚（+X側を作って H.groundTo 後に mirrorX で左右対称複製）
  const frontLegL = H.cylinder({
    name: 'ChairFrontLeg_L',
    radiusTop: 0.016,
    radiusBottom: 0.012,
    height: legH,
    position: [legOffsetX, 0, legOffsetZ],
    rotation: [0.06, 0, -0.04],
    color: 0x262930,
    roughness: 0.38,
    metalness: 0.85,
    blender: {
      style: 'pbr',
      category: 'hard_surface',
      material: 'dark_metal',
      bevelWidth: 0.002,
      outlineWidth: 0.0025,
    },
  });
  const backLegL = H.cylinder({
    name: 'ChairBackLeg_L',
    radiusTop: 0.017,
    radiusBottom: 0.013,
    height: legH,
    position: [legOffsetX, 0, -legOffsetZ],
    rotation: [-0.08, 0, -0.04],
    color: 0x262930,
    roughness: 0.38,
    metalness: 0.85,
    blender: {
      style: 'pbr',
      category: 'hard_surface',
      material: 'dark_metal',
      bevelWidth: 0.002,
      outlineWidth: 0.0025,
    },
  });

  H.groundTo(frontLegL, 0);
  H.groundTo(backLegL, 0);
  chair.add(frontLegL, backLegL);
  chair.add(H.mirrorX(frontLegL, { replaceFrom: '_L', replaceTo: '_R' }));
  chair.add(H.mirrorX(backLegL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 木製の座面フレーム（既に角丸済みのため Blender 側 SUBSURF を避けて raw に）
  const seatBase = H.roundedBox({
    name: 'ChairSeatWood',
    width: chairWidth,
    height: 0.036,
    depth: 0.42,
    radius: 0.01,
    position: [0, legH - 0.01, 0],
    map: woodTex,
    color: 0xffffff,
    roughness: 0.48,
    metalness: 0.02,
    blender: {
      style: 'pbr',
      category: 'raw',
      material: 'custom',
      outlineWidth: 0.0025,
    },
  });
  chair.add(seatBase);

  // ファブリッククッション（RoundedBoxGeometry の縞・しわ防止のため category: 'raw'）
  const cushion = H.roundedBox({
    name: 'ChairCushion',
    width: chairWidth - 0.05,
    height: 0.048,
    depth: 0.36,
    radius: 0.018,
    position: [0, 0, 0.015],
    color: cushionColor,
    roughness: 0.86,
    metalness: 0.0,
    blender: {
      style: 'pbr',
      category: 'raw',
      material: 'fabric',
      outlineWidth: 0.002,
    },
  });
  H.placeOn(cushion, seatBase, 0);
  chair.add(cushion);

  // 背もたれフレーム支柱（+X側 + mirrorX）
  const postL = H.cylinder({
    name: 'ChairBackPost_L',
    radiusTop: 0.013,
    radiusBottom: 0.015,
    height: 0.38,
    position: [legOffsetX - 0.02, legH + 0.01, -0.175],
    rotation: [-0.14, 0, 0],
    color: 0x262930,
    roughness: 0.35,
    metalness: 0.88,
    blender: {
      style: 'pbr',
      category: 'hard_surface',
      material: 'dark_metal',
      bevelWidth: 0.002,
      outlineWidth: 0.002,
    },
  });
  chair.add(postL);
  chair.add(H.mirrorX(postL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 木製背もたれ（支柱が前面に貫通しないよう背面から自然に支える Z = -0.198 に配置）
  const backrest = H.roundedBox({
    name: 'ChairBackrest',
    width: chairWidth - 0.02,
    height: 0.19,
    depth: 0.032,
    radius: 0.012,
    position: [0, legH + 0.23, -0.198],
    rotation: [-0.14, 0, 0],
    map: woodTex,
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.02,
    blender: {
      style: 'pbr',
      category: 'raw',
      material: 'custom',
      outlineWidth: 0.0025,
    },
  });
  chair.add(backrest);

  return chair;
}
