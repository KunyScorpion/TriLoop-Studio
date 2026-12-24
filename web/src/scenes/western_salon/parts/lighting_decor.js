import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * western_salon 照明・鏡・花束・観葉植物・卓上小物モジュール
 * - すべての曲線造形は H.lathe / H.orientedTube / H.extrude / カスタム閉曲面で構築
 * - 負スケール禁止（左右対称は H.mirrorX、放射対称は rotation.y）
 * - 繰り返し細部（クリスタル鎖・ドロップ・花弁・葉・茎）は mergeSafe でマテリアル単位結合し軽量化
 * - CanvasTexture 使用メッシュは userData.blender.material = 'custom' を明示
 * - ガラス・クリスタルは material: 'glass', outlineWidth: 0.0 で Toon アウトライン汚れを防止
 */

// ---------------------------------------------------------------------------
// 1. 共通ジオメトリユーティリティ（安全結合・葉ブレード・層状バラ花冠）
// ---------------------------------------------------------------------------

/**
 * 複数 BufferGeometry を安全に非インデックス化・属性統一して結合する
 */
function mergeSafe(geometries) {
  const valid = [];
  for (const raw of geometries) {
    if (!raw || !raw.attributes?.position || raw.attributes.position.count === 0) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) {
      g.computeVertexNormals();
    }
    const posCount = g.attributes.position.count;
    if (!g.attributes.uv) {
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posCount * 2), 2));
    }
    // 余剰属性（color / tangent 等）があれば削除して属性構成を揃える
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    valid.push(g);
  }
  if (valid.length === 0) return null;
  if (valid.length === 1) {
    const single = valid[0];
    single.computeBoundingBox();
    single.computeBoundingSphere();
    return single;
  }
  const merged = mergeGeometries(valid, false);
  for (const g of valid) g.dispose();
  if (!merged) {
    throw new Error('mergeSafe: ジオメトリ結合に失敗しました（属性不一致の可能性）。');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 結合用メッシュから transform を焼き込んだ BufferGeometry を抽出して破棄する
 */
function bakeMeshGeo(mesh, matrixOverride = null) {
  mesh.updateMatrix();
  const mat = matrixOverride || mesh.matrix;
  const g = mesh.geometry.clone();
  g.applyMatrix4(mat);
  mesh.geometry.dispose();
  if (mesh.material && mesh.material.dispose) mesh.material.dispose();
  return g;
}

/**
 * 行列適用済みジオメトリをクローンして生成
 */
function transformGeo(srcGeo, pos, rotEuler, scale) {
  const g = srcGeo.clone();
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion().setFromEuler(rotEuler || new THREE.Euler());
  const p = pos || new THREE.Vector3();
  const s =
    scale === undefined
      ? new THREE.Vector3(1, 1, 1)
      : typeof scale === 'number'
        ? new THREE.Vector3(scale, scale, scale)
        : scale;
  m.compose(p, q, s);
  g.applyMatrix4(m);
  return g;
}

/**
 * 結合済み BufferGeometry から Mesh を生成する
 */
function makeMergedMesh(geometry, opts = {}, blenderDefaults = {}) {
  if (!geometry) return null;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  const hasMap = Boolean(opts.map);
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color !== undefined ? opts.color : hasMap ? 0xffffff : 0xcbd5e1,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.55,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.05,
    map: opts.map || null,
    transparent: Boolean(opts.transparent || (opts.opacity !== undefined && opts.opacity < 1)),
    opacity: opts.opacity !== undefined ? opts.opacity : 1,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (opts.emissive !== undefined) {
    mat.emissive = new THREE.Color(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0.5;
  }
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = opts.name || 'merged_part';
  mesh.castShadow = opts.castShadow !== undefined ? opts.castShadow : true;
  mesh.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : true;
  mesh.userData.blender = {
    style: 'pbr',
    category: 'organic',
    material: opts.map ? 'custom' : 'plastic',
    bevelWidth: 0,
    subdiv: 0,
    outlineWidth: 0.0018,
    ...blenderDefaults,
    ...(opts.blender || {}),
  };
  if (opts.spatial) {
    mesh.userData.spatial = opts.spatial;
  }
  return mesh;
}

/**
 * 決定論的疑似乱数（再ビルド時の造形ブレ防止）
 */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * 先端が尖り中央に葉脈の厚み・反り・カップ窪みを持つ 3D 閉曲面リーフブレード
 * 負スケール・裏返りゼロ、表裏ともに正しい外向き法線
 * 基部 (0, 0, 0) から +Z 方向へ伸び、+Y が上面
 */
function createCurvedLeafGeometry({
  length = 0.22,
  width = 0.065,
  thickness = 0.0045,
  arch = 0.065,
  droop = 0.055,
  cup = 0.009,
  widthPower = 0.72,
  tipSharp = 1.35,
  segL = 8,
  segW = 4,
} = {}) {
  const cols = segW + 1;
  const rows = segL + 1;
  const vertPerSide = cols * rows;
  const positions = new Float32Array(vertPerSide * 2 * 3);
  const uvs = new Float32Array(vertPerSide * 2 * 2);
  const indices = [];

  for (let i = 0; i <= segL; i++) {
    const v = i / segL; // 0: 根元 -> 1: 先端
    const zBase = v * length;
    // 葉の幅エンベロープ（根元細く→中ほど広く→先端尖る）
    const env =
      Math.pow(Math.sin(Math.pow(v, widthPower) * Math.PI), tipSharp) *
      (1 - 0.08 * v);
    const halfW = Math.max(0.0005, width * 0.5 * env);
    // 葉の反り曲線（最初持ち上がって先端が垂れる）
    const yArch = Math.sin(v * Math.PI) * arch - v * v * droop;

    for (let j = 0; j <= segW; j++) {
      const u = j / segW; // 0: 左縁 -> 1: 右縁
      const s = (u - 0.5) * 2; // -1..1
      const x = s * halfW;
      // V字カップ（中央がやや低く縁が持ち上がる）
      const yCup = Math.abs(s) * cup * env;
      // 中央葉脈ほど厚く縁は薄い閉断面
      const halfT = thickness * 0.5 * (1 - Math.abs(s) * 0.72) * Math.max(0.18, env);

      // 上面
      const topIdx = i * cols + j;
      positions[topIdx * 3] = x;
      positions[topIdx * 3 + 1] = yArch + yCup + halfT;
      positions[topIdx * 3 + 2] = zBase;
      uvs[topIdx * 2] = u;
      uvs[topIdx * 2 + 1] = v;

      // 下面
      const botIdx = vertPerSide + topIdx;
      positions[botIdx * 3] = x;
      positions[botIdx * 3 + 1] = yArch + yCup - halfT;
      positions[botIdx * 3 + 2] = zBase;
      uvs[botIdx * 2] = u;
      uvs[botIdx * 2 + 1] = v;
    }
  }

  // 上面（+Y 外向き法線）
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  // 下面（-Y 外向き法線）
  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = vertPerSide + i * cols + j;
      const b = vertPerSide + (i + 1) * cols + j;
      const c = vertPerSide + (i + 1) * cols + (j + 1);
      const d = vertPerSide + i * cols + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  // 左右エッジ側面で閉曲面化
  for (let i = 0; i < segL; i++) {
    // 左縁 j = 0
    const lt0 = i * cols;
    const lt1 = (i + 1) * cols;
    const lb0 = vertPerSide + lt0;
    const lb1 = vertPerSide + lt1;
    indices.push(lt0, lb0, lt1, lb0, lb1, lt1);

    // 右縁 j = segW
    const rt0 = i * cols + segW;
    const rt1 = (i + 1) * cols + segW;
    const rb0 = vertPerSide + rt0;
    const rb1 = vertPerSide + rt1;
    indices.push(rt0, rt1, rb0, rt1, rb1, rb0);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 反り返りのある閉曲面花弁（1枚分）
 * 基部 (0, 0, 0) から +Y 方向へカップ状に立ち上がり、上端が +Z（外側）へ反り返る
 */
function createRosePetalGeometry({
  width = 0.036,
  height = 0.038,
  cupDepth = 0.012,
  curlOut = 0.012,
  thickness = 0.0022,
  segU = 4,
  segV = 4,
} = {}) {
  const cols = segU + 1;
  const rows = segV + 1;
  const perSide = cols * rows;
  const positions = new Float32Array(perSide * 2 * 3);
  const uvs = new Float32Array(perSide * 2 * 2);
  const indices = [];

  for (let iv = 0; iv <= segV; iv++) {
    const v = iv / segV; // 0: 根元 -> 1: 外縁
    // バラ花弁らしい丸い扇形幅（上端が尖らないよう丸み保持）
    const wEnv = 0.28 + 0.72 * Math.sin(Math.pow(v, 0.55) * Math.PI * 0.86);
    const halfW = Math.max(0.002, width * 0.5 * wEnv);
    const y = v * height;
    // 下側は丸く内側へ抱え、上端は控えめに外側へ反るカップ形状
    const zCurve = Math.sin(v * Math.PI * 0.9) * -cupDepth + Math.pow(v, 2.5) * curlOut;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const s = (u - 0.5) * 2;
      const x = s * halfW;
      // 横方向のカップ湾曲（中央が外へ膨らみ両端が中心側へ巻き込む）
      const zCup = -(s * s) * cupDepth * 0.72 * (0.4 + 0.6 * v);
      // 上端が星形に尖らない丸みのある上縁
      const yRim = y * (0.88 + 0.12 * Math.cos(s * Math.PI * 0.5));
      const halfT = thickness * 0.5 * (1 - 0.4 * v);

      const front = iv * cols + iu;
      positions[front * 3] = x;
      positions[front * 3 + 1] = yRim;
      positions[front * 3 + 2] = zCurve + zCup + halfT;
      uvs[front * 2] = u;
      uvs[front * 2 + 1] = v;

      const back = perSide + front;
      positions[back * 3] = x;
      positions[back * 3 + 1] = yRim;
      positions[back * 3 + 2] = zCurve + zCup - halfT;
      uvs[back * 2] = u;
      uvs[back * 2 + 1] = v;
    }
  }

  for (let iv = 0; iv < segV; iv++) {
    for (let iu = 0; iu < segU; iu++) {
      const a = iv * cols + iu;
      const b = iv * cols + iu + 1;
      const c = (iv + 1) * cols + iu + 1;
      const d = (iv + 1) * cols + iu;
      indices.push(a, b, d, b, c, d);

      const ab = perSide + a;
      const bb = perSide + b;
      const cb = perSide + c;
      const db = perSide + d;
      indices.push(ab, db, bb, bb, db, cb);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/**
 * 球体不使用の多層カップ状ガーデンローズ花冠ジオメトリ（丸くふっくらした4層構造）
 * 内芯 (4枚) + 内層 (5枚) + 中層 (6枚) + 外層 (7枚)
 */
function createLayeredRoseGeometry({ radius = 0.055, height = 0.044 } = {}) {
  const parts = [];

  const layers = [
    { count: 4, w: 0.74, h: 0.78, cup: 0.26, curl: 0.06, tilt: 0.18, rOff: 0.12, yOff: 0.08, phase: 0.1 },
    { count: 5, w: 0.96, h: 0.90, cup: 0.30, curl: 0.11, tilt: 0.38, rOff: 0.24, yOff: 0.05, phase: 0.45 },
    { count: 6, w: 1.18, h: 0.98, cup: 0.32, curl: 0.14, tilt: 0.62, rOff: 0.38, yOff: 0.02, phase: 0.22 },
    { count: 7, w: 1.32, h: 1.04, cup: 0.30, curl: 0.16, tilt: 0.84, rOff: 0.50, yOff: 0.0, phase: 0.72 },
  ];

  for (const ly of layers) {
    const petal = createRosePetalGeometry({
      width: radius * ly.w,
      height: height * ly.h,
      cupDepth: radius * ly.cup,
      curlOut: radius * ly.curl,
      thickness: radius * 0.044,
      segU: 3,
      segV: 3,
    });
    for (let i = 0; i < ly.count; i++) {
      const a = (i / ly.count) * Math.PI * 2 + ly.phase;
      const g = petal.clone();
      g.rotateX(ly.tilt);
      g.translate(0, height * ly.yOff, radius * ly.rOff);
      g.rotateY(a);
      parts.push(g);
    }
    petal.dispose();
  }

  return mergeSafe(parts);
}

/**
 * 5弁カップ状の小花ジオメトリ（白花鉢・かすみ草風アクセント用）
 */
function createSmallBlossomGeometry({ radius = 0.022 } = {}) {
  const parts = [];
  const petal = createRosePetalGeometry({
    width: radius * 0.95,
    height: radius * 1.15,
    cupDepth: radius * 0.22,
    curlOut: radius * 0.38,
    thickness: radius * 0.08,
    segU: 2,
    segV: 2,
  });
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const g = petal.clone();
    g.rotateX(1.18);
    g.translate(0, 0, radius * 0.26);
    g.rotateY(a);
    parts.push(g);
  }
  petal.dispose();
  return mergeSafe(parts);
}

/**
 * 涙型（ティアドロップ）多面体クリスタルドロップジオメトリ
 */
function createCrystalDropGeometry({ radius = 0.016, height = 0.056, segments = 8 } = {}) {
  const pts = [
    new THREE.Vector2(0.0006, 0.0),
    new THREE.Vector2(radius * 0.65, height * 0.14),
    new THREE.Vector2(radius, height * 0.34),
    new THREE.Vector2(radius * 0.72, height * 0.66),
    new THREE.Vector2(radius * 0.24, height * 0.94),
    new THREE.Vector2(0.0006, height),
  ];
  const geo = new THREE.LatheGeometry(pts, segments);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// 2. 高解像度 CanvasTexture 生成群
// ---------------------------------------------------------------------------

function createMedallionTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const grad = ctx.createRadialGradient(cx, cy, 12, cx, cy, w * 0.5);
      grad.addColorStop(0.0, '#d8c9a8');
      grad.addColorStop(0.32, '#e8dcc1');
      grad.addColorStop(0.65, '#cbb996');
      grad.addColorStop(0.86, '#e3d5b7');
      grad.addColorStop(1.0, '#b9a684');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 放射状のロゼット＆アカンサス彫刻模様
      ctx.save();
      ctx.translate(cx, cy);
      for (let i = 0; i < 16; i++) {
        ctx.save();
        ctx.rotate((i / 16) * Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,248,232,0.52)' : 'rgba(130,108,78,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, w * 0.25, 16, 62, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.strokeStyle = 'rgba(110,88,60,0.42)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.36, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, w * 0.44, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    },
    { width: 512, height: 512, name: 'ceiling_medallion_tex' }
  );
}

/**
 * 1024×1024 アンティーク鏡面テクスチャ
 * 夜の洋館の暗がり＋上部からのほのかな暖色シャンデリア映り込み＋斜めガラス光沢スジ＋縁のくすみ
 */
function createMirrorGlassTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      // ベース：銀青みの落ち着いた古鏡グラデーション（item_mirror.jpg と main.jpg の中間調）
      const bg = ctx.createLinearGradient(0, 0, w * 0.35, h);
      bg.addColorStop(0.0, '#72808a');
      bg.addColorStop(0.28, '#5a6872');
      bg.addColorStop(0.58, '#46525c');
      bg.addColorStop(0.86, '#39434b');
      bg.addColorStop(1.0, '#2c343b');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);

      // ほのかな室内アーチ影（奥行き感）
      const archGlow = ctx.createRadialGradient(w * 0.52, h * 0.22, 20, w * 0.5, h * 0.35, w * 0.65);
      archGlow.addColorStop(0.0, 'rgba(235, 224, 198, 0.34)');
      archGlow.addColorStop(0.32, 'rgba(182, 194, 204, 0.16)');
      archGlow.addColorStop(0.75, 'rgba(65, 76, 86, 0.08)');
      archGlow.addColorStop(1.0, 'rgba(26, 30, 34, 0.36)');
      ctx.fillStyle = archGlow;
      ctx.fillRect(0, 0, w, h);

      // 映り込んだ洋館の壁モールディング＆ぼんやりしたシャンデリア光点
      ctx.strokeStyle = 'rgba(22, 28, 34, 0.22)';
      ctx.lineWidth = 10;
      ctx.strokeRect(w * 0.18, h * 0.36, w * 0.28, h * 0.48);
      ctx.strokeRect(w * 0.54, h * 0.36, w * 0.28, h * 0.48);

      const candGlow = ctx.createRadialGradient(w * 0.5, h * 0.17, 6, w * 0.5, h * 0.18, w * 0.22);
      candGlow.addColorStop(0.0, 'rgba(255, 226, 168, 0.42)');
      candGlow.addColorStop(0.45, 'rgba(255, 198, 120, 0.14)');
      candGlow.addColorStop(1.0, 'rgba(255, 198, 120, 0.0)');
      ctx.fillStyle = candGlow;
      ctx.fillRect(0, 0, w, h);

      const sparkPts = [
        [0.42, 0.16, 10],
        [0.47, 0.19, 14],
        [0.52, 0.15, 12],
        [0.58, 0.18, 9],
        [0.50, 0.22, 8],
        [0.37, 0.20, 7],
        [0.62, 0.21, 7],
      ];
      for (const [sx, sy, sr] of sparkPts) {
        const sg = ctx.createRadialGradient(w * sx, h * sy, 1, w * sx, h * sy, sr * 2.4);
        sg.addColorStop(0.0, 'rgba(255, 244, 210, 0.65)');
        sg.addColorStop(0.45, 'rgba(255, 210, 140, 0.22)');
        sg.addColorStop(1.0, 'rgba(255, 210, 140, 0.0)');
        ctx.fillStyle = sg;
        ctx.beginPath();
        ctx.arc(w * sx, h * sy, sr * 2.4, 0, Math.PI * 2);
        ctx.fill();
      }

      // 下部のわずかな暖色・植物の淡い映り込み
      const lowerMist = ctx.createLinearGradient(0, h * 0.65, 0, h);
      lowerMist.addColorStop(0.0, 'rgba(130, 146, 148, 0.0)');
      lowerMist.addColorStop(0.6, 'rgba(116, 130, 126, 0.14)');
      lowerMist.addColorStop(1.0, 'rgba(54, 48, 42, 0.34)');
      ctx.fillStyle = lowerMist;
      ctx.fillRect(0, h * 0.65, w, h * 0.35);

      // 斜めガラス光沢スジ（item_mirror.jpg 準拠のシャープなハイライト帯）
      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      ctx.rotate(-0.62);
      const streaks = [
        { x: -w * 0.26, bw: w * 0.11, alpha: 0.26 },
        { x: -w * 0.08, bw: w * 0.04, alpha: 0.20 },
        { x: w * 0.14, bw: w * 0.09, alpha: 0.14 },
        { x: w * 0.32, bw: w * 0.03, alpha: 0.10 },
      ];
      for (const st of streaks) {
        const sg = ctx.createLinearGradient(st.x, 0, st.x + st.bw, 0);
        sg.addColorStop(0.0, 'rgba(255,255,255,0)');
        sg.addColorStop(0.35, `rgba(232,244,252,${st.alpha})`);
        sg.addColorStop(0.65, `rgba(248,252,255,${st.alpha * 1.15})`);
        sg.addColorStop(1.0, 'rgba(255,255,255,0)');
        ctx.fillStyle = sg;
        ctx.fillRect(st.x, -h, st.bw, h * 2);
      }
      ctx.restore();

      // 内側ベベル（面取りエッジ）の細線ハイライトと暗縁
      ctx.strokeStyle = 'rgba(236, 244, 248, 0.34)';
      ctx.lineWidth = 22;
      ctx.strokeRect(20, 20, w - 40, h - 40);

      // アンティーク水銀鏡の縁くすみ（ビネット＆微細斑点）
      const vig = ctx.createRadialGradient(w * 0.5, h * 0.5, w * 0.28, w * 0.5, h * 0.5, w * 0.66);
      vig.addColorStop(0.0, 'rgba(28, 24, 18, 0.0)');
      vig.addColorStop(0.75, 'rgba(34, 28, 20, 0.18)');
      vig.addColorStop(1.0, 'rgba(24, 20, 14, 0.56)');
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);

      const rand = mulberry32(4109);
      for (let i = 0; i < 420; i++) {
        const edge = rand() < 0.72;
        const px = edge ? (rand() < 0.5 ? rand() * w * 0.14 : w - rand() * w * 0.14) : rand() * w;
        const py = rand() * h;
        const pr = 1.2 + rand() * 3.8;
        ctx.fillStyle =
          rand() < 0.5 ? 'rgba(62, 54, 42, 0.16)' : 'rgba(182, 168, 138, 0.09)';
        ctx.beginPath();
        ctx.arc(px, py, pr, 0, Math.PI * 2);
        ctx.fill();
      }
    },
    { width: 1024, height: 1024, name: 'antique_mirror_tex' }
  );
}

/**
 * アンティークゴールドの彫刻レリーフ＆陰影テクスチャ（燭台バックプレート・鏡装飾用）
 */
function createGiltReliefTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0.0, '#d8b05c');
      grad.addColorStop(0.35, '#c2943e');
      grad.addColorStop(0.7, '#e2be6b');
      grad.addColorStop(1.0, '#9a6e28');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 縁取りとアカンサス陰影
      ctx.strokeStyle = 'rgba(72, 46, 12, 0.55)';
      ctx.lineWidth = 14;
      ctx.strokeRect(24, 24, w - 48, h - 48);

      ctx.strokeStyle = 'rgba(255, 238, 184, 0.45)';
      ctx.lineWidth = 6;
      ctx.strokeRect(42, 42, w - 84, h - 84);

      ctx.save();
      ctx.translate(w * 0.5, h * 0.5);
      for (let i = 0; i < 12; i++) {
        ctx.save();
        ctx.rotate((i / 12) * Math.PI * 2);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,235,170,0.34)' : 'rgba(84,54,14,0.28)';
        ctx.beginPath();
        ctx.ellipse(0, h * 0.24, 18, 66, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
      ctx.restore();
    },
    { width: 512, height: 512, name: 'gilt_relief_tex' }
  );
}

