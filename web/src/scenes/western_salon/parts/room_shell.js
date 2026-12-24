import * as THREE from 'three';

/**
 * フローリング木目テクスチャ（東西 +X 方向に走る板目）
 */
function createWoodFloorTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#5e3f28';
      ctx.fillRect(0, 0, w, h);

      const rows = 16;
      const rowH = h / rows;
      const palette = ['#63422b', '#6d4a31', '#5a3c27', '#745036', '#67462e'];

      for (let r = 0; r < rows; r++) {
        const y = r * rowH;
        const cols = 3 + (r % 2);
        const colW = w / cols;
        const offset = (r % 3) * (colW * 0.35);

        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          ctx.fillStyle = palette[(r * 5 + c + 10) % palette.length];
          ctx.fillRect(x, y, colW, rowH);

          // 木目スジ
          ctx.strokeStyle = 'rgba(38, 22, 12, 0.16)';
          ctx.lineWidth = 1.4;
          for (let g = 0; g < 6; g++) {
            const gy = y + ((g + 0.5) / 6) * rowH + Math.sin(r * 1.7 + g) * 2;
            ctx.beginPath();
            ctx.moveTo(x, gy);
            ctx.bezierCurveTo(
              x + colW * 0.33,
              gy + Math.sin(c + g) * 3,
              x + colW * 0.66,
              gy - Math.cos(r + g) * 3,
              x + colW,
              gy
            );
            ctx.stroke();
          }

          // 明るいハイライトスジ
          ctx.strokeStyle = 'rgba(180, 130, 88, 0.08)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x, y + rowH * 0.35);
          ctx.lineTo(x + colW, y + rowH * 0.35);
          ctx.stroke();

          // 縦目地
          ctx.strokeStyle = 'rgba(30, 17, 10, 0.45)';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x, y + rowH);
          ctx.stroke();
        }

        // 横目地
        ctx.strokeStyle = 'rgba(28, 16, 9, 0.5)';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    },
    {
      width: 1024,
      height: 1024,
      name: 'ws_wood_floor_tex',
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    }
  );
}

/**
 * クリーム漆喰壁パネルテクスチャ
 */
function createCreamWallTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0, '#ddd3be');
      grad.addColorStop(0.55, '#d5c9b0');
      grad.addColorStop(1, '#c8baa0');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 微細なムラ
      for (let i = 0; i < 600; i++) {
        const px = (i * 97) % w;
        const py = (i * 193) % h;
        const r = 6 + (i % 18);
        ctx.fillStyle =
          i % 2 === 0 ? 'rgba(255, 250, 236, 0.035)' : 'rgba(130, 114, 86, 0.03)';
        ctx.beginPath();
        ctx.arc(px, py, r, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    {
      width: 512,
      height: 512,
      name: 'ws_cream_wall_tex',
      wrapS: THREE.RepeatWrapping,
      wrapT: THREE.RepeatWrapping,
    }
  );
}

/**
 * 額縁絵画アートテクスチャ（1F南壁中央用）
 */
function createPaintingTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const sky = ctx.createLinearGradient(0, 0, 0, h * 0.65);
      sky.addColorStop(0, '#2c3d59');
      sky.addColorStop(1, '#7c6d5f');
      ctx.fillStyle = sky;
      ctx.fillRect(0, 0, w, h);

      ctx.fillStyle = '#384637';
      ctx.beginPath();
      ctx.moveTo(0, h * 0.62);
      ctx.quadraticCurveTo(w * 0.3, h * 0.45, w * 0.62, h * 0.6);
      ctx.quadraticCurveTo(w * 0.85, h * 0.48, w, h * 0.58);
      ctx.lineTo(w, h);
      ctx.lineTo(0, h);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#53624a';
      ctx.fillRect(0, h * 0.72, w, h * 0.28);

      ctx.fillStyle = 'rgba(240, 224, 185, 0.6)';
      ctx.beginPath();
      ctx.arc(w * 0.72, h * 0.28, 18, 0, Math.PI * 2);
      ctx.fill();
    },
    { width: 256, height: 192, name: 'ws_south_painting_tex' }
  );
}

/**
 * ろくろ挽き木製手すり子（baluster）を生成
 */
function buildBaluster(H, matOpts, height = 0.74, name = 'Baluster') {
  const pts = [
    [0.024, 0.0],
    [0.024, 0.06],
    [0.014, 0.1],
    [0.022, 0.19],
    [0.028, 0.3],
    [0.018, 0.44],
    [0.013, 0.56],
    [0.021, 0.64],
    [0.024, 0.69],
    [0.024, height],
  ];
  return H.lathe({
    name,
    points: pts,
    segments: 12,
    anchor: 'bottom',
    ...matOpts,
    blender: { style: 'pbr', category: 'hard_surface', material: 'wood', subdiv: 0, outlineWidth: 0.002 },
  });
}

/**
 * 親柱（newel post）を生成
 */
