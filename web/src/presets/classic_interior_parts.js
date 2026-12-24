import * as THREE from 'three';

/**
 * 再利用プリセット: クラシック建築・家具共通パーツ群
 * 洋館・室内・アンティーク家具シーンで即流用できる手すり・親柱・猫脚・壁モールディング・貝殻彫刻を提供する。
 * すべてのメッシュに JSON シリアライズ安全な userData.blender / userData.spatial を設定済み。
 */

const DEFAULT_WOOD_OPTS = {
  color: 0x5c3c24,
  roughness: 0.46,
  metalness: 0.08,
};

const DEFAULT_TRIM_OPTS = {
  color: 0xe3dac4,
  roughness: 0.72,
  metalness: 0.03,
};

/**
 * ろくろ挽き木製手すり子（baluster）を生成する
 */
export function createBaluster(H, opts = {}) {
  const height = opts.height ?? 0.74;
  const name = opts.name || 'Baluster';
  const matOpts = { ...DEFAULT_WOOD_OPTS, ...(opts.materialOpts || {}) };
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
    segments: opts.segments ?? 12,
    anchor: 'bottom',
    ...matOpts,
    blender: {
      style: 'pbr',
      category: 'hard_surface',
      material: 'wood',
      subdiv: 0,
      outlineWidth: 0.002,
    },
  });
}

/**
 * 木球フィニアル付の親柱（newel post）グループを生成する
 */
export function createNewelPost(H, opts = {}) {
  const height = opts.height ?? 0.94;
  const width = opts.width ?? 0.14;
  const name = opts.name || 'NewelPost';
  const matOpts = { ...DEFAULT_WOOD_OPTS, ...(opts.materialOpts || {}) };

  const g = H.group(name, {
    spatial: { ignoreInternalOverlap: true },
  });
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
      height: Math.max(0.2, height - 0.24),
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
 * 2点間（from -> to）を結ぶ水平手すりスパン（下レール・上笠木・等間隔手すり子）を生成する
 */
export function createRailingSpan(H, from, to, opts = {}) {
  const baseY = opts.baseY ?? from[1] ?? 0;
  const railHeight = opts.railHeight ?? 0.86;
  const spacing = opts.spacing ?? 0.14;
  const name = opts.name || 'RailingSpan';
  const matOpts = { ...DEFAULT_WOOD_OPTS, ...(opts.materialOpts || {}) };

  const dx = to[0] - from[0];
  const dz = to[2] - from[2];
  const len = Math.hypot(dx, dz);
  const angle = Math.atan2(dx, dz);

  const g = H.group(name, {
    position: [(from[0] + to[0]) * 0.5, baseY, (from[2] + to[2]) * 0.5],
    rotation: [0, angle, 0],
    spatial: { ignoreInternalOverlap: true },
  });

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
  g.add(
    H.box({
      name: `${name}_TopRail`,
      width: 0.11,
      height: 0.075,
      depth: len,
      position: [0, railHeight - 0.075, 0],
      ...matOpts,
      blender: { style: 'pbr', category: 'hard_surface', material: 'wood', bevelWidth: 0.004 },
    })
  );

  const balH = Math.max(0.1, railHeight - 0.135);
  const usable = Math.max(0.2, len - 0.24);
  const count = Math.max(2, Math.round(usable / spacing));
  for (let i = 0; i <= count; i++) {
    const z = -usable * 0.5 + (i / count) * usable;
    const b = createBaluster(H, {
      name: `${name}_Bal_${i}`,
      height: balH,
      materialOpts: matOpts,
    });
    b.position.set(0, 0.06, z);
    g.add(b);
  }
  return g;
}

/**
 * クラシック家具共通の猫脚（Cabriole leg / 回転体簡易版）を生成する
 */
export function createCabrioleLeg(H, opts = {}) {
  const height = opts.height ?? 0.2;
  const name = opts.name || 'CabrioleLeg';
  const matOpts = {
    color: 0x6b4527,
    roughness: 0.45,
    metalness: 0.06,
    ...(opts.materialOpts || {}),
  };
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
    segments: opts.segments ?? 12,
    anchor: 'bottom',
    ...matOpts,
    blender: { style: 'pbr', category: 'organic', material: 'wood', subdiv: 0 },
  });
}

/**
 * 壁1面の装飾モールディング群（巾木・腰見切り・額縁パネル枠・フリーズ＆コーニス）
 * 薄肉装飾パーツには allowOverlap: true を付与して壁密着家具・額縁との誤検知を防止する。
 */