/**
 * 1024×1024 ランプシェード用テクスチャ
 * 縦プリーツ陰影＋下側暖色グラデーション＋上下ゴールドブレード＆裾フリンジ模様
 */
function createLampShadeTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      // 上端（y=0）が細くクリーム色、中腹が明るく発光、下端（y=h）はゴールドトリムとフリンジ
      const vGrad = ctx.createLinearGradient(0, 0, 0, h);
      vGrad.addColorStop(0.0, '#cbb082');
      vGrad.addColorStop(0.10, '#f5e2ba');
      vGrad.addColorStop(0.42, '#fff1cf');
      vGrad.addColorStop(0.76, '#efd196');
      vGrad.addColorStop(0.87, '#b58d4e');
      vGrad.addColorStop(0.90, '#d8b46d');
      vGrad.addColorStop(1.0, '#9e7a3e');
      ctx.fillStyle = vGrad;
      ctx.fillRect(0, 0, w, h);

      // 8枚のクラシック縦パネル縫い目（item_lamp.jpg の上品なリブ）＋微細プリーツ陰影
      const finePleats = 48;
      for (let i = 0; i < finePleats; i++) {
        const x = (i / finePleats) * w;
        const pw = w / finePleats;
        const pg = ctx.createLinearGradient(x, 0, x + pw, 0);
        pg.addColorStop(0.0, 'rgba(130, 96, 46, 0.14)');
        pg.addColorStop(0.35, 'rgba(255, 248, 224, 0.10)');
        pg.addColorStop(0.7, 'rgba(155, 118, 60, 0.08)');
        pg.addColorStop(1.0, 'rgba(120, 88, 42, 0.14)');
        ctx.fillStyle = pg;
        ctx.fillRect(x, 0, pw, h * 0.88);
      }

      const mainRibs = 8;
      for (let i = 0; i < mainRibs; i++) {
        const x = (i / mainRibs) * w;
        ctx.strokeStyle = 'rgba(118, 82, 34, 0.42)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h * 0.89);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(255, 244, 208, 0.36)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(x + 4, 0);
        ctx.lineTo(x + 4, h * 0.89);
        ctx.stroke();
      }

      // 上端ゴールドブレード
      ctx.fillStyle = '#a88142';
      ctx.fillRect(0, 0, w, 24);
      ctx.fillStyle = '#e6c57a';
      ctx.fillRect(0, 24, w, 8);

      // 裾ブレード＆フリンジ（スカラップ調の垂れ房模様）
      const fringeTop = h * 0.855;
      ctx.fillStyle = '#8b6830';
      ctx.fillRect(0, fringeTop, w, 14);
      ctx.fillStyle = '#e0bd72';
      ctx.fillRect(0, fringeTop + 14, w, 14);

      const strandCount = 128;
      for (let i = 0; i < strandCount; i++) {
        const x = (i / strandCount) * w;
        const sw = w / strandCount;
        ctx.fillStyle = i % 2 === 0 ? '#dfc07c' : '#a98344';
        ctx.fillRect(x + 1, fringeTop + 28, sw * 0.68, h - (fringeTop + 28));
        ctx.fillStyle = 'rgba(65, 44, 16, 0.55)';
        ctx.fillRect(x, fringeTop + 28, 1.5, h - (fringeTop + 28));
      }
    },
    { width: 1024, height: 1024, name: 'lamp_shade_tex', wrapS: THREE.RepeatWrapping }
  );
}

/**
 * 陶器花瓶・鉢の縦リブ＆控えめ古典草花模様テクスチャ
 */