function buildNewelPost(H, matOpts, height = 0.94, width = 0.14, name = 'NewelPost') {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };
  g.add(
    H.box({
      name: `${name}_Base`,
      width: width * 1.12,
      height: 0.14,
      depth: width * 1.12,
      position: [0, 0, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );
  g.add(
    H.box({
      name: `${name}_Shaft`,
      width: width * 0.88,
      height: height - 0.24,
      depth: width * 0.88,
      position: [0, 0.14, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );
  g.add(
    H.box({
      name: `${name}_Cap`,
      width: width * 1.16,
      height: 0.06,
      depth: width * 1.16,
      position: [0, height - 0.1, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );
  g.add(
    H.sphere({
      name: `${name}_Finial`,
      radius: width * 0.38,
      widthSegments: 16,
      heightSegments: 12,
      position: [0, height - 0.04, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 1 },
    })
  );
  return g;
}

/**
 * 2点間を結ぶ水平手すりスパンを生成
 */
function buildRailingSpan(H, from, to, baseY, railH, spacing, matOpts, name) {
  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);
  const g = H.group(name, {
    position: [(from[0] + to[0]) * 0.5, baseY, (from[2] + to[2]) * 0.5],
    rotation: [0, angle, 0],
  });
  g.userData.spatial = { ignoreInternalOverlap: true };

  // 下レール
  g.add(
    H.box({
      name: `${name}_BottomRail`,
      width: 0.09,
      height: 0.06,
      depth: len,
      position: [0, 0, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );
  // 上笠木手すり
  g.add(
    H.box({
      name: `${name}_TopRail`,
      width: 0.11,
      height: 0.075,
      depth: len,
      position: [0, railH - 0.075, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.004 },
    })
  );

  // 手すり子（balusters）
  const balH = railH - 0.135;
  const usable = Math.max(0.2, len - 0.24);
  const count = Math.max(2, Math.round(usable / spacing));
  for (let i = 0; i <= count; i++) {
    const z = -usable * 0.5 + (i / count) * usable;
    const b = buildBaluster(H, matOpts, balH, `${name}_Bal_${i}`);
    b.position.set(0, 0.06, z);
    g.add(b);
  }
  return g;
}

/**
 * 壁1面の装飾モールディング群（巾木・腰レール・上部額縁パネル・フリーズ＆コーニス）
 * wallLength: X幅、frontNormal(+Z)向きローカル座標で構築し、呼び出し元が配置・回転する
 */
function buildWallMoldingPanel(H, wallLength, height, bays, opts = {}) {
  const { creamTrimOpts, goldAccentOpts, allowSkipBays = [], namePrefix = 'WallMold' } = opts;
  const g = H.group(`${namePrefix}_Group`);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const moldSpatial = { allowOverlap: true };
  const addBar = (name, w, h, d, x, y, z, matOpts) => {
    g.add(
      H.box({
        name,
        width: w,
        height: h,
        depth: d,
        position: [x, y, z],
        ...matOpts,
        spatial: moldSpatial,
        blender: { style: 'pbr', category: 'hard_surface', material: 'plastic', bevelWidth: 0.002 },
      })
    );
  };

  // 巾木
  addBar(`${namePrefix}_Baseboard`, wallLength, 0.18, 0.025, 0, 0, 0.0125, creamTrimOpts);
  // 腰見切りレール
  addBar(`${namePrefix}_DadoRail`, wallLength, 0.065, 0.032, 0, 0.92, 0.016, creamTrimOpts);
  // 上部フリーズ・コーニス
  if (height > 4.2) {
    addBar(`${namePrefix}_FriezeLine`, wallLength, 0.06, 0.032, 0, 4.55, 0.016, creamTrimOpts);
    addBar(`${namePrefix}_CorniceMid`, wallLength, 0.11, 0.06, 0, 5.14, 0.03, creamTrimOpts);
    addBar(`${namePrefix}_CorniceTop`, wallLength, 0.15, 0.11, 0, 5.25, 0.055, creamTrimOpts);
  }

  // ベイごとの額縁モールディング枠
  const bayW = wallLength / bays;
  const frameT = 0.038;
  const frameD = 0.018;
  const addFrameRect = (id, cx, y0, y1, fw) => {
    const fh = y1 - y0;
    if (fh <= 0.1 || fw <= 0.1) return;
    addBar(`${id}_Top`, fw, frameT, frameD, cx, y1 - frameT, frameD * 0.5, creamTrimOpts);
    addBar(`${id}_Bot`, fw, frameT, frameD, cx, y0, frameD * 0.5, creamTrimOpts);
    addBar(`${id}_L`, frameT, fh, frameD, cx - fw * 0.5 + frameT * 0.5, y0, frameD * 0.5, creamTrimOpts);
    addBar(`${id}_R`, frameT, fh, frameD, cx + fw * 0.5 - frameT * 0.5, y0, frameD * 0.5, creamTrimOpts);
  };

  for (let i = 0; i < bays; i++) {
    if (allowSkipBays.includes(i)) continue;
    const cx = -wallLength * 0.5 + (i + 0.5) * bayW;
    const fw = Math.max(0.3, bayW - 0.24);
    // 腰壁フレーム
    addFrameRect(`${namePrefix}_DadoFrame_${i}`, cx, 0.26, 0.84, fw);
    // 上壁フレーム
    if (height > 2.8) {
      const topY = Math.min(height - 0.22, 4.44);
      addFrameRect(`${namePrefix}_UpperFrame_${i}`, cx, 1.08, topY, fw);
      // 上端中央の小さな金飾りオーナメント
      if (goldAccentOpts) {
        addBar(`${namePrefix}_Crest_${i}`, 0.18, 0.06, 0.018, cx, topY - 0.11, 0.012, goldAccentOpts);
      }
    }
  }

  return g;
}

/**
 * ドア3種のビルダー（背面 Z=0 から +Z へ展開、anchor: bottom）
 */
function buildArchedDoor(H, creamDoorOpts, brassOpts, name = 'DoorArched') {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };
  const w = 1.1;
  const h = 2.4;
  const archR = w * 0.5;
  const straightH = h - archR;

  const frameShape = new THREE.Shape();
  frameShape.moveTo(-archR - 0.08, 0);
  frameShape.lineTo(archR + 0.08, 0);
  frameShape.lineTo(archR + 0.08, straightH);
  frameShape.absarc(0, straightH, archR + 0.08, 0, Math.PI, false);
  frameShape.lineTo(-archR - 0.08, 0);

  const hole = new THREE.Path();
  hole.moveTo(-archR, 0.02);
  hole.lineTo(archR, 0.02);
  hole.lineTo(archR, straightH);
  hole.absarc(0, straightH, archR, 0, Math.PI, false);
  hole.lineTo(-archR, 0.02);
  frameShape.holes.push(hole);

  g.add(
    H.extrude({
      name: `${name}_Frame`,
      shape: frameShape,
      depth: 0.09,
      centerDepth: false,
      bevelSize: 0.005,
      bevelThickness: 0.005,
      position: [0, 0, 0],
      ...creamDoorOpts,
      spatial: { allowOverlap: true },
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );

  const leafShape = new THREE.Shape();
  leafShape.moveTo(-archR + 0.01, 0);
  leafShape.lineTo(archR - 0.01, 0);
  leafShape.lineTo(archR - 0.01, straightH);
  leafShape.absarc(0, straightH, archR - 0.01, 0, Math.PI, false);
  leafShape.lineTo(-archR + 0.01, 0);

  g.add(
    H.extrude({
      name: `${name}_Leaf`,
      shape: leafShape,
      depth: 0.055,
      centerDepth: false,
      bevelSize: 0.003,
      bevelThickness: 0.003,
      position: [0, 0, 0.012],
      color: 0xd9cfbc,
      roughness: 0.62,
      spatial: { allowOverlap: true },
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.002 },
    })
  );

  // パネル段差
  for (const [py, ph] of [
    [0.24, 0.62],
    [1.06, 0.72],
  ]) {
    g.add(
      H.box({
        name: `${name}_Panel_${py}`,
        width: 0.72,
        height: ph,
        depth: 0.018,
        position: [0, py, 0.068],
        color: 0xcabfa8,
        roughness: 0.6,
        spatial: { allowOverlap: true },
      })
    );
  }

  // 真鍮レバーハンドル
  g.add(
    H.box({
      name: `${name}_Plate`,
      width: 0.045,
      height: 0.16,
      depth: 0.012,
      position: [0.38, 0.94, 0.072],
      ...brassOpts,
      spatial: { allowOverlap: true },
    })
  );
  g.add(
    H.cylinder({
      name: `${name}_Handle`,
      radius: 0.016,
      height: 0.11,
      anchor: 'center',
      rotation: [0, 0, Math.PI * 0.5],
      position: [0.35, 1.0, 0.095],
      ...brassOpts,
      spatial: { allowOverlap: true },
    })
  );

  return g;
}

function buildDoubleDoor(H, darkWoodOpts, brassOpts, name = 'DoorDouble') {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };
  const w = 1.4;
  const h = 2.22;

  // 外枠
  g.add(
    H.box({
      name: `${name}_FrameTop`,
      width: w + 0.16,
      height: 0.1,
      depth: 0.095,
      position: [0, h, 0.0475],
      color: 0xcfc4ac,
      roughness: 0.58,
      spatial: { allowOverlap: true },
    })
  );
  for (const sx of [-1, 1]) {
    g.add(
      H.box({
        name: `${name}_FrameSide_${sx > 0 ? 'R' : 'L'}`,
        width: 0.08,
        height: h + 0.02,
        depth: 0.095,
        position: [sx * (w * 0.5 + 0.04), 0, 0.0475],
        color: 0xcfc4ac,
        roughness: 0.58,
        spatial: { allowOverlap: true },
      })
    );
  }

  // 両開き扉本体
  for (const sx of [-1, 1]) {
    const side = sx > 0 ? 'R' : 'L';
    const leafW = w * 0.5 - 0.01;
    const cx = sx * (leafW * 0.5 + 0.005);
    g.add(
      H.box({
        name: `${name}_Leaf_${side}`,
        width: leafW,
        height: h,
        depth: 0.058,
        position: [cx, 0, 0.032],
        ...darkWoodOpts,
        spatial: { allowOverlap: true },
      })
    );
    // 装飾パネル2段
    for (const [py, ph] of [
      [0.24, 0.62],
      [1.04, 0.94],
    ]) {
      g.add(
        H.box({
          name: `${name}_Inset_${side}_${py}`,
          width: leafW - 0.18,
          height: ph,
          depth: 0.016,
          position: [cx, py, 0.064],
          color: 0x4d311f,
          roughness: 0.55,
          spatial: { allowOverlap: true },
        })
      );
    }
    // 真鍮ハンドル
    g.add(
      H.cylinder({
        name: `${name}_Knob_${side}`,
        radius: 0.022,
        height: 0.06,
        anchor: 'center',
        rotation: [Math.PI * 0.5, 0, 0],
        position: [sx * 0.07, 1.0, 0.088],
        ...brassOpts,
        spatial: { allowOverlap: true },
      })
    );
  }
  return g;
}

function buildSingleDoor(H, doorOpts, brassOpts, name = 'DoorSingle') {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };
  const w = 0.98;
  const h = 2.18;

  g.add(
    H.box({
      name: `${name}_FrameTop`,
      width: w + 0.14,
      height: 0.09,
      depth: 0.09,
      position: [0, h, 0.045],
      color: 0xcfc4ac,
      roughness: 0.58,
      spatial: { allowOverlap: true },
    })
  );
  for (const sx of [-1, 1]) {
    g.add(
      H.box({
        name: `${name}_FrameSide_${sx > 0 ? 'R' : 'L'}`,
        width: 0.07,
        height: h,
        depth: 0.09,
        position: [sx * (w * 0.5 + 0.035), 0, 0.045],
        color: 0xcfc4ac,
        roughness: 0.58,
        spatial: { allowOverlap: true },
      })
    );
  }

  g.add(
    H.box({
      name: `${name}_Leaf`,
      width: w,
      height: h,
      depth: 0.055,
      position: [0, 0, 0.03],
      ...doorOpts,
      spatial: { allowOverlap: true },
    })
  );
  for (const [py, ph] of [
    [0.24, 0.58],
    [1.02, 0.92],
  ]) {
    g.add(
      H.box({
        name: `${name}_Panel_${py}`,
        width: w - 0.22,
        height: ph,
        depth: 0.016,
        position: [0, py, 0.06],
        color: doorOpts.panelColor || 0xc6baa3,
        roughness: 0.6,
        spatial: { allowOverlap: true },
      })
    );
  }
  g.add(
    H.sphere({
      name: `${name}_Knob`,
      radius: 0.025,
      position: [0.34, 0.96, 0.088],
      ...brassOpts,
      spatial: { allowOverlap: true },
    })
  );
  return g;
}

/**
 * 西階段室の180°折り返し木製階段（16段: 8+8）
 */
function buildWestStaircase(H, stairDef, woodOpts, darkWoodOpts) {
  const g = H.group('StaircaseWestStairwell');
  g.userData.spatial = { ignoreInternalOverlap: true };

  const riser = stairDef.riserHeight ?? 0.165;
  const tread = stairDef.treadDepth ?? 0.28;
  const flightW = stairDef.flightWidth ?? 1.15;
  const lowerN = stairDef.lowerFlightSteps ?? 8;
  const upperN = stairDef.upperFlightSteps ?? 8;
  const midY = riser * lowerN; // 1.32
  const topY = midY + riser * upperN; // 2.64

  // 下段8段（西側 X: -6.88..-5.73, Z: +2.24 から北 -Z へ上昇）
  const lowerCenterX = -6.88 + flightW * 0.5;
  const lowerStartZ = 2.24;
  for (let i = 0; i < lowerN; i++) {
    const h = (i + 1) * riser;
    const cz = lowerStartZ - (i + 0.5) * tread;
    const treadShade = i % 2 === 0 ? 0x6f482b : 0x5c3a22;
    g.add(
      H.box({
        name: `StairLower_Step_${i}`,
        width: flightW,
        height: h - 0.025,
        depth: tread + 0.01,
        position: [lowerCenterX, 0, cz],
        color: 0x4c301c,
        roughness: 0.58,
        blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.002 },
      })
    );
    // 踏板（段差が上からくっきり見える濃淡＋段鼻）
    g.add(
      H.box({
        name: `StairLower_Tread_${i}`,
        width: flightW + 0.01,
        height: 0.028,
        depth: tread + 0.022,
        position: [lowerCenterX, h - 0.028, cz],
        color: treadShade,
        roughness: 0.48,
      })
    );
    g.add(
      H.box({
        name: `StairLower_Nose_${i}`,
        width: flightW + 0.012,
        height: 0.03,
        depth: 0.026,
        position: [lowerCenterX, h - 0.028, cz + tread * 0.5],
        color: 0x3b2415,
        roughness: 0.45,
      })
    );
  }

  // 北側中踊り場（Y=1.32）
  g.add(
    H.box({
      name: 'StairMidLanding',
      width: 2.48,
      height: midY,
      depth: 1.06,
      position: [-5.64, 0, -0.53],
      color: 0x634026,
      roughness: 0.52,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );

  // 上段8段（東側 X: -5.58..-4.43, Z: 0.0 から南 +Z へ上昇）
  const upperCenterX = -5.58 + flightW * 0.5;
  for (let i = 0; i < upperN; i++) {
    const h = midY + (i + 1) * riser;
    const cz = (i + 0.5) * tread;
    const treadShade = i % 2 === 0 ? 0x6f482b : 0x5c3a22;
    g.add(
      H.box({
        name: `StairUpper_Step_${i}`,
        width: flightW,
        height: h - 0.025,
        depth: tread + 0.01,
        position: [upperCenterX, 0, cz],
        color: 0x4c301c,
        roughness: 0.58,
        blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.002 },
      })
    );
    g.add(
      H.box({
        name: `StairUpper_Tread_${i}`,
        width: flightW + 0.01,
        height: 0.028,
        depth: tread + 0.022,
        position: [upperCenterX, h - 0.028, cz],
        color: treadShade,
        roughness: 0.48,
      })
    );
    g.add(
      H.box({
        name: `StairUpper_Nose_${i}`,
        width: flightW + 0.012,
        height: 0.03,
        depth: 0.026,
        position: [upperCenterX, h - 0.028, cz - tread * 0.5],
        color: 0x3b2415,
        roughness: 0.45,
      })
    );
  }

  // 南側2F踊り場（Y=2.64、door_west_2f 側へ連絡）
  g.add(
    H.box({
      name: 'StairTopLanding',
      width: 1.24,
      height: topY,
      depth: 1.02,
      position: [-4.96, 0, 2.75],
      color: 0x634026,
      roughness: 0.52,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    })
  );

  // 中央吹抜けの手すり＆親柱（topdown.jpg の特徴的な折り返し手すり）
  const addSlopedRail = (name, p0, p1) => {
    const v0 = new THREE.Vector3(...p0);
    const v1 = new THREE.Vector3(...p1);
    const len = v0.distanceTo(v1);
    const mid = v0.clone().lerp(v1, 0.5);
    const rail = H.box({
      name,
      width: 0.09,
      height: 0.07,
      depth: len,
      anchor: 'center',
      ...darkWoodOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.003 },
    });
    rail.position.copy(mid);
    rail.lookAt(v1);
    g.add(rail);

    const steps = 6;
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const top = v0.clone().lerp(v1, t);
      const bal = buildBaluster(H, darkWoodOpts, 0.78, `${name}_Bal_${i}`);
      bal.position.set(top.x, top.y - 0.8, top.z);
      g.add(bal);
    }
  };

  addSlopedRail('StairRail_Lower', [-5.74, 0.92, 2.15], [-5.74, midY + 0.85, 0.05]);
  addSlopedRail('StairRail_Upper', [-5.56, midY + 0.85, 0.05], [-5.56, topY + 0.85, 2.22]);

  const p1 = buildNewelPost(H, darkWoodOpts, 1.02, 0.13, 'StairNewel_LowerStart');
  p1.position.set(-5.74, 0.0, 2.22);
  g.add(p1);
  const p2 = buildNewelPost(H, darkWoodOpts, 0.96, 0.12, 'StairNewel_MidW');
  p2.position.set(-5.74, midY, 0.0);
  g.add(p2);
  const p3 = buildNewelPost(H, darkWoodOpts, 0.96, 0.12, 'StairNewel_MidE');
  p3.position.set(-5.56, midY, 0.0);
  g.add(p3);
  const p4 = buildNewelPost(H, darkWoodOpts, 0.94, 0.13, 'StairNewel_Top');
  p4.position.set(-5.56, topY, 2.26);
  g.add(p4);

  // 2F踊り場南端の手すりスパン
  g.add(
    buildRailingSpan(
      H,
      [-5.56, topY, 2.26],
      [-5.56, topY, 3.22],
      topY,
      0.86,
      0.16,
      darkWoodOpts,
      'StairTopLanding_Rail'
    )
  );

  H.groundTo(g, 0);
  return g;
}

/**
 * 部屋シェル一式（床・壁・モールディング・2Fバルコニー・階段・ドア・格天井）を構築
 */
export function buildRoomShell(layout, params, H) {
  const shell = H.group('RoomShellGroup');
  shell.userData.spatial = { ignoreInternalOverlap: true };

  const salon = layout.room.salon;
  const sw = layout.room.stairwell;
  const bal = layout.room.balcony;
  const b = salon.bounds;
  const wt = salon.wallThickness ?? 0.28;
  const ceilH = salon.ceilingHeight ?? 5.4;

  const woodTex = createWoodFloorTexture(H);
  woodTex.repeat.set(3.2, 2.6);
  const wallTex = createCreamWallTexture(H);
  wallTex.repeat.set(2, 1);
  const paintTex = createPaintingTexture(H);

  const floorMatOpts = {
    map: woodTex,
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.06,
  };
  const wallMatOpts = {
    map: wallTex,
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  };
  const creamTrimOpts = {
    color: 0xe3dac4,
    roughness: 0.72,
    metalness: 0.03,
  };
  const goldAccentOpts = {
    color: 0xc29a48,
    roughness: 0.34,
    metalness: 0.78,
  };
  const darkWoodOpts = {
    color: 0x5c3c24,
    roughness: 0.46,
    metalness: 0.08,
  };
  const stairWoodOpts = {
    color: 0x6f4a2d,
    roughness: 0.52,
    metalness: 0.06,
  };
  const brassOpts = {
    color: 0xd4ac54,
    roughness: 0.28,
    metalness: 0.85,
  };

  // === 1. 床（厚み0.002m, anchor: bottom, allowOverlap: true） ===
  shell.add(
    H.box({
      name: 'SalonFloor',
      width: salon.width,
      height: 0.002,
      depth: salon.depth,
      position: [0, 0, 0],
      ...floorMatOpts,
      spatial: { allowOverlap: true },
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0 },
    })
  );
  shell.add(
    H.box({
      name: 'StairwellFloor',
      width: sw.width,
      height: 0.002,
      depth: sw.depth,
      position: [(sw.bounds.minX + sw.bounds.maxX) * 0.5, 0, (sw.bounds.minZ + sw.bounds.maxZ) * 0.5],
      ...floorMatOpts,
      spatial: { allowOverlap: true },
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0 },
    })
  );

  // === 2. 構造壁（内法境界面から外側へ厚み0.28m） ===
  // 北壁
  shell.add(
    H.box({
      name: 'WallNorth',
      width: salon.width + wt * 2,
      height: ceilH,
      depth: wt,
      position: [0, 0, b.minZ - wt * 0.5],
      ...wallMatOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'plastic', bevelWidth: 0.002 },
    })
  );
  const northMold = buildWallMoldingPanel(H, salon.width, ceilH, 5, {
    creamTrimOpts,
    goldAccentOpts,
    allowSkipBays: [0], // NWアーチ扉
    namePrefix: 'MoldNorth',
  });
  northMold.position.set(0, 0, b.minZ);
  shell.add(northMold);

  // 西壁（サロン西壁＋2Fバルコニー西端壁を一体連続）
  const balDepth = bal.depth;
  const fullSideLen = salon.depth + balDepth;
  const fullSideCenterZ = (b.minZ + bal.bounds.maxZ) * 0.5;
  shell.add(
    H.box({
      name: 'WallWest',
      width: wt,
      height: ceilH,
      depth: fullSideLen,
      position: [b.minX - wt * 0.5, 0, fullSideCenterZ],
      ...wallMatOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'plastic', bevelWidth: 0.002 },
    })
  );
  const westMold = buildWallMoldingPanel(H, salon.depth, ceilH, 4, {
    creamTrimOpts,
    goldAccentOpts,
    namePrefix: 'MoldWest',
  });
  westMold.position.set(b.minX, 0, 0);
  westMold.rotation.y = Math.PI * 0.5;
  shell.add(westMold);

  // 東壁
  shell.add(
    H.box({
      name: 'WallEast',
      width: wt,
      height: ceilH,
      depth: fullSideLen,
      position: [b.maxX + wt * 0.5, 0, fullSideCenterZ],
      ...wallMatOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'plastic', bevelWidth: 0.002 },
    })
  );
  const eastMold = buildWallMoldingPanel(H, salon.depth, ceilH, 4, {
    creamTrimOpts,
    goldAccentOpts,
    allowSkipBays: [0], // NE両開き扉
    namePrefix: 'MoldEast',
  });
  eastMold.position.set(b.maxX, 0, 0);
  eastMold.rotation.y = -Math.PI * 0.5;
  shell.add(eastMold);

  // 西階段室外壁3面
  const swB = sw.bounds;
  shell.add(
    H.box({
      name: 'StairwellWallNorth',
      width: sw.width + wt,
      height: ceilH,
      depth: wt,
      position: [(swB.minX + swB.maxX) * 0.5 - wt * 0.5, 0, swB.minZ - wt * 0.5],
      ...wallMatOpts,
    })
  );
  shell.add(
    H.box({
      name: 'StairwellWallWest',
      width: wt,
      height: ceilH,
      depth: sw.depth + wt * 2,
      position: [swB.minX - wt * 0.5, 0, (swB.minZ + swB.maxZ) * 0.5],
      ...wallMatOpts,
    })
  );
  shell.add(
    H.box({
      name: 'StairwellWallSouth',
      width: sw.width + wt,
      height: ceilH,
      depth: wt,
      position: [(swB.minX + swB.maxX) * 0.5 - wt * 0.5, 0, swB.maxZ + wt * 0.5],
      ...wallMatOpts,
    })
  );

  // === 3. 南1F壁・南2F奥壁・窓カーテン（cutawaySouthWall で切替） ===
  const southWallGroup = H.group('SouthWallGroup');
  southWallGroup.userData.spatial = { ignoreInternalOverlap: true };
  southWallGroup.visible = !params.cutawaySouthWall;

  // 1F南壁（天井裏ではなくバルコニー下端 soffitY まで）
  southWallGroup.add(
    H.box({
      name: 'WallSouth1F',
      width: salon.width,
      height: bal.soffitY,
      depth: wt,
      position: [0, 0, b.maxZ + wt * 0.5],
      ...wallMatOpts,
    })
  );
  const south1FMold = buildWallMoldingPanel(H, salon.width, bal.soffitY, 3, {
    creamTrimOpts,
    allowSkipBays: [0, 2],
    namePrefix: 'MoldSouth1F',
  });
  south1FMold.position.set(0, 0, b.maxZ);
  south1FMold.rotation.y = Math.PI;
  southWallGroup.add(south1FMold);

  // 1F南壁中央の額縁絵画
  southWallGroup.add(
    H.box({
      name: 'SouthWallPaintingFrame',
      width: 1.48,
      height: 0.92,
      depth: 0.04,
      position: [0, 1.12, b.maxZ - 0.02],
      ...goldAccentOpts,
      spatial: { allowOverlap: true },
    })
  );
  southWallGroup.add(
    H.box({
      name: 'SouthWallPaintingCanvas',
      width: 1.32,
      height: 0.76,
      depth: 0.02,
      position: [0, 1.2, b.maxZ - 0.036],
      map: paintTex,
      color: 0xffffff,
      roughness: 0.72,
      spatial: { allowOverlap: true },
    })
  );

  // 2Fギャラリー奥壁（Z: 4.70..4.98, Y: 2.64..5.40）
  const south2FH = ceilH - bal.floorY;
  southWallGroup.add(
    H.box({
      name: 'WallSouth2F',
      width: salon.width + wt * 2,
      height: south2FH,
      depth: wt,
      position: [0, bal.floorY, bal.bounds.maxZ + wt * 0.5],
      ...wallMatOpts,
    })
  );

  // 2F中央の夜空窓＆両脇ドレープカーテン（farside.jpg 準拠）
  southWallGroup.add(
    H.box({
      name: 'South2FWindowFrame',
      width: 1.62,
      height: 2.25,
      depth: 0.08,
      position: [0, bal.floorY + 0.15, bal.bounds.maxZ - 0.02],
      ...creamTrimOpts,
      spatial: { allowOverlap: true },
    })
  );
  southWallGroup.add(
    H.box({
      name: 'South2FWindowNightSky',
      width: 1.4,
      height: 2.02,
      depth: 0.03,
      position: [0, bal.floorY + 0.25, bal.bounds.maxZ - 0.035],
      color: 0x162238,
      emissive: 0x1c2e4a,
      emissiveIntensity: 0.65,
      roughness: 0.2,
      metalness: 0.25,
      spatial: { allowOverlap: true },
    })
  );
  // 窓格子
  southWallGroup.add(
    H.box({
      name: 'South2FWindowMullionV',
      width: 0.045,
      height: 2.02,
      depth: 0.045,
      position: [0, bal.floorY + 0.25, bal.bounds.maxZ - 0.05],
      ...creamTrimOpts,
      spatial: { allowOverlap: true },
    })
  );
  southWallGroup.add(
    H.box({
      name: 'South2FWindowMullionH',
      width: 1.4,
      height: 0.045,
      depth: 0.045,
      position: [0, bal.floorY + 1.24, bal.bounds.maxZ - 0.05],
      ...creamTrimOpts,
      spatial: { allowOverlap: true },
    })
  );
  // 両脇カーテン
  for (const sx of [-1, 1]) {
    southWallGroup.add(
      H.cylinder({
        name: `South2FCurtain_${sx > 0 ? 'R' : 'L'}`,
        radiusTop: 0.18,
        radiusBottom: 0.24,
        height: 2.48,
        position: [sx * 0.78, bal.floorY + 0.04, bal.bounds.maxZ - 0.14],
        scale: [1.0, 1.0, 0.55],
        color: 0x7b4c42,
        roughness: 0.88,
        spatial: { allowOverlap: true },
        blender: { style: 'pbr', category: 'organic', material: 'fabric', subdiv: 1 },
      })
    );
  }

  shell.add(southWallGroup);

  // === 4. 2階バルコニー床スラブ・降り階段・手すり ===
  const balconyGroup = H.group('BalconyGroup');
  balconyGroup.userData.spatial = { ignoreInternalOverlap: true };

  const [openMinX, openMaxX] = bal.railing.stairOpeningXRange;
  const openBackZ = 4.15;
  const slabH = bal.slabThickness;
  const slabY = bal.soffitY;

  // 西スラブ
  const wSlabW = openMinX - b.minX;
  balconyGroup.add(
    H.box({
      name: 'BalconySlabWest',
      width: wSlabW,
      height: slabH,
      depth: balDepth,
      position: [b.minX + wSlabW * 0.5, slabY, b.maxZ + balDepth * 0.5],
      ...floorMatOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.002 },
    })
  );
  // 階段奥ブリッジ
  const brW = openMaxX - openMinX;
  const brD = bal.bounds.maxZ - openBackZ;
  balconyGroup.add(
    H.box({
      name: 'BalconySlabBridge',
      width: brW,
      height: slabH,
      depth: brD,
      position: [(openMinX + openMaxX) * 0.5, slabY, openBackZ + brD * 0.5],
      ...floorMatOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.002 },
    })
  );
  // 東スラブ
  const eSlabW = b.maxX - openMaxX;
  balconyGroup.add(
    H.box({
      name: 'BalconySlabEast',
      width: eSlabW,
      height: slabH,
      depth: balDepth,
      position: [openMaxX + eSlabW * 0.5, slabY, b.maxZ + balDepth * 0.5],
      ...floorMatOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.002 },
    })
  );

  // バルコニー前端化粧梁（ウォルナット幕板）
  balconyGroup.add(
    H.box({
      name: 'BalconyFascia',
      width: salon.width,
      height: slabH + 0.03,
      depth: 0.06,
      position: [0, slabY - 0.02, b.maxZ - 0.02],
      ...darkWoodOpts,
      spatial: { allowOverlap: true },
    })
  );

  // diagonal.jpg で手前に見える階段開口部の降りステップ5段
  const stepCount = 5;
  for (let i = 0; i < stepCount; i++) {
    const sy = 2.48 - i * 0.165;
    const sz = 4.02 - i * 0.2;
    balconyGroup.add(
      H.box({
        name: `BalconyOpeningStep_${i}`,
        width: brW - 0.06,
        height: 0.06,
        depth: 0.24,
        position: [(openMinX + openMaxX) * 0.5, sy - 0.06, sz],
        ...stairWoodOpts,
      })
    );
  }

  // 手すりスパン3区間（layout.json 駆動）
  const railH = bal.railing.height;
  const balSpacing = bal.railing.balusterSpacing ?? 0.14;
  for (const seg of bal.railing.segments) {
    balconyGroup.add(
      buildRailingSpan(H, seg.from, seg.to, bal.floorY, railH, balSpacing, darkWoodOpts, seg.id)
    );
  }

  // 親柱（newel posts）
  const postCoords = [
    ['Newel_SW', [-4.12, bal.floorY, 3.3]],
    ['Newel_MidFront', [0.6, bal.floorY, 3.3]],
    ['Newel_MidReturn', [0.6, bal.floorY, 4.15]],
    ['Newel_EastOpen', [1.65, bal.floorY, 3.3]],
    ['Newel_SE', [4.12, bal.floorY, 3.3]],
  ];
  for (const [pName, pos] of postCoords) {
    const np = buildNewelPost(H, darkWoodOpts, railH + 0.08, bal.railing.newelPostWidth ?? 0.14, pName);
    np.position.set(pos[0], pos[1], pos[2]);
    balconyGroup.add(np);
  }

  shell.add(balconyGroup);

  // === 5. 西階段室の180°折り返し階段（16段） ===
  shell.add(buildWestStaircase(H, sw.stairStructure, stairWoodOpts, darkWoodOpts));

  // === 6. ドア配置（layout.placements の door_* を自動配置） ===
  const doorsGroup = H.group('DoorsGroup');
  doorsGroup.userData.spatial = { ignoreInternalOverlap: true };

  for (const pl of layout.placements) {
    if (!pl.type.startsWith('door_')) continue;
    let doorObj = null;
    if (pl.type === 'door_arched') {
      doorObj = buildArchedDoor(H, creamTrimOpts, brassOpts, pl.id);
    } else if (pl.type === 'door_double') {
      doorObj = buildDoubleDoor(H, darkWoodOpts, brassOpts, pl.id);
    } else if (pl.type === 'door_single') {
      const isWestWhite = pl.id === 'door_west_2f';
      const doorOpts = isWestWhite
        ? { color: 0xd9d0bd, roughness: 0.65, panelColor: 0xc8beaa }
        : { color: 0x5f3e26, roughness: 0.48, panelColor: 0x4b2f1c };
      doorObj = buildSingleDoor(H, doorOpts, brassOpts, pl.id);
    }
    if (!doorObj) continue;

    // 1F南ドアは cutawaySouthWall に連動させる
    const isSouthDoor = pl.id.startsWith('door_south_');
    if (isSouthDoor && params.cutawaySouthWall) {
      doorObj.visible = false;
    }

    doorObj.position.set(pl.pos[0], pl.pos[1], pl.pos[2]);
    doorObj.rotation.y = pl.rotY || 0;
    if (Array.isArray(pl.scale)) {
      doorObj.scale.set(pl.scale[0], pl.scale[1], pl.scale[2]);
    }
    if (pl.grounded) {
      H.groundTo(doorObj, 0);
    }
    doorsGroup.add(doorObj);
  }
  shell.add(doorsGroup);

  // === 7. 格天井（hideCeiling で切替） ===
  const ceilGroup = H.group('CeilingGroup');
  ceilGroup.userData.spatial = { ignoreInternalOverlap: true };
  ceilGroup.visible = !params.hideCeiling;

  // 天井スラブ
  const fullCeilDepth = salon.depth + balDepth;
  const fullCeilCenterZ = (b.minZ + bal.bounds.maxZ) * 0.5;
  ceilGroup.add(
    H.box({
      name: 'CeilingSlab',
      width: salon.width + wt * 2,
      height: 0.14,
      depth: fullCeilDepth + wt * 2,
      position: [0, ceilH, fullCeilCenterZ],
      color: 0xdcd2bc,
      roughness: 0.85,
    })
  );
  // 階段室天井
  ceilGroup.add(
    H.box({
      name: 'StairwellCeiling',
      width: sw.width + wt,
      height: 0.14,
      depth: sw.depth + wt * 2,
      position: [(swB.minX + swB.maxX) * 0.5 - wt * 0.5, ceilH, (swB.minZ + swB.maxZ) * 0.5],
      color: 0xdcd2bc,
      roughness: 0.85,
    })
  );

  // 格子梁（X方向 / Z方向）
  for (const bz of [-3.2, -1.6, 0.0, 1.6, 3.2]) {
    ceilGroup.add(
      H.box({
        name: `CeilingBeamX_${bz}`,
        width: salon.width,
        height: 0.14,
        depth: 0.22,
        position: [0, ceilH - 0.14, bz],
        ...creamTrimOpts,
        spatial: { allowOverlap: true },
      })
    );
  }
  for (const bx of [-4.08, -2.04, 0.0, 2.04, 4.08]) {
    ceilGroup.add(
      H.box({
        name: `CeilingBeamZ_${bx}`,
        width: 0.22,
        height: 0.14,
        depth: salon.depth,
        position: [bx, ceilH - 0.14, 0],
        ...creamTrimOpts,
        spatial: { allowOverlap: true },
      })
    );
  }

  // 中央円形メダリオン（シャンデリア座）
  const [mx, my, mz] = layout.room.wallPanels.ceilingMedallionPos;
  ceilGroup.add(
    H.cylinder({
      name: 'CeilingMedallionOuter',
      radius: 0.72,
      height: 0.055,
      radialSegments: 32,
      position: [mx, my - 0.055, mz],
      ...creamTrimOpts,
      spatial: { allowOverlap: true },
    })
  );
  ceilGroup.add(
    H.cylinder({
      name: 'CeilingMedallionInner',
      radius: 0.36,
      height: 0.09,
      radialSegments: 24,
      position: [mx, my - 0.09, mz],
      color: 0xe8e0cb,
      roughness: 0.68,
      spatial: { allowOverlap: true },
    })
  );

  shell.add(ceilGroup);

  return shell;
}