export function createWallMoldingBay(H, opts = {}) {
  const wallLength = opts.wallLength ?? 4.0;
  const height = opts.height ?? 5.4;
  const bays = Math.max(1, opts.bays ?? 3);
  const skipBays = Array.isArray(opts.skipBays) ? opts.skipBays : [];
  const namePrefix = opts.namePrefix || 'WallMold';
  const trimOpts = { ...DEFAULT_TRIM_OPTS, ...(opts.trimOpts || {}) };
  const goldAccentOpts = opts.goldAccentOpts || null;

  const g = H.group(`${namePrefix}_Group`, {
    spatial: { ignoreInternalOverlap: true },
  });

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

  addBar(`${namePrefix}_Baseboard`, wallLength, 0.18, 0.025, 0, 0, 0.0125, trimOpts);
  addBar(`${namePrefix}_DadoRail`, wallLength, 0.065, 0.032, 0, 0.92, 0.016, trimOpts);

  if (height > 4.2) {
    addBar(`${namePrefix}_FriezeLine`, wallLength, 0.06, 0.032, 0, 4.55, 0.016, trimOpts);
    addBar(`${namePrefix}_CorniceMid`, wallLength, 0.11, 0.06, 0, 5.14, 0.03, trimOpts);
    addBar(`${namePrefix}_CorniceTop`, wallLength, 0.15, 0.11, 0, 5.25, 0.055, trimOpts);
  }

  const bayW = wallLength / bays;
  const frameT = 0.038;
  const frameD = 0.018;
  const addFrameRect = (id, cx, y0, y1, fw) => {
    const fh = y1 - y0;
    if (fh <= 0.1 || fw <= 0.1) return;
    addBar(`${id}_Top`, fw, frameT, frameD, cx, y1 - frameT, frameD * 0.5, trimOpts);
    addBar(`${id}_Bot`, fw, frameT, frameD, cx, y0, frameD * 0.5, trimOpts);
    addBar(`${id}_L`, frameT, fh, frameD, cx - fw * 0.5 + frameT * 0.5, y0, frameD * 0.5, trimOpts);
    addBar(`${id}_R`, frameT, fh, frameD, cx + fw * 0.5 - frameT * 0.5, y0, frameD * 0.5, trimOpts);
  };

  for (let i = 0; i < bays; i++) {
    if (skipBays.includes(i)) continue;
    const cx = -wallLength * 0.5 + (i + 0.5) * bayW;
    const fw = Math.max(0.3, bayW - 0.24);
    addFrameRect(`${namePrefix}_DadoFrame_${i}`, cx, 0.26, 0.84, fw);
    if (height > 2.8) {
      const topY = Math.min(height - 0.22, 4.44);
      addFrameRect(`${namePrefix}_UpperFrame_${i}`, cx, 1.08, topY, fw);
      if (goldAccentOpts) {
        addBar(`${namePrefix}_Crest_${i}`, 0.18, 0.06, 0.018, cx, topY - 0.11, 0.012, goldAccentOpts);
      }
    }
  }

  return g;
}

/**
 * H.orientedTube による 3D S字カブリオール猫脚を生成する（PBR・法線安定・負スケール非使用）
 */