function createCeramicUrnTexture(H, baseHex = '#d8d8d0', accentHex = '#7c8b86') {
  return H.canvasTexture(
    (ctx, w, h) => {
      const baseCol = new THREE.Color(baseHex);
      const hiCol = baseCol.clone().offsetHSL(0, -0.02, 0.09);
      const shCol = baseCol.clone().offsetHSL(0, 0.02, -0.14);

      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, `#${shCol.getHexString()}`);
      grad.addColorStop(0.28, `#${hiCol.getHexString()}`);
      grad.addColorStop(0.65, `#${baseCol.getHexString()}`);
      grad.addColorStop(1.0, `#${shCol.getHexString()}`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 縦リブ陰影（クラシックフルーティング）
      const flutes = 20;
      for (let i = 0; i < flutes; i++) {
        const x = (i / flutes) * w;
        const fw = w / flutes;
        const fg = ctx.createLinearGradient(x, 0, x + fw, 0);
        fg.addColorStop(0.0, 'rgba(60, 62, 58, 0.16)');
        fg.addColorStop(0.45, 'rgba(255, 255, 250, 0.18)');
        fg.addColorStop(1.0, 'rgba(60, 62, 58, 0.16)');
        ctx.fillStyle = fg;
        ctx.fillRect(x, h * 0.25, fw, h * 0.56);
      }

      // 控えめな草花帯＆リム細線
      ctx.strokeStyle = accentHex;
      ctx.globalAlpha = 0.5;
      ctx.lineWidth = 6;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.26);
      ctx.lineTo(w, h * 0.26);
      ctx.stroke();

      ctx.fillStyle = accentHex;
      ctx.globalAlpha = 0.34;
      for (let i = 0; i < 12; i++) {
        const cx = ((i + 0.5) / 12) * w;
        const cy = h * 0.44 + (i % 2 === 0 ? -12 : 12);
        ctx.beginPath();
        ctx.ellipse(cx, cy, 18, 12, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx + 14, cy - 10, 11, 6, -0.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.ellipse(cx - 14, cy + 8, 10, 6, 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1.0;
    },
    { width: 512, height: 512, name: `ceramic_urn_${baseHex}`, wrapS: THREE.RepeatWrapping }
  );
}

/**
 * 葉脈・縁の明暗テクスチャ
 */
function createLeafTexture(H, baseHex = '#3c6b3b', veinHex = '#7ba864') {
  return H.canvasTexture(
    (ctx, w, h) => {
      const baseCol = new THREE.Color(baseHex);
      const darkCol = baseCol.clone().offsetHSL(0.01, 0.04, -0.09);
      const lightCol = baseCol.clone().offsetHSL(-0.02, -0.02, 0.09);

      // u=0.5 が中央葉脈、v=0 が根元、v=1 が先端
      const g = ctx.createLinearGradient(0, h, 0, 0);
      g.addColorStop(0.0, `#${darkCol.getHexString()}`);
      g.addColorStop(0.55, `#${baseCol.getHexString()}`);
      g.addColorStop(1.0, `#${lightCol.getHexString()}`);
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      // 中央葉脈
      ctx.strokeStyle = veinHex;
      ctx.lineWidth = 10;
      ctx.beginPath();
      ctx.moveTo(w * 0.5, h);
      ctx.lineTo(w * 0.5, h * 0.06);
      ctx.stroke();

      // 側脈
      ctx.lineWidth = 4;
      ctx.globalAlpha = 0.45;
      for (let i = 1; i <= 7; i++) {
        const y = h - (i / 8) * h * 0.88;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, y);
        ctx.quadraticCurveTo(w * 0.3, y - 22, w * 0.08, y - 54);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(w * 0.5, y);
        ctx.quadraticCurveTo(w * 0.7, y - 22, w * 0.92, y - 54);
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
    },
    { width: 256, height: 256, name: `leaf_tex_${baseHex}` }
  );
}

/**
 * バラ花弁のグラデーション（根元濃色→外縁淡色）
 */
function createPetalTexture(H, innerHex, outerHex, edgeHex = '#fff0ec') {
  return H.canvasTexture(
    (ctx, w, h) => {
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0.0, innerHex);
      grad.addColorStop(0.58, outerHex);
      grad.addColorStop(1.0, edgeHex);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 繊細な放射筋と中央〜外縁の豊かな花弁グラデーション
      ctx.fillStyle = innerHex;
      ctx.globalAlpha = 0.22;
      ctx.fillRect(0, h * 0.72, w, h * 0.28);
      ctx.globalAlpha = 1.0;

      ctx.strokeStyle = innerHex;
      ctx.globalAlpha = 0.26;
      ctx.lineWidth = 3;
      for (let i = 0; i < 14; i++) {
        const tx = ((i + 0.5) / 14) * w;
        ctx.beginPath();
        ctx.moveTo(w * 0.5, h);
        ctx.quadraticCurveTo((w * 0.5 + tx) * 0.5, h * 0.45, tx, 0);
        ctx.stroke();
      }
      ctx.globalAlpha = 1.0;
    },
    { width: 256, height: 256, name: `petal_tex_${innerHex}` }
  );
}

/**
 * アンティーク地球儀テクスチャ（512×512）
 */
function createAntiqueGlobeTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      // 深みのあるアンティーク青緑の海
      const sea = ctx.createLinearGradient(0, 0, 0, h);
      sea.addColorStop(0.0, '#6c918d');
      sea.addColorStop(0.28, '#4c7371');
      sea.addColorStop(0.72, '#436968');
      sea.addColorStop(1.0, '#638985');
      ctx.fillStyle = sea;
      ctx.fillRect(0, 0, w, h);

      // 羊皮紙セピアカラーの大陸シルエット（濃い海岸線）
      ctx.fillStyle = '#bc9655';
      ctx.strokeStyle = '#473116';
      ctx.lineWidth = 4;
      const continents = [
        [
          [55, 118],
          [148, 92],
          [182, 168],
          [122, 228],
          [72, 200],
        ],
        [
          [135, 245],
          [194, 260],
          [176, 370],
          [140, 398],
          [118, 315],
        ],
        [
          [242, 108],
          [378, 92],
          [440, 155],
          [398, 228],
          [285, 218],
          [248, 175],
        ],
        [
          [254, 226],
          [332, 236],
          [318, 350],
          [270, 370],
          [238, 290],
        ],
        [
          [392, 282],
          [468, 295],
          [462, 365],
          [392, 358],
        ],
      ];
      for (const poly of continents) {
        ctx.beginPath();
        poly.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }

      // 経線・緯線
      ctx.strokeStyle = 'rgba(42, 30, 16, 0.52)';
      ctx.lineWidth = 2;
      for (let i = 1; i < 12; i++) {
        ctx.beginPath();
        ctx.moveTo((w * i) / 12, 0);
        ctx.lineTo((w * i) / 12, h);
        ctx.stroke();
      }
      for (let i = 1; i < 6; i++) {
        ctx.beginPath();
        ctx.moveTo(0, (h * i) / 6);
        ctx.lineTo(w, (h * i) / 6);
        ctx.stroke();
      }
      // 赤道帯（明瞭なアンティーク赤褐色）
      ctx.strokeStyle = 'rgba(135, 48, 28, 0.78)';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(0, h * 0.5);
      ctx.lineTo(w, h * 0.5);
      ctx.stroke();
    },
    { width: 512, height: 512, name: 'antique_globe_tex' }
  );
}

/**
 * 洋書ページ小口（クリーム横縞）テクスチャ
 */
function createBookPageTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = '#e7dcc2';
      ctx.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 3) {
        ctx.fillStyle = y % 6 === 0 ? 'rgba(128, 108, 76, 0.25)' : 'rgba(255, 248, 228, 0.28)';
        ctx.fillRect(0, y, w, 1.5);
      }
    },
    { width: 256, height: 256, name: 'book_pages_tex' }
  );
}

/**
 * 置時計文字盤（512×512・ローマ数字・アンティーク陰影・針）
 */
function createClockDialTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      const cx = w * 0.5;
      const cy = h * 0.5;
      const grad = ctx.createRadialGradient(cx, cy, 16, cx, cy, w * 0.49);
      grad.addColorStop(0.0, '#f3e7c8');
      grad.addColorStop(0.72, '#e2cf9f');
      grad.addColorStop(1.0, '#b99c68');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = '#181009';
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.435, 0, Math.PI * 2);
      ctx.stroke();

      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(cx, cy, w * 0.39, 0, Math.PI * 2);
      ctx.stroke();

      // 分目盛り
      for (let i = 0; i < 60; i++) {
        const a = (i / 60) * Math.PI * 2;
        const r0 = i % 5 === 0 ? w * 0.375 : w * 0.402;
        const r1 = w * 0.426;
        ctx.lineWidth = i % 5 === 0 ? 7 : 3;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a) * r1, cy + Math.sin(a) * r1);
        ctx.stroke();
      }

      // 太く明瞭な漆黒ローマ数字
      const romans = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
      ctx.fillStyle = '#120b05';
      ctx.font = 'bold 52px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2 - Math.PI * 0.5;
        ctx.fillText(romans[i], cx + Math.cos(a) * w * 0.30, cy + Math.sin(a) * w * 0.30);
      }

      // 装飾長短針（10時10分・高コントラスト）
      ctx.strokeStyle = '#140d07';
      ctx.lineCap = 'round';
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx - 84, cy - 48);
      ctx.stroke();

      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 122, cy - 70);
      ctx.stroke();

      ctx.fillStyle = '#75531e';
      ctx.beginPath();
      ctx.arc(cx, cy, 14, 0, Math.PI * 2);
      ctx.fill();
    },
    { width: 512, height: 512, name: 'clock_dial_tex' }
  );
}

// ---------------------------------------------------------------------------
// 3. クリスタルシャンデリア（18灯・S字アーム・放物線ビーズ鎖・多層ドロップ）
// ---------------------------------------------------------------------------

/**
 * クリスタルシャンデリア（ローカル Y = 0.00..2.05、ワールド Y = 3.35..5.40 で天井接合）
 */
export function buildChandelier(H, { nightMode = false } = {}) {
  const g = H.group('CrystalChandelier');
  g.userData.spatial = { ignoreInternalOverlap: true };

  const brassColor = 0xc39a4b;
  const flameIntensity = nightMode ? 2.6 : 1.25;

  const brassGeos = [];
  const glassGeos = [];
  const candleGeos = [];
  const flameGeos = [];

  // 1) 天井メダリオン（レリーフ CanvasTexture・天井接触許容・anchor: 'raw' で天井位置維持）
  const medallionTex = createMedallionTexture(H);
  const medallion = H.lathe({
    name: 'Chandelier_Medallion',
    points: [
      [0.001, 2.05],
      [0.36, 2.05],
      [0.35, 2.022],
      [0.25, 2.008],
      [0.145, 1.998],
      [0.075, 1.986],
      [0.001, 1.982],
    ],
    segments: 36,
    anchor: 'raw',
    map: medallionTex,
    color: 0xe6d6b8,
    roughness: 0.72,
    metalness: 0.04,
    doubleSide: true,
    blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0012 },
    spatial: { allowOverlap: true },
  });
  g.add(medallion);

  // 真鍮キャノピーカップ＆飾りリング
  brassGeos.push(
    bakeMeshGeo(
      H.lathe({
        points: [
          [0.001, 2.005],
          [0.088, 2.005],
          [0.072, 1.972],
          [0.046, 1.945],
          [0.022, 1.92],
          [0.001, 1.918],
        ],
        segments: 24,
        anchor: 'raw',
      })
    )
  );

  // 2) 吊りチェーン（90°交互の楕円リングリンク）
  const linkBase = new THREE.TorusGeometry(0.02, 0.005, 6, 14);
  linkBase.scale(0.68, 1.25, 1.0);
  for (let i = 0; i < 8; i++) {
    const ly = 1.91 - i * 0.042;
    brassGeos.push(
      transformGeo(
        linkBase,
        new THREE.Vector3(0, ly, 0),
        new THREE.Euler(0, i % 2 === 0 ? 0 : Math.PI * 0.5, 0)
      )
    );
  }
  linkBase.dispose();

  // 上部クラウンリング＆真鍮スクロール装飾（Y = 1.50..1.66）
  brassGeos.push(
    bakeMeshGeo(
      H.lathe({
        points: [
          [0.001, 1.63],
          [0.092, 1.63],
          [0.125, 1.60],
          [0.105, 1.555],
          [0.075, 1.53],
          [0.085, 1.505],
          [0.045, 1.49],
          [0.001, 1.49],
        ],
        segments: 28,
        anchor: 'raw',
      })
    )
  );

  const dropCrownGeo = createCrystalDropGeometry({ radius: 0.011, height: 0.046, segments: 6 });
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const scrollArm = H.orientedTube({
      points: [
        [0.06, 1.59, 0],
        [0.12, 1.66, 0],
        [0.185, 1.65, 0],
        [0.21, 1.59, 0],
      ],
      radii: [0.0085, 0.007, 0.0055, 0.0045],
      segments: 12,
      radialSegments: 8,
      anchor: 'raw',
    });
    const m = new THREE.Matrix4().makeRotationY(a);
    brassGeos.push(bakeMeshGeo(scrollArm, m));

    // クラウン先端の小ドロップ
    glassGeos.push(
      transformGeo(
        dropCrownGeo,
        new THREE.Vector3(Math.cos(a) * 0.21, 1.535, -Math.sin(a) * 0.21)
      )
    );
  }
  dropCrownGeo.dispose();

  // 3) 中央クリスタル軸（壺状多段ガラスコア）＆真鍮節リング
  glassGeos.push(
    bakeMeshGeo(
      H.lathe({
        points: [
          [0.001, 1.50],
          [0.048, 1.47],
          [0.068, 1.38],
          [0.046, 1.28],
          [0.088, 1.12],
          [0.072, 0.96],
          [0.056, 0.86],
          [0.125, 0.72],
          [0.165, 0.58],
          [0.128, 0.45],
          [0.195, 0.40],
          [0.215, 0.36],
          [0.168, 0.29],
          [0.085, 0.24],
          [0.001, 0.22],
        ],
        segments: 24,
        anchor: 'raw',
      })
    )
  );

  // 中央真鍮飾りリング節・ハブボウル
  const hubRingHeights = [1.46, 1.26, 0.86, 0.52, 0.36, 0.25];
  const hubRingRadii = [0.058, 0.056, 0.075, 0.175, 0.195, 0.095];
  hubRingHeights.forEach((ry, idx) => {
    const t = new THREE.TorusGeometry(hubRingRadii[idx], 0.011, 8, 24);
    t.rotateX(Math.PI * 0.5);
    t.translate(0, ry, 0);
    brassGeos.push(t);
  });

  // 共通パーツジオメトリ
  const bobecheProto = bakeMeshGeo(
    H.lathe({
      points: [
        [0.001, 0.0],
        [0.018, 0.0],
        [0.042, 0.009],
        [0.054, 0.022],
        [0.048, 0.028],
        [0.022, 0.016],
        [0.001, 0.014],
      ],
      segments: 16,
      anchor: 'raw',
    })
  );
  const candleProto = new THREE.CylinderGeometry(0.011, 0.012, 0.132, 10);
  candleProto.translate(0, 0.084, 0);
  const flameProto = bakeMeshGeo(
    H.lathe({
      points: [
        [0.0005, 0.0],
        [0.010, 0.014],
        [0.012, 0.026],
        [0.007, 0.045],
        [0.002, 0.060],
        [0.0005, 0.066],
      ],
      segments: 10,
      anchor: 'raw',
    })
  );
  flameProto.translate(0, 0.15, 0);

  const dropMedGeo = createCrystalDropGeometry({ radius: 0.014, height: 0.058, segments: 7 });
  const dropLongGeo = createCrystalDropGeometry({ radius: 0.019, height: 0.082, segments: 8 });
  const beadGeo = new THREE.OctahedronGeometry(0.0175, 0);
  const beadSmallGeo = new THREE.OctahedronGeometry(0.0135, 0);

  // 4) 外周12本のS字湾曲アーム＋ボベッシュ＋ロウソク＋炎＋放物線ビーズ鎖（主・副）
  const outerCount = 12;
  const outerTipR = 0.64;
  const outerTipY = 0.62;
  const outerPts = [
    [0.14, 0.50, 0],
    [0.26, 0.54, 0],
    [0.37, 0.37, 0],
    [0.52, 0.34, 0],
    [0.62, 0.45, 0],
    [outerTipR, outerTipY, 0],
  ];
  const outerScrollPts = [
    [0.16, 0.44, 0],
    [0.26, 0.33, 0],
    [0.38, 0.34, 0],
    [0.44, 0.40, 0],
  ];

  const outerTipPositions = [];
  for (let i = 0; i < outerCount; i++) {
    const a = (i / outerCount) * Math.PI * 2;
    const rotMat = new THREE.Matrix4().makeRotationY(a);

    // メインS字アーム
    const arm = H.orientedTube({
      points: outerPts,
      radii: [0.014, 0.012, 0.0105, 0.0095, 0.009, 0.011],
      segments: 20,
      radialSegments: 10,
      anchor: 'raw',
    });
    brassGeos.push(bakeMeshGeo(arm, rotMat));

    // アーム下添えスクロール
    const subScroll = H.orientedTube({
      points: outerScrollPts,
      radii: [0.008, 0.0068, 0.0056, 0.0045],
      segments: 12,
      radialSegments: 8,
      anchor: 'raw',
    });
    brassGeos.push(bakeMeshGeo(subScroll, rotMat));

    const tx = Math.cos(a) * outerTipR;
    const tz = -Math.sin(a) * outerTipR;
    const tipPos = new THREE.Vector3(tx, outerTipY, tz);
    outerTipPositions.push(tipPos);

    // 受け皿・ロウソク・炎
    brassGeos.push(transformGeo(bobecheProto, tipPos));
    candleGeos.push(transformGeo(candleProto, tipPos));
    flameGeos.push(transformGeo(flameProto, tipPos));

    // アーム先端下ドロップ
    glassGeos.push(transformGeo(dropLongGeo, new THREE.Vector3(tx, outerTipY - 0.088, tz)));
    // アーム腹（低部）の垂れドロップ
    const midR = 0.44;
    glassGeos.push(
      transformGeo(
        dropLongGeo,
        new THREE.Vector3(Math.cos(a) * midR, 0.255, -Math.sin(a) * midR),
        new THREE.Euler(),
        1.08
      )
    );

    // 放物線（カテナリー）ビーズ鎖: クラウン -> 外周アーム
    const startP = new THREE.Vector3(Math.cos(a) * 0.125, 1.56, -Math.sin(a) * 0.125);
    const midCtrl1 = new THREE.Vector3(Math.cos(a) * 0.22, 1.12, -Math.sin(a) * 0.22);
    const endP = new THREE.Vector3(Math.cos(a) * 0.50, 0.55, -Math.sin(a) * 0.50);
    const mainStrand = new THREE.CatmullRomCurve3([startP, midCtrl1, endP]);
    for (let b = 0; b < 18; b++) {
      const t = b / 17;
      const pt = mainStrand.getPointAt(t);
      glassGeos.push(transformGeo(beadGeo, pt));
    }

    // 副ビーズ連（やや内側に広がる釣鐘シルエットを濃密化）
    const a2 = a + Math.PI / outerCount;
    const startP2 = new THREE.Vector3(Math.cos(a2) * 0.115, 1.54, -Math.sin(a2) * 0.115);
    const midCtrl2 = new THREE.Vector3(Math.cos(a2) * 0.19, 1.04, -Math.sin(a2) * 0.19);
    const endP2 = new THREE.Vector3(Math.cos(a2) * 0.36, 0.62, -Math.sin(a2) * 0.36);
    const innerStrand = new THREE.CatmullRomCurve3([startP2, midCtrl2, endP2]);
    for (let b = 0; b < 15; b++) {
      const t = b / 14;
      const pt = innerStrand.getPointAt(t);
      glassGeos.push(transformGeo(beadSmallGeo, pt));
    }
  }

  // 外周アーム間のスワッグ（垂れ下がる横ビーズ弧）
  for (let i = 0; i < outerCount; i++) {
    const pA = outerTipPositions[i].clone().multiplyScalar(0.86);
    const pB = outerTipPositions[(i + 1) % outerCount].clone().multiplyScalar(0.86);
    pA.y = 0.52;
    pB.y = 0.52;
    const pMid = pA.clone().lerp(pB, 0.5);
    pMid.y = 0.36;
    const swag = new THREE.CatmullRomCurve3([pA, pMid, pB]);
    for (let b = 1; b < 9; b++) {
      glassGeos.push(transformGeo(beadSmallGeo, swag.getPointAt(b / 9)));
    }
  }

  // 5) 内周上段6本のS字アーム＋ロウソク＋炎
  const innerCount = 6;
  const innerTipR = 0.35;
  const innerTipY = 0.80;
  const innerPts = [
    [0.095, 0.68, 0],
    [0.18, 0.60, 0],
    [0.29, 0.64, 0],
    [innerTipR, innerTipY, 0],
  ];
  for (let i = 0; i < innerCount; i++) {
    const a = (i / innerCount) * Math.PI * 2 + Math.PI / 6;
    const rotMat = new THREE.Matrix4().makeRotationY(a);
    const arm = H.orientedTube({
      points: innerPts,
      radii: [0.011, 0.009, 0.0085, 0.010],
      segments: 14,
      radialSegments: 8,
      anchor: 'raw',
    });
    brassGeos.push(bakeMeshGeo(arm, rotMat));

    const pos = new THREE.Vector3(Math.cos(a) * innerTipR, innerTipY, -Math.sin(a) * innerTipR);
    brassGeos.push(transformGeo(bobecheProto, pos));
    candleGeos.push(transformGeo(candleProto, pos, new THREE.Euler(), 0.9));
    flameGeos.push(transformGeo(flameProto, pos, new THREE.Euler(), 0.92));
    glassGeos.push(transformGeo(dropMedGeo, new THREE.Vector3(pos.x, innerTipY - 0.068, pos.z)));
  }

  // 6) 下部ボウル周辺の多層ドロップ＆最下端の大型フィニアル（Y = 0.00..0.24）
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    glassGeos.push(
      transformGeo(dropMedGeo, new THREE.Vector3(Math.cos(a) * 0.21, 0.285, -Math.sin(a) * 0.21))
    );
    const a2 = a + Math.PI / 12;
    glassGeos.push(
      transformGeo(dropLongGeo, new THREE.Vector3(Math.cos(a2) * 0.145, 0.185, -Math.sin(a2) * 0.145))
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    glassGeos.push(
      transformGeo(
        dropMedGeo,
        new THREE.Vector3(Math.cos(a) * 0.085, 0.135, -Math.sin(a) * 0.085),
        new THREE.Euler(),
        1.12
      )
    );
  }
  // 最下端大型クリスタルボール＆フィニアル（下端 Y = 0.000）
  const finialBall = new THREE.OctahedronGeometry(0.044, 1);
  finialBall.scale(1.0, 0.78, 1.0);
  finialBall.translate(0, 0.145, 0);
  glassGeos.push(finialBall);

  const finialDrop = createCrystalDropGeometry({ radius: 0.032, height: 0.112, segments: 10 });
  glassGeos.push(finialDrop);

  // 一時ジオメトリ解放
  bobecheProto.dispose();
  candleProto.dispose();
  flameProto.dispose();
  dropMedGeo.dispose();
  dropLongGeo.dispose();
  beadGeo.dispose();
  beadSmallGeo.dispose();

  // マテリアル単位で結合して軽量メッシュ化
  g.add(
    makeMergedMesh(
      mergeSafe(brassGeos),
      {
        name: 'Chandelier_BrassFrame',
        color: 0x9f7530,
        roughness: 0.30,
        metalness: 0.84,
      },
      { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0014 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(glassGeos),
      {
        name: 'Chandelier_Crystals',
        color: 0x96aab8,
        roughness: 0.08,
        metalness: 0.42,
        transparent: true,
        opacity: 0.82,
        emissive: 0xffe0aa,
        emissiveIntensity: nightMode ? 0.24 : 0.03,
        castShadow: false,
      },
      { style: 'pbr', category: 'raw', material: 'glass', outlineWidth: 0.0 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(candleGeos),
      {
        name: 'Chandelier_Candles',
        color: 0xebd9b8,
        roughness: 0.65,
        metalness: 0.0,
      },
      { style: 'pbr', category: 'raw', material: 'plastic', outlineWidth: 0.001 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(flameGeos),
      {
        name: 'Chandelier_Flames',
        color: 0xffc864,
        emissive: 0xff9826,
        emissiveIntensity: nightMode ? 3.2 : 1.5,
        roughness: 0.2,
        metalness: 0.0,
        castShadow: false,
      },
      { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0 }
    )
  );

  return g;
}

// ---------------------------------------------------------------------------
// 4. 金縁アーチ鏡（滑らかアーチ二重額縁・ロココ冠彫刻・1024px 鏡面）
// ---------------------------------------------------------------------------

/**
 * アーチ輪郭パス生成 helper（下端 y0、左右幅 ±hw、肩 yShoulder、頂点 yTop）
 */
function traceArchedContour(path, hw, y0, yShoulder, yTop, segs = 28) {
  path.moveTo(-hw, y0);
  path.lineTo(hw, y0);
  path.lineTo(hw, yShoulder);
  const ry = yTop - yShoulder;
  for (let i = 1; i <= segs; i++) {
    const a = (i / segs) * Math.PI;
    const x = Math.cos(a) * hw;
    const y = yShoulder + Math.sin(a) * ry;
    path.lineTo(x, y);
  }
  path.closePath();
}

/**
 * 金縁アーチ鏡（ローカル背面 Z = 0.003、前方向 +Z、基準寸法 1.12 × 2.15 × 0.085）
 */
export function buildArchedMirror(H, { name = 'ArchedMirror' } = {}) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const giltTex = createGiltReliefTexture(H);
  const mirrorTex = createMirrorGlassTexture(H);

  const goldMatOpts = {
    color: 0xc99c46,
    roughness: 0.28,
    metalness: 0.85,
    blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0014 },
  };

  // 1) 背面保護板（壁面接触許容・anchor: 'raw' でY位置厳密維持）
  const backShape = new THREE.Shape();
  traceArchedContour(backShape, 0.50, 0.05, 1.50, 1.79);
  g.add(
    H.extrude({
      name: `${name}_Backplate`,
      shape: backShape,
      depth: 0.012,
      centerDepth: false,
      bevelEnabled: false,
      position: [0, 0, 0.003],
      anchor: 'raw',
      color: 0x3b2d1f,
      roughness: 0.85,
      blender: { style: 'pbr', category: 'raw', material: 'wood', outlineWidth: 0.001 },
      spatial: { allowOverlap: true },
    })
  );

  // 2) 外枠モールディング（アーチ輪郭＋中抜き穴）
  const outerShape = new THREE.Shape();
  traceArchedContour(outerShape, 0.54, 0.02, 1.52, 1.84);
  const outerHole = new THREE.Path();
  traceArchedContour(outerHole, 0.445, 0.115, 1.49, 1.745);
  outerShape.holes.push(outerHole);

  const outerFrame = H.extrude({
    name: `${name}_OuterGoldFrame`,
    shape: outerShape,
    depth: 0.052,
    centerDepth: false,
    bevelSize: 0.011,
    bevelThickness: 0.012,
    bevelSegments: 3,
    position: [0, 0, 0.012],
    anchor: 'raw',
    map: giltTex,
    ...goldMatOpts,
    color: 0xd4ad5c,
    blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0014 },
  });
  H.normalizeShapeUV(outerFrame);
  g.add(outerFrame);

  // 3) 内側段差ビーズ枠（二重モールディング感・陰影差を強調）
  const innerShape = new THREE.Shape();
  traceArchedContour(innerShape, 0.468, 0.095, 1.50, 1.768);
  const innerHole = new THREE.Path();
  traceArchedContour(innerHole, 0.422, 0.138, 1.482, 1.722);
  innerShape.holes.push(innerHole);

  const innerFrame = H.extrude({
    name: `${name}_InnerGoldFrame`,
    shape: innerShape,
    depth: 0.036,
    centerDepth: false,
    bevelSize: 0.007,
    bevelThickness: 0.008,
    bevelSegments: 2,
    position: [0, 0, 0.02],
    anchor: 'raw',
    ...goldMatOpts,
    color: 0xa87c2e,
  });
  g.add(innerFrame);

  // 4) 鏡面（1024×1024 アンティーク水銀鏡テクスチャ＋斜め光沢＋映り込み）
  const glassShape = new THREE.Shape();
  traceArchedContour(glassShape, 0.432, 0.128, 1.486, 1.732);
  const glassMesh = H.extrude({
    name: `${name}_Glass`,
    shape: glassShape,
    depth: 0.008,
    centerDepth: false,
    bevelEnabled: false,
    position: [0, 0, 0.022],
    anchor: 'raw',
    map: mirrorTex,
    color: 0xffffff,
    roughness: 0.12,
    metalness: 0.35,
    blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.001 },
  });
  H.normalizeShapeUV(glassMesh);
  g.add(glassMesh);

  // 5) 頂上ロココ調クレスト（重厚な扇状シェル＋二段アカンサス彫刻＋中央カボション）
  const shellGeos = [];
  const fanAngles = [-1.05, -0.78, -0.52, -0.26, 0, 0.26, 0.52, 0.78, 1.05];
  fanAngles.forEach((fa, idx) => {
    const isCenter = idx === 4;
    const distFromCenter = Math.abs(idx - 4);
    const len = isCenter ? 0.31 : distFromCenter === 1 ? 0.28 : distFromCenter === 2 ? 0.24 : distFromCenter === 3 ? 0.19 : 0.145;
    const lobe = H.orientedTube({
      points: [
        [0, 1.85, 0.048],
        [Math.sin(fa) * len * 0.52, 1.85 + Math.cos(fa) * len * 0.52, 0.078],
        [Math.sin(fa) * len, 1.85 + Math.cos(fa) * len, 0.054],
      ],
      radiiX: [0.032, 0.040, 0.018],
      radiiY: [0.022, 0.028, 0.014],
      segments: 12,
      radialSegments: 8,
      anchor: 'raw',
    });
    shellGeos.push(bakeMeshGeo(lobe));
  });
  // 中央カボション宝珠（立体的な縦長ロココ飾り）
  const cabochon = new THREE.SphereGeometry(0.058, 14, 12);
  cabochon.scale(1.18, 1.42, 0.62);
  cabochon.translate(0, 1.88, 0.078);
  shellGeos.push(cabochon);

  // 片側スクロール群（頂上二段アカンサス＋肩耳飾り＋下隅耳飾り）→ H.mirrorX で左右対称
  const crestSide = H.group(`${name}_Scrolls_L`);
  const topScroll = H.orientedTube({
    name: `${name}_TopScroll_L`,
    points: [
      [0.05, 1.86, 0.062],
      [0.14, 2.04, 0.084],
      [0.27, 2.02, 0.076],
      [0.31, 1.90, 0.064],
      [0.22, 1.83, 0.056],
      [0.34, 1.85, 0.060],
      [0.45, 1.73, 0.050],
    ],
    radii: [0.034, 0.038, 0.034, 0.028, 0.024, 0.026, 0.020],
    segments: 24,
    radialSegments: 10,
    anchor: 'raw',
    ...goldMatOpts,
  });
  crestSide.add(topScroll);

  const innerScroll = H.orientedTube({
    name: `${name}_InnerScroll_L`,
    points: [
      [0.08, 1.84, 0.066],
      [0.16, 1.94, 0.082],
      [0.21, 1.91, 0.078],
      [0.18, 1.84, 0.064],
    ],
    radii: [0.020, 0.022, 0.018, 0.014],
    segments: 14,
    radialSegments: 8,
    anchor: 'raw',
    ...goldMatOpts,
  });
  crestSide.add(innerScroll);

  const shoulderScroll = H.orientedTube({
    name: `${name}_ShoulderScroll_L`,
    points: [
      [0.36, 1.75, 0.052],
      [0.49, 1.69, 0.070],
      [0.59, 1.58, 0.066],
      [0.58, 1.43, 0.056],
      [0.535, 1.30, 0.048],
    ],
    radii: [0.024, 0.034, 0.038, 0.028, 0.018],
    segments: 18,
    radialSegments: 10,
    anchor: 'raw',
    ...goldMatOpts,
  });
  crestSide.add(shoulderScroll);

  const bottomScroll = H.orientedTube({
    name: `${name}_BottomScroll_L`,
    points: [
      [0.535, 0.30, 0.048],
      [0.585, 0.17, 0.064],
      [0.59, 0.04, 0.068],
      [0.47, 0.002, 0.058],
      [0.32, 0.026, 0.048],
    ],
    radii: [0.018, 0.030, 0.036, 0.028, 0.018],
    segments: 18,
    radialSegments: 10,
    anchor: 'raw',
    ...goldMatOpts,
  });
  crestSide.add(bottomScroll);

  g.add(crestSide);
  g.add(H.mirrorX(crestSide, { replaceFrom: '_L', replaceTo: '_R' }));

  // シェル＆カボションを結合追加
  g.add(
    makeMergedMesh(
      mergeSafe(shellGeos),
      {
        name: `${name}_CrestShell`,
        color: 0xc99c46,
        roughness: 0.25,
        metalness: 0.86,
      },
      { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0014 }
    )
  );

  // 下部中央の小装飾オーナメント
  const botCenter = H.orientedTube({
    name: `${name}_BottomCrest`,
    points: [
      [-0.12, 0.024, 0.054],
      [0, 0.004, 0.068],
      [0.12, 0.024, 0.054],
    ],
    radii: [0.013, 0.022, 0.013],
    segments: 10,
    radialSegments: 8,
    anchor: 'raw',
    ...goldMatOpts,
  });
  g.add(botCenter);

  return g;
}