export function createSculptedCabrioleLeg(H, opts = {}) {
  const name = opts.name || 'SculptedCabrioleLeg';
  const points = opts.points || [
    [0.54, 0.0, 0.28],
    [0.53, 0.055, 0.265],
    [0.505, 0.16, 0.26],
    [0.545, 0.275, 0.305],
    [0.565, 0.355, 0.315],
    [0.515, 0.425, 0.285],
  ];
  const radii = opts.radii || [0.021, 0.016, 0.017, 0.029, 0.036, 0.033];
  const matOpts = {
    color: 0x6b4527,
    roughness: 0.4,
    metalness: 0.06,
    ...(opts.materialOpts || {}),
  };
  const leg = H.orientedTube({
    name,
    points,
    segments: opts.segments ?? 24,
    radialSegments: opts.radialSegments ?? 14,
    radiiX: radii,
    radiiY: radii,
    upFn: (_v, _c, t) =>
      Math.abs(t.z) < 0.85 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(1, 0, 0),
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

  if (!opts.withScrollFoot) {
    return leg;
  }

  const g = H.group(`${name}_Group`, {
    spatial: { ignoreInternalOverlap: true },
  });
  g.add(leg);
  const footPt = points[0];
  const footRadius = opts.footRadius ?? radii[0] * 1.1;
  g.add(
    H.sphere({
      name: `${name}_Foot`,
      radius: footRadius,
      scale: [1.0, 0.68, 1.16],
      position: [footPt[0], footPt[1], footPt[2]],
      ...matOpts,
      blender: {
        style: 'pbr',
        category: 'organic',
        material: matOpts.map ? 'custom' : 'wood',
        subdiv: 1,
      },
    })
  );
  return g;
}

/**
 * 放射リブ付ホタテ貝殻（ファンシェル）＋左右対称アカンサス葉スクロール（H.mirrorX）
 * ソファ中央クレスト・暖炉カルトゥーシュ・金縁鏡冠飾りに共通で再利用できる。
 */
export function createShellFanCrest(H, opts = {}) {
  const name = opts.name || 'ShellFanCrest';
  const scale = opts.scale ?? 1.0;
  const ribCount = Math.max(3, opts.ribCount ?? 5);
  const baseMat = {
    color: 0x6b4527,
    roughness: 0.4,
    metalness: 0.06,
    ...(opts.baseMaterialOpts || {}),
  };
  const carvingMat = {
    color: 0x7b5230,
    roughness: 0.36,
    metalness: 0.1,
    ...(opts.carvingMaterialOpts || {}),
  };

  const g = H.group(name, {
    spatial: { ignoreInternalOverlap: true },
  });

  const shellShape = new THREE.Shape();
  shellShape.moveTo(-0.08, -0.02);
  shellShape.quadraticCurveTo(-0.1, 0.048, -0.055, 0.075);
  shellShape.quadraticCurveTo(0, 0.1, 0.055, 0.075);
  shellShape.quadraticCurveTo(0.1, 0.048, 0.08, -0.02);
  shellShape.quadraticCurveTo(0, -0.045, -0.08, -0.02);
  shellShape.closePath();

  const shellBase = H.extrude({
    name: `${name}_ShellBase`,
    shape: shellShape,
    depth: 0.036,
    bevelSize: 0.006,
    bevelThickness: 0.006,
    anchor: 'raw',
    position: [0, 0, -0.018],
    ...baseMat,
    blender: {
      style: 'pbr',
      category: 'hard_surface',
      material: baseMat.map ? 'custom' : 'wood',
      bevelWidth: 0.002,
    },
  });
  if (typeof H.normalizeShapeUV === 'function') {
    H.normalizeShapeUV(shellBase);
  }
  g.add(shellBase);

  const halfRibs = (ribCount - 1) * 0.5;
  for (let i = 0; i < ribCount; i++) {
    const offset = i - halfRibs;
    const ang = offset * 0.25;
    const len = 0.086 - Math.abs(offset) * 0.005;
    g.add(
      H.orientedTube({
        name: `${name}_Rib_${i}`,
        points: [
          [Math.sin(ang) * 0.012, -0.014, 0.014],
          [Math.sin(ang) * len * 0.6, -0.014 + Math.cos(ang) * len * 0.6, 0.034],
          [Math.sin(ang) * len, -0.014 + Math.cos(ang) * len, 0.018],
        ],
        segments: 7,
        radialSegments: 6,
        radii: [0.008, 0.012, 0.0085],
        upFn: () => new THREE.Vector3(0, 0, 1),
        ...carvingMat,
        blender: {
          style: 'pbr',
          category: 'organic',
          material: carvingMat.map ? 'custom' : 'wood',
          subdiv: 0,
        },
      })
    );
  }

  const scrollL = H.orientedTube({
    name: `${name}_Scroll_L`,
    points: [
      [0.068, 0.022, 0.01],
      [0.148, 0.04, 0.008],
      [0.23, 0.004, 0.0],
      [0.305, -0.035, -0.006],
    ],
    segments: 10,
    radialSegments: 7,
    radii: [0.022, 0.018, 0.014, 0.009],
    upFn: () => new THREE.Vector3(0, 0, 1),
    ...carvingMat,
    blender: {
      style: 'pbr',
      category: 'organic',
      material: carvingMat.map ? 'custom' : 'wood',
      subdiv: 1,
    },
  });
  g.add(scrollL);
  g.add(H.mirrorX(scrollL, { replaceFrom: '_L', replaceTo: '_R' }));

  if (scale !== 1.0) {
    g.scale.setScalar(scale);
  }
  return g;
}