export { buildArchedMirror as buildArchedWallMirror };

// ---------------------------------------------------------------------------
// 5. テーブルランプ＆ティーセット
// ---------------------------------------------------------------------------

/**
 * クラシカルなテーブルランプ（H.lathe くびれ台座 + 1024px プリーツ＆フリンジ付きベル型発光シェード）
 */
export function buildTableLamp(H, { name = 'TableLamp', nightMode = false } = {}) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  // 1) 台座〜壺型真鍮/陶器ベース（item_lamp.jpg 準拠の丸くびれシルエット）
  const base = H.lathe({
    name: `${name}_Base`,
    points: [
      [0.001, 0.0],
      [0.095, 0.0],
      [0.093, 0.016],
      [0.078, 0.028],
      [0.064, 0.042],
      [0.036, 0.065],
      [0.052, 0.096],
      [0.074, 0.145],
      [0.068, 0.195],
      [0.036, 0.232],
      [0.040, 0.252],
      [0.026, 0.278],
      [0.022, 0.345],
      [0.012, 0.352],
      [0.001, 0.352],
    ],
    segments: 32,
    color: 0xb89248,
    roughness: 0.3,
    metalness: 0.78,
    blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0014 },
  });
  g.add(base);

  // 2) ベル型プリーツシェード（閉じた薄肉ソリッド断面で法線反転ゼロ）
  const shadeTex = createLampShadeTexture(H);
  const shadeProfile = [
    // 内側上端 -> 内側裾（外反りベル曲線）
    [0.088, 0.568],
    [0.104, 0.495],
    [0.132, 0.422],
    [0.172, 0.356],
    [0.200, 0.304],
    // 裾折り返し
    [0.208, 0.304],
    // 外側裾 -> 外側上端
    [0.180, 0.356],
    [0.140, 0.422],
    [0.112, 0.495],
    [0.096, 0.568],
    [0.088, 0.568],
  ];
  const shade = H.lathe({
    name: `${name}_Shade`,
    points: shadeProfile,
    segments: 36,
    anchor: 'raw',
    map: shadeTex,
    color: 0xfff5dc,
    emissive: 0xffc864,
    emissiveIntensity: nightMode ? 1.85 : 0.36,
    roughness: 0.74,
    metalness: 0.0,
    castShadow: false,
    blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0016 },
  });
  // UV を垂直方向 0..1 に綺麗にマッピング（上端ブレード〜裾フリンジ）
  const posAttr = shade.geometry.attributes.position;
  const uvAttr = shade.geometry.attributes.uv;
  for (let i = 0; i < posAttr.count; i++) {
    const px = posAttr.getX(i);
    const py = posAttr.getY(i);
    const pz = posAttr.getZ(i);
    const u = Math.atan2(pz, px) / (Math.PI * 2) + 0.5;
    const v = THREE.MathUtils.clamp((py - 0.304) / (0.568 - 0.304), 0, 1);
    uvAttr.setXY(i, u, v);
  }
  uvAttr.needsUpdate = true;
  g.add(shade);

  // 立体裾フリンジ（スカラップ房リング）
  const fringeGeos = [];
  const fringeCount = 48;
  const beadCyl = new THREE.CylinderGeometry(0.0036, 0.0028, 0.042, 6);
  for (let i = 0; i < fringeCount; i++) {
    const a = (i / fringeCount) * Math.PI * 2;
    const wave = Math.sin(a * 8) * 0.008;
    fringeGeos.push(
      transformGeo(
        beadCyl,
        new THREE.Vector3(Math.cos(a) * 0.204, 0.285 + wave, -Math.sin(a) * 0.204)
      )
    );
  }
  beadCyl.dispose();
  g.add(
    makeMergedMesh(
      mergeSafe(fringeGeos),
      {
        name: `${name}_Fringe`,
        color: 0xc9a35a,
        emissive: 0xffc66d,
        emissiveIntensity: nightMode ? 0.32 : 0.04,
        roughness: 0.65,
        metalness: 0.25,
        castShadow: false,
      },
      { style: 'pbr', category: 'raw', material: 'fabric', outlineWidth: 0.0 }
    )
  );

  // 上部フィニアル（飾りつまみ）
  const finial = H.lathe({
    name: `${name}_Finial`,
    points: [
      [0.001, 0.565],
      [0.095, 0.565],
      [0.095, 0.573],
      [0.018, 0.575],
      [0.022, 0.592],
      [0.014, 0.610],
      [0.004, 0.625],
      [0.001, 0.626],
    ],
    segments: 20,
    anchor: 'raw',
    color: 0xc59a4a,
    roughness: 0.28,
    metalness: 0.85,
    blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0012 },
  });
  g.add(finial);

  // 内部発光電球（outlineWidth: 0 で Toon 黒点防止）
  const bulb = H.sphere({
    name: `${name}_Bulb`,
    radius: 0.032,
    anchor: 'center',
    position: [0, 0.40, 0],
    color: 0xfff5cf,
    emissive: 0xffb848,
    emissiveIntensity: nightMode ? 3.2 : 0.8,
    roughness: 0.2,
    castShadow: false,
    blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0 },
  });
  g.add(bulb);

  H.groundTo(g, 0);
  return g;
}

/**
 * ティーセット（cupOnly: サイドテーブル用の半径 <= 0.072m 単体カップ＆ソーサー）
 */
export function buildTeaSet(H, { name = 'TeaSet', cupOnly = false } = {}) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const ceramicTex = createCeramicUrnTexture(H, '#f5eee2', '#9e7c58');

  const addCup = (parent, ox = 0, oz = 0, oy = 0, scale = 1) => {
    const cg = H.group(`${name}_CupGroup`);
    cg.position.set(ox, oy, oz);
    cg.scale.setScalar(scale);

    // ソーサー
    cg.add(
      H.lathe({
        name: `${name}_Saucer`,
        points: [
          [0.001, 0.0],
          [0.044, 0.0],
          [0.068, 0.013],
          [0.070, 0.017],
          [0.064, 0.018],
          [0.042, 0.007],
          [0.001, 0.006],
        ],
        segments: 24,
        anchor: 'raw',
        color: 0xf4ede2,
        roughness: 0.24,
        metalness: 0.06,
        blender: { style: 'pbr', category: 'raw', material: 'plastic', outlineWidth: 0.001 },
      })
    );

    // ティーカップ本体
    cg.add(
      H.lathe({
        name: `${name}_Cup`,
        points: [
          [0.001, 0.007],
          [0.025, 0.007],
          [0.029, 0.016],
          [0.040, 0.036],
          [0.044, 0.058],
          [0.040, 0.058],
          [0.036, 0.036],
          [0.023, 0.014],
          [0.001, 0.014],
        ],
        segments: 22,
        anchor: 'raw',
        color: 0xfbf6ec,
        roughness: 0.22,
        blender: { style: 'pbr', category: 'raw', material: 'plastic', outlineWidth: 0.001 },
      })
    );

    // 紅茶液面
    cg.add(
      H.cylinder({
        name: `${name}_TeaLiquid`,
        radius: 0.037,
        height: 0.004,
        anchor: 'center',
        position: [0, 0.046, 0],
        color: 0x6b3a1c,
        roughness: 0.14,
        metalness: 0.12,
        blender: { style: 'pbr', category: 'raw', material: 'plastic', outlineWidth: 0.0 },
      })
    );

    // ループ取っ手
    cg.add(
      H.orientedTube({
        name: `${name}_CupHandle`,
        points: [
          [0.040, 0.049, 0],
          [0.062, 0.049, 0],
          [0.064, 0.028, 0],
          [0.035, 0.021, 0],
        ],
        radii: [0.0048, 0.0052, 0.005, 0.0046],
        segments: 12,
        radialSegments: 8,
        anchor: 'raw',
        color: 0xc99c4a,
        roughness: 0.28,
        metalness: 0.82,
        blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0008 },
      })
    );
    parent.add(cg);
  };

  if (cupOnly) {
    addCup(g, 0, 0, 0, 0.96);
    H.groundTo(g, 0);
    return g;
  }

  // フルティーセット：縁付きシルバートレイ＋ティーポット＋シュガーポット＋カップ
  g.add(
    H.lathe({
      name: `${name}_Tray`,
      points: [
        [0.001, 0.0],
        [0.132, 0.0],
        [0.146, 0.013],
        [0.142, 0.018],
        [0.130, 0.008],
        [0.001, 0.008],
      ],
      segments: 32,
      anchor: 'raw',
      color: 0xc8c3b8,
      roughness: 0.24,
      metalness: 0.86,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0012 },
    })
  );

  // 壺型ティーポット（-0.035, 0.008, -0.022）
  const potG = H.group(`${name}_TeapotGroup`);
  potG.position.set(-0.038, 0.008, -0.022);
  potG.add(
    H.lathe({
      name: `${name}_TeapotBody`,
      points: [
        [0.001, 0.0],
        [0.044, 0.0],
        [0.038, 0.014],
        [0.068, 0.056],
        [0.064, 0.098],
        [0.040, 0.122],
        [0.048, 0.136],
        [0.042, 0.146],
        [0.024, 0.160],
        [0.012, 0.172],
        [0.015, 0.184],
        [0.001, 0.190],
      ],
      segments: 24,
      anchor: 'raw',
      map: ceramicTex,
      color: 0xffffff,
      roughness: 0.24,
      metalness: 0.08,
      blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0012 },
    })
  );
  // S字注ぎ口
  potG.add(
    H.orientedTube({
      name: `${name}_TeapotSpout`,
      points: [
        [0.056, 0.048, 0],
        [0.092, 0.072, 0],
        [0.106, 0.118, 0],
        [0.118, 0.126, 0],
      ],
      radii: [0.015, 0.011, 0.0085, 0.0075],
      segments: 12,
      radialSegments: 8,
      anchor: 'raw',
      color: 0xf4ede0,
      roughness: 0.24,
      blender: { style: 'pbr', category: 'raw', material: 'plastic', outlineWidth: 0.001 },
    })
  );
  // C字ハンドル
  potG.add(
    H.orientedTube({
      name: `${name}_TeapotHandle`,
      points: [
        [-0.046, 0.112, 0],
        [-0.092, 0.116, 0],
        [-0.100, 0.068, 0],
        [-0.058, 0.042, 0],
      ],
      radii: [0.008, 0.008, 0.0078, 0.0078],
      segments: 12,
      radialSegments: 8,
      anchor: 'raw',
      color: 0xc99c4a,
      roughness: 0.28,
      metalness: 0.82,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.001 },
    })
  );
  g.add(potG);

  // シュガーポット（蓋付き）
  g.add(
    H.lathe({
      name: `${name}_SugarPot`,
      points: [
        [0.001, 0.008],
        [0.026, 0.008],
        [0.036, 0.042],
        [0.030, 0.068],
        [0.024, 0.078],
        [0.008, 0.092],
        [0.001, 0.096],
      ],
      segments: 18,
      anchor: 'raw',
      position: [0.058, 0, -0.052],
      color: 0xc99c4a,
      roughness: 0.28,
      metalness: 0.85,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.001 },
    })
  );

  // カップ＆ソーサー
  addCup(g, 0.058, 0.054, 0.008, 0.86);

  H.groundTo(g, 0);
  return g;
}

// ---------------------------------------------------------------------------
// 6. 壁掛け燭台（ロココ調バックプレート・3本S字真鍮アーム・クリスタル・発光炎）
// ---------------------------------------------------------------------------

/**
 * 壁掛け3灯燭台（ローカル背面 Z = 0.003、前方向 +Z）
 */
export function buildWallSconce(H, { name = 'WallSconce', nightMode = false } = {}) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const giltTex = createGiltReliefTexture(H);
  const flameIntensity = nightMode ? 2.6 : 1.3;

  // ロココ調カルトゥーシュ型バックプレート（壁面接触許容）
  const plateShape = new THREE.Shape();
  plateShape.moveTo(0, -0.18);
  plateShape.bezierCurveTo(0.05, -0.16, 0.08, -0.09, 0.068, -0.02);
  plateShape.bezierCurveTo(0.095, 0.03, 0.092, 0.11, 0.052, 0.16);
  plateShape.quadraticCurveTo(0.024, 0.22, 0, 0.235);
  plateShape.quadraticCurveTo(-0.024, 0.22, -0.052, 0.16);
  plateShape.bezierCurveTo(-0.092, 0.11, -0.095, 0.03, -0.068, -0.02);
  plateShape.bezierCurveTo(-0.08, -0.09, -0.05, -0.16, 0, -0.18);

  const backplate = H.extrude({
    name: `${name}_Backplate`,
    shape: plateShape,
    depth: 0.026,
    centerDepth: false,
    bevelSize: 0.008,
    bevelThickness: 0.009,
    bevelSegments: 2,
    position: [0, 0, 0.003],
    anchor: 'raw',
    map: giltTex,
    color: 0xe6c884,
    roughness: 0.28,
    metalness: 0.85,
    blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0014 },
    spatial: { allowOverlap: true },
  });
  H.normalizeShapeUV(backplate);
  g.add(backplate);

  // ロココ調バックプレート上端の小スクロール飾り（左右対称）
  const scScrollL = H.orientedTube({
    name: `${name}_TopScroll_L`,
    points: [
      [0.015, 0.215, 0.024],
      [0.048, 0.225, 0.032],
      [0.072, 0.185, 0.026],
      [0.062, 0.142, 0.022],
    ],
    radii: [0.009, 0.011, 0.009, 0.007],
    segments: 12,
    radialSegments: 8,
    anchor: 'raw',
    color: 0xc49844,
    roughness: 0.28,
    metalness: 0.86,
    blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.001 },
  });
  g.add(scScrollL);
  g.add(H.mirrorX(scScrollL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 中央オーバル浮き彫りボス
  g.add(
    H.sphere({
      name: `${name}_Boss`,
      radius: 0.032,
      scale: [0.9, 1.35, 0.6],
      anchor: 'center',
      position: [0, -0.02, 0.034],
      color: 0xd9b05a,
      roughness: 0.25,
      metalness: 0.88,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.001 },
    })
  );

  // アーム・受け皿・ロウソク・炎・クリスタルドロップ結合用
  const brassGeos = [];
  const candleGeos = [];
  const flameGeos = [];
  const glassGeos = [];

  const bobecheProto = bakeMeshGeo(
    H.lathe({
      points: [
        [0.001, 0.0],
        [0.015, 0.0],
        [0.038, 0.008],
        [0.045, 0.018],
        [0.039, 0.022],
        [0.018, 0.012],
        [0.001, 0.010],
      ],
      segments: 14,
      anchor: 'raw',
    })
  );
  const candleProto = new THREE.CylinderGeometry(0.0105, 0.0115, 0.118, 10);
  candleProto.translate(0, 0.072, 0);
  const flameProto = bakeMeshGeo(
    H.lathe({
      points: [
        [0.0005, 0.0],
        [0.0095, 0.013],
        [0.011, 0.024],
        [0.006, 0.042],
        [0.0015, 0.056],
        [0.0005, 0.060],
      ],
      segments: 10,
      anchor: 'raw',
    })
  );
  flameProto.translate(0, 0.132, 0);
  const dropGeo = createCrystalDropGeometry({ radius: 0.011, height: 0.048, segments: 6 });

  const armConfigs = [
    {
      pts: [
        [0, -0.02, 0.034],
        [-0.075, -0.08, 0.085],
        [-0.142, -0.065, 0.148],
        [-0.15, 0.03, 0.168],
      ],
      tip: new THREE.Vector3(-0.15, 0.03, 0.168),
    },
    {
      pts: [
        [0, -0.02, 0.034],
        [0, -0.095, 0.115],
        [0, -0.07, 0.188],
        [0, 0.048, 0.205],
      ],
      tip: new THREE.Vector3(0, 0.048, 0.205),
    },
    {
      pts: [
        [0, -0.02, 0.034],
        [0.075, -0.08, 0.085],
        [0.142, -0.065, 0.148],
        [0.15, 0.03, 0.168],
      ],
      tip: new THREE.Vector3(0.15, 0.03, 0.168),
    },
  ];

  for (const cfg of armConfigs) {
    const arm = H.orientedTube({
      points: cfg.pts,
      radii: [0.011, 0.009, 0.0085, 0.010],
      segments: 14,
      radialSegments: 8,
      anchor: 'raw',
    });
    brassGeos.push(bakeMeshGeo(arm));
    brassGeos.push(transformGeo(bobecheProto, cfg.tip));
    candleGeos.push(transformGeo(candleProto, cfg.tip));
    flameGeos.push(transformGeo(flameProto, cfg.tip));
    // ボベッシュ外縁から明確にぶら下げるクリスタルドロップ（真鍮アームとの重なり解消）
    const isCenter = Math.abs(cfg.tip.x) < 0.01;
    const dropX = isCenter ? cfg.tip.x : cfg.tip.x + Math.sign(cfg.tip.x) * 0.032;
    const dropZ = isCenter ? cfg.tip.z + 0.032 : cfg.tip.z + 0.014;
    glassGeos.push(
      transformGeo(dropGeo, new THREE.Vector3(dropX, cfg.tip.y - 0.056, dropZ))
    );
  }
  // バックプレート下端にも1粒のクリスタルドロップを追加
  glassGeos.push(transformGeo(dropGeo, new THREE.Vector3(0, -0.232, 0.026), new THREE.Euler(), 1.15));

  bobecheProto.dispose();
  candleProto.dispose();
  flameProto.dispose();
  dropGeo.dispose();

  g.add(
    makeMergedMesh(
      mergeSafe(brassGeos),
      { name: `${name}_Arms`, color: 0xa67a32, roughness: 0.28, metalness: 0.86 },
      { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0012 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(candleGeos),
      { name: `${name}_Candles`, color: 0xebd9b8, roughness: 0.65 },
      { style: 'pbr', category: 'raw', material: 'plastic', outlineWidth: 0.0008 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(flameGeos),
      {
        name: `${name}_Flames`,
        color: 0xffc864,
        emissive: 0xff9826,
        emissiveIntensity: nightMode ? 3.2 : 1.5,
        roughness: 0.2,
        castShadow: false,
      },
      { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(glassGeos),
      {
        name: `${name}_Crystals`,
        color: 0x96aab8,
        roughness: 0.08,
        metalness: 0.42,
        transparent: true,
        opacity: 0.82,
        castShadow: false,
      },
      { style: 'pbr', category: 'raw', material: 'glass', outlineWidth: 0.0 }
    )
  );

  return g;
}

// ---------------------------------------------------------------------------
// 7. 花束・観葉植物・コーナー花台（球体塊の完全廃止・閉曲面リーフ＆多層バラ）
// ---------------------------------------------------------------------------

/**
 * クラシック足付き花瓶＋茎＋湾曲リーフ群＋多層カップ状バラ花束
 * 未スケール時の水平半径を <= 0.34m に抑えて壁際鏡干渉を防止
 */
export function buildFloralBouquetVase(
  H,
  { name = 'FloralBouquet', scale = 1.0, whiteOnly = false } = {}
) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  // 1) 足付きクラシック壺（H.lathe + 縦リブ＆草花 CanvasTexture）
  const vaseTex = createCeramicUrnTexture(H, whiteOnly ? '#e8e8e2' : '#dfe0d9', '#7b8c87');
  g.add(
    H.lathe({
      name: `${name}_Vase`,
      points: [
        [0.001, 0.0],
        [0.072, 0.0],
        [0.070, 0.014],
        [0.044, 0.032],
        [0.036, 0.056],
        [0.088, 0.105],
        [0.104, 0.155],
        [0.086, 0.205],
        [0.056, 0.228],
        [0.068, 0.258],
        [0.080, 0.272],
        [0.070, 0.274],
        [0.048, 0.242],
        [0.001, 0.238],
      ],
      segments: 28,
      map: vaseTex,
      color: 0xffffff,
      roughness: 0.32,
      metalness: 0.06,
      blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0014 },
    })
  );

  const rand = mulberry32(name.split('').reduce((acc, ch) => acc * 31 + ch.charCodeAt(0), 7919));

  const stemGeos = [];
  const leafDarkGeos = [];
  const leafLightGeos = [];
  const roseBuckets = whiteOnly
    ? {
        ivory: { color: 0xe6dcc0, inner: '#9c8d6a', outer: '#dcd0b0', edge: '#ece2c8', geos: [] },
        white: { color: 0xeaece2, inner: '#9aa890', outer: '#d6ded0', edge: '#edf0e6', geos: [] },
        sage: { color: 0xaabca0, inner: '#5a724a', outer: '#94ab82', edge: '#c0cfb4', geos: [] },
      }
    : {
        pink: { color: 0xc94262, inner: '#72142b', outer: '#c44260', edge: '#e07a92', geos: [] },
        blush: { color: 0xd87688, inner: '#923044', outer: '#cf687c', edge: '#e8a2b0', geos: [] },
        crimson: { color: 0x8a1830, inner: '#420612', outer: '#85162c', edge: '#b83c54', geos: [] },
        coral: { color: 0xcf5d58, inner: '#822420', outer: '#c9544e', edge: '#e48d88', geos: [] },
        cream: { color: 0xe8d4ae, inner: '#a6824e', outer: '#dec392', edge: '#f0dfc0', geos: [] },
      };
  const smallBlossomGeos = [];

  const leafDarkProto = createCurvedLeafGeometry({
    length: 0.16,
    width: 0.064,
    thickness: 0.0042,
    arch: 0.042,
    droop: 0.015,
    cup: 0.009,
    segL: 6,
    segW: 3,
  });
  const leafLightProto = createCurvedLeafGeometry({
    length: 0.145,
    width: 0.056,
    thickness: 0.004,
    arch: 0.048,
    droop: 0.012,
    cup: 0.008,
    segL: 6,
    segW: 3,
  });
  const roseProto = createLayeredRoseGeometry({ radius: 0.056, height: 0.048 });
  const blossomProto = createSmallBlossomGeometry({ radius: 0.023 });

  // 2) 花瓶の縦リブを見せるため口縁上から外向きに広げる湾曲リーフ（44枚）＋放射状の茎
  const leafCount = 44;
  for (let i = 0; i < leafCount; i++) {
    const ring = i < 18 ? 0 : i < 30 ? 1 : 2;
    const angle = (i * 2.39996) + rand() * 0.25;
    const baseR = 0.045 + ring * 0.012;
    const baseY = 0.262 + ring * 0.042;
    const tiltX =
      ring === 0
        ? 0.04 + rand() * 0.16
        : ring === 1
          ? -0.24 - rand() * 0.24
          : -0.68 - rand() * 0.34;
    const ls = 0.88 + rand() * 0.28 - ring * 0.06;

    const lPos = new THREE.Vector3(Math.sin(angle) * baseR, baseY, Math.cos(angle) * baseR);
    const lRot = new THREE.Euler(tiltX, angle, (rand() - 0.5) * 0.22, 'YXZ');
    const bucket = i % 2 === 0 ? leafDarkGeos : leafLightGeos;
    bucket.push(transformGeo(i % 2 === 0 ? leafDarkProto : leafLightProto, lPos, lRot, ls));

    // 茎を花瓶口内から葉方向へ接続
    const sTip = new THREE.Vector3(
      Math.sin(angle) * (0.09 + ring * 0.014),
      0.285 + ring * 0.036,
      Math.cos(angle) * (0.09 + ring * 0.014)
    );
    const stem = H.orientedTube({
      points: [
        [0, 0.20, 0],
        [sTip.x * 0.5, 0.25, sTip.z * 0.5],
        [sTip.x, sTip.y, sTip.z],
      ],
      radii: [0.0045, 0.004, 0.0032],
      segments: 5,
      radialSegments: 5,
      anchor: 'raw',
    });
    stemGeos.push(bakeMeshGeo(stem));
  }

  // 3) 多層カップ状バラ花冠（24輪・半径 <= 0.28m で余裕をもって収める）
  const bucketKeys = Object.keys(roseBuckets);
  const roseCount = 24;
  for (let i = 0; i < roseCount; i++) {
    const t = (i + 0.5) / roseCount;
    const phi = Math.acos(1 - t * 0.72); // ドーム上半球
    const theta = i * 2.39996 + rand() * 0.2;
    const domeR = 0.165 + rand() * 0.045;
    const px = Math.sin(phi) * Math.sin(theta) * domeR * 1.15;
    const pz = Math.sin(phi) * Math.cos(theta) * domeR * 1.02;
    const py = 0.285 + Math.cos(phi) * 0.195 + (rand() - 0.5) * 0.025;

    // 外向き法線方向へ花冠の +Y 軸を向ける
    const normalDir = new THREE.Vector3(px, py - 0.25, pz).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normalDir);
    const euler = new THREE.Euler().setFromQuaternion(quat);
    euler.z += (rand() - 0.5) * 0.5;

    const key = bucketKeys[i % bucketKeys.length];
    const rs = 0.78 + rand() * 0.42;
    roseBuckets[key].geos.push(transformGeo(roseProto, new THREE.Vector3(px, py, pz), euler, rs));

    // 花までの茎
    const stem = H.orientedTube({
      points: [
        [0, 0.20, 0],
        [px * 0.55, (0.24 + py) * 0.5, pz * 0.55],
        [px * 0.92, py - 0.015, pz * 0.92],
      ],
      radii: [0.0045, 0.004, 0.0032],
      segments: 5,
      radialSegments: 5,
      anchor: 'raw',
    });
    stemGeos.push(bakeMeshGeo(stem));
  }

  // 4) 小花アクセント（5弁カップ花・30輪）
  for (let i = 0; i < 30; i++) {
    const t = (i + 0.5) / 30;
    const phi = Math.acos(1 - t * 0.85);
    const theta = i * 2.39996 + 0.65;
    const r = 0.195 + rand() * 0.06;
    const px = Math.sin(phi) * Math.sin(theta) * r * 1.12;
    const pz = Math.sin(phi) * Math.cos(theta) * r * 0.98;
    const py = 0.28 + Math.cos(phi) * 0.22;
    const normalDir = new THREE.Vector3(px, py - 0.24, pz).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), normalDir);
    smallBlossomGeos.push(
      transformGeo(blossomProto, new THREE.Vector3(px, py, pz), new THREE.Euler().setFromQuaternion(quat), 0.8 + rand() * 0.45)
    );
  }

  leafDarkProto.dispose();
  leafLightProto.dispose();
  roseProto.dispose();
  blossomProto.dispose();

  // マテリアル単位結合（白飛びを防ぎ深みのあるグリーン・ローズ発色へ）
  const leafDarkTex = createLeafTexture(H, '#1f4222', '#4c7a40');
  const leafLightTex = createLeafTexture(H, '#366332', '#70a354');

  g.add(
    makeMergedMesh(
      mergeSafe(stemGeos),
      { name: `${name}_Stems`, color: 0x264723, roughness: 0.72 },
      { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(leafDarkGeos),
      { name: `${name}_LeavesDark`, map: leafDarkTex, color: 0xffffff, roughness: 0.64 },
      { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0012 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(leafLightGeos),
      { name: `${name}_LeavesLight`, map: leafLightTex, color: 0xffffff, roughness: 0.62 },
      { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0012 }
    )
  );
  for (const [key, b] of Object.entries(roseBuckets)) {
    const pTex = createPetalTexture(H, b.inner, b.outer, b.edge);
    g.add(
      makeMergedMesh(
        mergeSafe(b.geos),
        { name: `${name}_Roses_${key}`, map: pTex, color: 0xffffff, roughness: 0.58 },
        { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0012 }
      )
    );
  }
  g.add(
    makeMergedMesh(
      mergeSafe(smallBlossomGeos),
      { name: `${name}_SmallBlossoms`, color: 0xf4eddc, roughness: 0.58 },
      { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0 }
    )
  );

  // 未スケール半径安全ガード（壁際鏡との接触防止）
  const bbox = new THREE.Box3().setFromObject(g);
  const maxR = Math.max(Math.abs(bbox.min.x), Math.abs(bbox.max.x), Math.abs(bbox.min.z), Math.abs(bbox.max.z));
  if (maxR > 0.34) {
    const clampS = 0.34 / maxR;
    g.children.forEach((ch) => {
      ch.scale.multiplyScalar(clampS);
      ch.position.multiplyScalar(clampS);
    });
  }

  g.scale.setScalar(scale);
  H.groundTo(g, 0);
  return g;
}

/**
 * コンソール上の観葉植物（item_plants.jpg 準拠・3鉢個性作り分け・球体塊ゼロ）
 * 隣接鉢・壁・鏡と干渉しないよう X ∈ [-0.20, +0.20], -Z >= -0.195 を厳守
 */
export function buildPottedPlant(
  H,
  { name = 'PottedPlant', potColor = 0xb8c4c2, whiteBlossoms = false } = {}
) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const hexStr = `#${new THREE.Color(potColor).getHexString()}`;
  const potTex = createCeramicUrnTexture(H, hexStr, '#5c6b70');

  const isPalm = name.includes('Plant_R');

  // 1) 足付きクラシック陶器鉢（種類別にフォルムを変化）
  const potPts = whiteBlossoms
    ? [
        [0.001, 0.0],
        [0.068, 0.0],
        [0.064, 0.015],
        [0.044, 0.032],
        [0.072, 0.056],
        [0.098, 0.115],
        [0.104, 0.165],
        [0.094, 0.172],
        [0.001, 0.162],
      ]
    : isPalm
      ? [
          [0.001, 0.0],
          [0.060, 0.0],
          [0.056, 0.018],
          [0.038, 0.036],
          [0.066, 0.078],
          [0.092, 0.155],
          [0.102, 0.192],
          [0.090, 0.198],
          [0.001, 0.186],
        ]
      : [
          [0.001, 0.0],
          [0.074, 0.0],
          [0.076, 0.018],
          [0.096, 0.058],
          [0.108, 0.118],
          [0.098, 0.168],
          [0.106, 0.184],
          [0.094, 0.186],
          [0.001, 0.176],
        ];
  const soilY = whiteBlossoms ? 0.16 : isPalm ? 0.182 : 0.172;

  g.add(
    H.lathe({
      name: `${name}_Pot`,
      points: potPts,
      segments: 26,
      map: potTex,
      color: 0xffffff,
      roughness: 0.36,
      metalness: 0.05,
      blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0014 },
    })
  );

  // 土面
  g.add(
    H.cylinder({
      name: `${name}_Soil`,
      radius: 0.088,
      height: 0.016,
      anchor: 'center',
      position: [0, soilY, 0],
      color: 0x3b2c1e,
      roughness: 0.94,
      blender: { style: 'pbr', category: 'raw', material: 'ground', outlineWidth: 0.0 },
    })
  );

  const rand = mulberry32(name.split('').reduce((acc, ch) => acc * 29 + ch.charCodeAt(0), 104729));
  const leafDarkGeos = [];
  const leafLightGeos = [];
  const stemGeos = [];
  const blossomGeos = [];

  if (whiteBlossoms) {
    // 中央鉢：丸み尖り葉＋上向き濃緑リーフ＋白い5弁小花クラスター（item_plants.jpg 中央）
    const lProto = createCurvedLeafGeometry({
      length: 0.125,
      width: 0.056,
      thickness: 0.0038,
      arch: 0.038,
      droop: 0.022,
      cup: 0.008,
      segL: 6,
      segW: 3,
    });
    const bProto = createSmallBlossomGeometry({ radius: 0.022 });

    for (let i = 0; i < 36; i++) {
      const ring = i < 14 ? 0 : i < 26 ? 1 : 2;
      const a = i * 2.39996 + rand() * 0.25;
      const tiltX =
        ring === 0
          ? 0.42 + rand() * 0.20
          : ring === 1
            ? -0.05 - rand() * 0.24
            : -0.55 - rand() * 0.28;
      const rOff = ring === 2 ? 0.048 : 0.034;
      const pos = new THREE.Vector3(
        Math.sin(a) * rOff,
        soilY + 0.024 + ring * 0.038,
        Math.cos(a) * rOff
      );
      const rot = new THREE.Euler(tiltX, a, (rand() - 0.5) * 0.22, 'YXZ');
      (i % 2 === 0 ? leafDarkGeos : leafLightGeos).push(
        transformGeo(lProto, pos, rot, 0.88 + rand() * 0.26)
      );
    }
    for (let i = 0; i < 32; i++) {
      const t = (i + 0.5) / 32;
      const phi = Math.acos(1 - t * 0.78);
      const theta = i * 2.39996 + 0.4;
      const r = 0.092 + rand() * 0.036;
      const px = Math.sin(phi) * Math.sin(theta) * r;
      const pz = Math.sin(phi) * Math.cos(theta) * r;
      const py = soilY + 0.058 + Math.cos(phi) * 0.145;
      const nDir = new THREE.Vector3(px, py - soilY, pz).normalize();
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), nDir);
      blossomGeos.push(
        transformGeo(
          bProto,
          new THREE.Vector3(px, py, pz),
          new THREE.Euler().setFromQuaternion(q),
          0.78 + rand() * 0.36
        )
      );
    }
    lProto.dispose();
    bProto.dispose();
  } else if (isPalm) {
    // 右鉢：細長い剣状・シダ／ヤシ系（上方向へ高く反り広がる爽やかなシルエット）
    const frondProto = createCurvedLeafGeometry({
      length: 0.275,
      width: 0.040,
      thickness: 0.0034,
      arch: 0.088,
      droop: 0.052,
      cup: 0.007,
      widthPower: 0.60,
      tipSharp: 1.5,
      segL: 8,
      segW: 3,
    });
    for (let i = 0; i < 34; i++) {
      const ring = i < 12 ? 0 : i < 24 ? 1 : 2;
      const a = i * 2.39996 + rand() * 0.2;
      const rOff = 0.014 + ring * 0.008;
      const tiltX =
        ring === 0
          ? -0.38 - rand() * 0.18
          : ring === 1
            ? -0.78 - rand() * 0.22
            : -1.12 - rand() * 0.18;
      const pos = new THREE.Vector3(
        Math.sin(a) * rOff,
        soilY + 0.025 + ring * 0.028,
        Math.cos(a) * rOff
      );
      const rot = new THREE.Euler(tiltX, a, (rand() - 0.5) * 0.22, 'YXZ');
      const s = ring === 0 ? 0.96 : ring === 1 ? 1.02 : 0.98;
      (i % 2 === 0 ? leafDarkGeos : leafLightGeos).push(
        transformGeo(frondProto, pos, rot, s * (0.94 + rand() * 0.16))
      );

      const stem = H.orientedTube({
        points: [
          [pos.x * 0.4, soilY, pos.z * 0.4],
          [pos.x, pos.y + 0.04, pos.z],
        ],
        radii: [0.0038, 0.0028],
        segments: 4,
        radialSegments: 5,
        anchor: 'raw',
      });
      stemGeos.push(bakeMeshGeo(stem));
    }
    frondProto.dispose();
  } else {
    // 左鉢：幅広で艶のある熱帯観葉（槍型・22枚・力強く上へ反る）
    const broadProto = createCurvedLeafGeometry({
      length: 0.23,
      width: 0.090,
      thickness: 0.0042,
      arch: 0.068,
      droop: 0.036,
      cup: 0.013,
      widthPower: 0.66,
      tipSharp: 1.25,
      segL: 7,
      segW: 4,
    });
    for (let i = 0; i < 22; i++) {
      const ring = i < 9 ? 0 : i < 16 ? 1 : 2;
      const a = i * 2.39996 + rand() * 0.22;
      const tiltX =
        ring === 0
          ? -0.28 - rand() * 0.18
          : ring === 1
            ? -0.68 - rand() * 0.20
            : -1.04 - rand() * 0.18;
      const rOff = 0.016 + ring * 0.008;
      const pos = new THREE.Vector3(
        Math.sin(a) * rOff,
        soilY + 0.028 + ring * 0.032,
        Math.cos(a) * rOff
      );
      const rot = new THREE.Euler(tiltX, a, (rand() - 0.5) * 0.22, 'YXZ');
      (i % 2 === 0 ? leafDarkGeos : leafLightGeos).push(
        transformGeo(broadProto, pos, rot, 0.90 + rand() * 0.20 - ring * 0.04)
      );
      const stem = H.orientedTube({
        points: [
          [pos.x * 0.35, soilY, pos.z * 0.35],
          [pos.x * 1.15, pos.y + 0.05, pos.z * 1.15],
        ],
        radii: [0.0052, 0.0038],
        segments: 4,
        radialSegments: 6,
        anchor: 'raw',
      });
      stemGeos.push(bakeMeshGeo(stem));
    }
    broadProto.dispose();
  }

  const leafDarkTex = createLeafTexture(H, '#1e4220', '#4f7d40');
  const leafLightTex = createLeafTexture(H, '#366530', '#79ad59');

  if (stemGeos.length > 0) {
    g.add(
      makeMergedMesh(
        mergeSafe(stemGeos),
        { name: `${name}_Stems`, color: 0x355830, roughness: 0.72 },
        { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0 }
      )
    );
  }
  g.add(
    makeMergedMesh(
      mergeSafe(leafDarkGeos),
      { name: `${name}_LeavesDark`, map: leafDarkTex, color: 0xffffff, roughness: 0.62 },
      { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0012 }
    )
  );
  g.add(
    makeMergedMesh(
      mergeSafe(leafLightGeos),
      { name: `${name}_LeavesLight`, map: leafLightTex, color: 0xffffff, roughness: 0.60 },
      { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0012 }
    )
  );
  if (blossomGeos.length > 0) {
    g.add(
      makeMergedMesh(
        mergeSafe(blossomGeos),
        { name: `${name}_WhiteBlossoms`, color: 0xfbfaf2, roughness: 0.56 },
        { style: 'pbr', category: 'organic', material: 'custom', outlineWidth: 0.0 }
      )
    );
  }

  // 安全クリアランス強制クランプ（水平方向 X/Z のみ縮め、高さ Y と発生位置 Y は維持！）
  const box = new THREE.Box3().setFromObject(g);
  const maxX = Math.max(Math.abs(box.min.x), Math.abs(box.max.x));
  const maxNegZ = Math.abs(box.min.z);
  const overFactor = Math.max(maxX / 0.195, maxNegZ / 0.19, 1.0);
  if (overFactor > 1.0) {
    const k = 1.0 / overFactor;
    g.children.forEach((ch) => {
      if (ch.name.endsWith('_Pot') || ch.name.endsWith('_Soil')) return;
      ch.scale.x *= k;
      ch.scale.z *= k;
      ch.position.x *= k;
      ch.position.z *= k;
    });
  }

  H.groundTo(g, 0);
  return g;
}

/**
 * 南東コーナー観葉植物スタンド（LightingDecorGroup 唯一の床接地オブジェクト）
 * 3本猫脚ウォルナット花台＋足付き鉢＋細長い反り葉ヤシ／シダ（半径 <= 0.36m）
 */
export function buildCornerPlantStand(H) {
  const g = H.group('CornerPlantStand');
  g.userData.spatial = { ignoreInternalOverlap: true };

  // 1) ウォルナット支柱＆天板皿（H.lathe）
  g.add(
    H.lathe({
      name: 'PlantStand_Column',
      points: [
        [0.001, 0.14],
        [0.052, 0.14],
        [0.058, 0.22],
        [0.036, 0.32],
        [0.050, 0.44],
        [0.034, 0.56],
        [0.088, 0.62],
        [0.185, 0.648],
        [0.195, 0.668],
        [0.178, 0.676],
        [0.001, 0.672],
      ],
      segments: 26,
      anchor: 'raw',
      color: 0x5c3c24,
      roughness: 0.42,
      metalness: 0.08,
      blender: { style: 'pbr', category: 'raw', material: 'wood', outlineWidth: 0.0014 },
    })
  );

  // 2) 3本S字猫脚（rotation.y 放射配置・負スケール不使用）
  const legGeos = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    const leg = H.orientedTube({
      points: [
        [0.042, 0.24, 0],
        [0.11, 0.22, 0],
        [0.165, 0.12, 0],
        [0.215, 0.018, 0],
        [0.23, 0.012, 0],
      ],
      radii: [0.022, 0.020, 0.016, 0.014, 0.012],
      segments: 14,
      radialSegments: 8,
      anchor: 'raw',
    });
    legGeos.push(bakeMeshGeo(leg, new THREE.Matrix4().makeRotationY(a)));
  }
  g.add(
    makeMergedMesh(
      mergeSafe(legGeos),
      { name: 'PlantStand_Legs', color: 0x563720, roughness: 0.44, metalness: 0.06 },
      { style: 'pbr', category: 'raw', material: 'wood', outlineWidth: 0.0014 }
    )
  );

  // 3) 鉢＆放射状に反り広がるヤシ／シダ葉群
  const plant = buildPottedPlant(H, {
    name: 'CornerStand_Plant_R',
    potColor: 0xc2cbc4,
    whiteBlossoms: false,
  });
  plant.scale.setScalar(1.38);
  plant.position.set(0, 0.672, 0);
  g.add(plant);

  H.groundTo(g, 0);
  return g;
}

// ---------------------------------------------------------------------------
// 8. 卓上小物（アンティーク地球儀・洋書・置時計）
// ---------------------------------------------------------------------------

/**
 * アンティーク地球儀（H.lathe 木台座・真鍮半円子午線・古地図テクスチャ・地軸23.5°）
 * 暖炉鏡干渉防止のため未スケール最大半径 <= 0.125m を厳守
 */
export function buildAntiqueGlobe(H, { name = 'AntiqueGlobe' } = {}) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  // 台座（H.lathe）
  g.add(
    H.lathe({
      name: `${name}_Stand`,
      points: [
        [0.001, 0.0],
        [0.088, 0.0],
        [0.085, 0.015],
        [0.068, 0.026],
        [0.036, 0.044],
        [0.024, 0.082],
        [0.038, 0.104],
        [0.022, 0.122],
        [0.001, 0.124],
      ],
      segments: 24,
      color: 0x62442a,
      roughness: 0.42,
      metalness: 0.12,
      blender: { style: 'pbr', category: 'raw', material: 'wood', outlineWidth: 0.0012 },
    })
  );

  // 真鍮半円子午線アーム＋上部飾りつまみ（重厚なアンティーク真鍮）
  const meridianPts = [];
  for (let i = 0; i <= 16; i++) {
    const a = -Math.PI * 0.5 + (i / 16) * Math.PI;
    meridianPts.push([Math.cos(a) * 0.118, 0.255 + Math.sin(a) * 0.118, 0]);
  }
  g.add(
    H.orientedTube({
      name: `${name}_Meridian`,
      points: meridianPts,
      radii: [0.0085, 0.0085],
      segments: 22,
      radialSegments: 8,
      anchor: 'raw',
      color: 0x9e742c,
      roughness: 0.28,
      metalness: 0.86,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.001 },
    })
  );
  // 下部受け座クレードルリング
  g.add(
    H.lathe({
      name: `${name}_CradleRing`,
      points: [
        [0.022, 0.128],
        [0.044, 0.138],
        [0.046, 0.146],
        [0.026, 0.148],
        [0.022, 0.128],
      ],
      segments: 20,
      anchor: 'raw',
      color: 0x9e742c,
      roughness: 0.28,
      metalness: 0.86,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0008 },
    })
  );
  // 下端接続ネック
  g.add(
    H.cylinder({
      name: `${name}_Neck`,
      radius: 0.010,
      height: 0.024,
      anchor: 'center',
      position: [0, 0.132, 0],
      color: 0xc29a48,
      roughness: 0.28,
      metalness: 0.86,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0008 },
    })
  );
  // 上部フィニアル
  g.add(
    H.lathe({
      name: `${name}_Finial`,
      points: [
        [0.001, 0.370],
        [0.012, 0.376],
        [0.008, 0.394],
        [0.001, 0.405],
      ],
      segments: 12,
      anchor: 'raw',
      color: 0xc29a48,
      roughness: 0.28,
      metalness: 0.86,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0008 },
    })
  );

  // 地軸 23.5° 傾斜軸ピン＆古地図地球儀球
  const axisGroup = H.group(`${name}_AxisGroup`);
  axisGroup.position.set(0, 0.255, 0);
  axisGroup.rotation.z = THREE.MathUtils.degToRad(23.5);

  axisGroup.add(
    H.cylinder({
      name: `${name}_AxisPin`,
      radius: 0.0045,
      height: 0.236,
      anchor: 'center',
      color: 0xb89042,
      roughness: 0.28,
      metalness: 0.86,
      blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0 },
    })
  );
  axisGroup.add(
    H.sphere({
      name: `${name}_Sphere`,
      radius: 0.102,
      widthSegments: 28,
      heightSegments: 20,
      anchor: 'center',
      map: createAntiqueGlobeTexture(H),
      color: 0xffffff,
      roughness: 0.46,
      metalness: 0.08,
      blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0012 },
    })
  );
  g.add(axisGroup);

  H.groundTo(g, 0);
  return g;
}

/**
 * 積み重ね洋書（上下表紙ボード・丸背表紙・金背バンド・クリーム色ページ小口）
 */
export function buildBookStack(H, { name = 'BookStack', colors = [0x3d5c3a, 0x6c2f29] } = {}) {
  const g = H.group(name);
  g.userData.spatial = { ignoreInternalOverlap: true };

  const pageTex = createBookPageTexture(H);
  let y = 0;

  colors.forEach((col, i) => {
    const bw = 0.24 - i * 0.022;
    const bh = 0.036;
    const bd = 0.175 - i * 0.016;
    const bk = H.group(`${name}_Book_${i}`);
    bk.position.set((i % 2 === 0 ? 1 : -1) * 0.006 * i, y, 0);
    bk.rotation.y = i * 0.24 - 0.1;

    // 下表紙
    bk.add(
      H.roundedBox({
        name: `${name}_BotCover_${i}`,
        w: bw,
        h: 0.005,
        d: bd,
        radius: 0.0015,
        position: [0, 0, 0],
        color: col,
        roughness: 0.68,
        blender: { style: 'pbr', category: 'raw', material: 'fabric', outlineWidth: 0.0008 },
      })
    );
    // ページ小口ブロック（表紙よりわずかに控えめ）
    bk.add(
      H.box({
        name: `${name}_Pages_${i}`,
        w: bw - 0.012,
        h: bh - 0.010,
        d: bd - 0.014,
        position: [0.003, 0.005, 0],
        map: pageTex,
        color: 0xffffff,
        roughness: 0.85,
        blender: { style: 'pbr', category: 'raw', material: 'custom', outlineWidth: 0.0 },
      })
    );
    // 上表紙
    bk.add(
      H.roundedBox({
        name: `${name}_TopCover_${i}`,
        w: bw,
        h: 0.005,
        d: bd,
        radius: 0.0015,
        position: [0, bh - 0.005, 0],
        color: col,
        roughness: 0.68,
        blender: { style: 'pbr', category: 'raw', material: 'fabric', outlineWidth: 0.0008 },
      })
    );
    // 丸背表紙（-X 側）
    bk.add(
      H.cylinder({
        name: `${name}_Spine_${i}`,
        radius: bh * 0.52,
        height: bd,
        anchor: 'center',
        rotation: [Math.PI * 0.5, 0, 0],
        position: [-bw * 0.5 + 0.003, bh * 0.5, 0],
        color: col,
        roughness: 0.64,
        blender: { style: 'pbr', category: 'raw', material: 'fabric', outlineWidth: 0.0008 },
      })
    );
    // 背表紙の金バンド（4本）
    [-0.36, -0.14, 0.14, 0.36].forEach((kz, bi) => {
      bk.add(
        H.cylinder({
          name: `${name}_GoldBand_${i}_${bi}`,
          radius: bh * 0.55,
          height: 0.006,
          anchor: 'center',
          rotation: [Math.PI * 0.5, 0, 0],
          position: [-bw * 0.5 + 0.003, bh * 0.5, bd * kz],
          color: 0xc9a04a,
          roughness: 0.3,
          metalness: 0.85,
          blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0 },
        })
      );
    });

    g.add(bk);
    y += bh;
  });

  H.groundTo(g, 0);
  return g;
}

/**
 * アーチ型木枠置時計（ステップ台座・彫刻ケース・真鍮ベゼル・512px ローマ数字文字盤）
 * 奥行 <= 0.13m で壁鏡干渉を回避
 */
export function buildMantelClock(H) {
  const g = H.group('MantelClock');
  g.userData.spatial = { ignoreInternalOverlap: true };

  // 1) ステップ台座
  g.add(
    H.roundedBox({
      name: 'Clock_BasePlinth',
      w: 0.33,
      h: 0.032,
      d: 0.125,
      radius: 0.006,
      position: [0, 0.012, 0],
      color: 0x4b2f1b,
      roughness: 0.4,
      metalness: 0.08,
      blender: { style: 'pbr', category: 'raw', material: 'wood', outlineWidth: 0.0012 },
    })
  );

  // 真鍮丸足（4箇所）
  const footOffsets = [
    [-0.135, 0.035],
    [0.135, 0.035],
    [-0.135, -0.035],
    [0.135, -0.035],
  ];
  footOffsets.forEach(([fx, fz], idx) => {
    g.add(
      H.sphere({
        name: `Clock_Foot_${idx}`,
        radius: 0.012,
        scale: [1.1, 0.72, 1.1],
        anchor: 'center',
        position: [fx, 0.009, fz],
        color: 0xc29a48,
        roughness: 0.28,
        metalness: 0.85,
        blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.0 },
      })
    );
  });

  // 2) アーチ本体ケース
  const clockShape = new THREE.Shape();
  clockShape.moveTo(-0.142, 0.042);
  clockShape.lineTo(0.142, 0.042);
  clockShape.bezierCurveTo(0.142, 0.14, 0.125, 0.20, 0.112, 0.235);
  clockShape.quadraticCurveTo(0.088, 0.33, 0, 0.345);
  clockShape.quadraticCurveTo(-0.088, 0.33, -0.112, 0.235);
  clockShape.bezierCurveTo(-0.125, 0.20, -0.142, 0.14, -0.142, 0.042);
  clockShape.closePath();

  g.add(
    H.extrude({
      name: 'Clock_Body',
      shape: clockShape,
      depth: 0.095,
      bevelSize: 0.009,
      bevelThickness: 0.009,
      bevelSegments: 2,
      anchor: 'raw',
      color: 0x56361f,
      roughness: 0.38,
      metalness: 0.08,
      blender: { style: 'pbr', category: 'raw', material: 'wood', outlineWidth: 0.0012 },
    })
  );

  // 3) 真鍮ベゼルリング（時計枠）
  const bezel = H.lathe({
    name: 'Clock_Bezel',
    points: [
      [0.072, -0.008],
      [0.086, -0.008],
      [0.088, 0.008],
      [0.076, 0.014],
      [0.072, 0.010],
      [0.072, -0.008],
    ],
    segments: 32,
    anchor: 'center',
    rotation: [Math.PI * 0.5, 0, 0],
    position: [0, 0.185, 0.060],
    color: 0xc9a04a,
    roughness: 0.26,
    metalness: 0.88,
    blender: { style: 'pbr', category: 'raw', material: 'metal', outlineWidth: 0.001 },
  });
  g.add(bezel);

  // 4) 文字盤（+Z正面を向く CircleGeometry で回転不要・正立 UV 保証）
  const dialTex = createClockDialTexture(H);
  const dialGeo = new THREE.CircleGeometry(0.074, 32);
  const dialMat = new THREE.MeshStandardMaterial({
    map: dialTex,
    color: 0xffffff,
    roughness: 0.45,
    metalness: 0.02,
  });
  const dialMesh = new THREE.Mesh(dialGeo, dialMat);
  dialMesh.name = 'Clock_Dial';
  dialMesh.position.set(0, 0.185, 0.061);
  dialMesh.castShadow = false;
  dialMesh.receiveShadow = true;
  dialMesh.userData.blender = {
    style: 'pbr',
    category: 'raw',
    material: 'custom',
    outlineWidth: 0.0,
  };
  g.add(dialMesh);

  // 前面ガラスカバー（文字盤の視認性を損なわない低不透明度）
  g.add(
    H.cylinder({
      name: 'Clock_Glass',
      radius: 0.074,
      height: 0.002,
      anchor: 'center',
      rotation: [Math.PI * 0.5, 0, 0],
      position: [0, 0.185, 0.065],
      color: 0xeaf4fa,
      transparent: true,
      opacity: 0.10,
      roughness: 0.08,
      metalness: 0.1,
      castShadow: false,
      blender: { style: 'pbr', category: 'raw', material: 'glass', outlineWidth: 0.0 },
    })
  );

  H.groundTo(g, 0);
  return g;
}

// ---------------------------------------------------------------------------
// 9. シーン内ライト構築（nightMode で夜景 / 比較確認用照明を切替）
// ---------------------------------------------------------------------------

/**
 * シーン内ライト構築
 */
export function buildSceneLights(layout, nightMode) {
  const lightsGroup = new THREE.Group();
  lightsGroup.name = 'SalonLightsGroup';

  if (nightMode) {
    // 夜景モード：暗い青灰色の環境光ベース上で暖色キャンドル＆ランプの光輪を際立たせる
    for (const src of layout.lighting.sources) {
      if (src.type === 'point') {
        const isChandelier = src.id.includes('chandelier');
        const isFireplace = src.id.includes('fireplace');
        const col = isChandelier ? 0xffb85c : isFireplace ? 0xff6d1c : 0xffc06a;
        const inten = isChandelier ? 9.5 : isFireplace ? 3.8 : 3.2;
        const dist = isChandelier ? 10.5 : isFireplace ? 3.8 : 4.0;
        const decay = isChandelier ? 1.85 : isFireplace ? 1.85 : 1.9;
        const pl = new THREE.PointLight(col, inten, dist, decay);
        pl.name = src.id;
        pl.position.set(src.pos[0], src.pos[1], src.pos[2]);
        pl.castShadow = Boolean(src.castShadow);
        if (pl.castShadow) {
          pl.shadow.mapSize.set(1024, 1024);
          pl.shadow.bias = -0.0015;
          pl.shadow.normalBias = 0.02;
        }
        lightsGroup.add(pl);

        if (isChandelier) {
          const bounce = new THREE.PointLight(0xffb454, 1.8, 6.5, 2.0);
          bounce.name = 'light_chandelier_ceiling_bounce';
          bounce.position.set(0, 4.95, 0);
          lightsGroup.add(bounce);
        }
      } else if (src.type === 'point_group') {
        const sconces = layout.placements.filter((p) => p.type === 'wall_sconce');
        for (const sc of sconces) {
          const nx = Math.sin(sc.rotY || 0) * 0.22;
          const nz = Math.cos(sc.rotY || 0) * 0.22;
          const pl = new THREE.PointLight(0xffaa44, 2.2, 3.0, 1.95);
          pl.name = `light_${sc.id}`;
          pl.position.set(sc.pos[0] + nx, sc.pos[1] + 0.14, sc.pos[2] + nz);
          lightsGroup.add(pl);
        }
      }
    }
  } else {
    // 比較・構造確認用の均質ソフト室内ライト（白飛び防止）
    const main = new THREE.PointLight(0xffebd0, 5.5, 22, 1.4);
    main.name = 'light_day_center';
    main.position.set(0, 4.3, 0);
    lightsGroup.add(main);

    const fills = [
      [-2.8, 3.6, -2.0],
      [2.8, 3.6, -2.0],
      [-2.6, 3.6, 2.4],
      [2.6, 3.6, 2.4],
      [-5.6, 4.2, 1.2],
    ];
    fills.forEach(([x, y, z], idx) => {
      const fl = new THREE.PointLight(0xffe8cc, 2.0, 14, 1.5);
      fl.name = `light_day_fill_${idx}`;
      fl.position.set(x, y, z);
      lightsGroup.add(fl);
    });
  }

  return lightsGroup;
}
