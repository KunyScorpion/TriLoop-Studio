import * as THREE from 'three';
import { buildHeadAndHair } from './parts/head_hair.js';

/**
 * シーンメタデータ（ツールバー切替UI・自動登録用）
 */
export const sceneMeta = {
  id: 'dragon_santa',
  name: 'ドラゴンサンタ (Sandra)',
  category: 'character',
  description: 'アニメ調ドラゴンサンタキャラクター',
};

/**
 * 調整可能なモデルパラメータ（lil-gui へ自動公開）
 */
export const defaultParams = {
  gaoExpression: true,
  hairColor: '#f09986',
  skinColor: '#fde2d2',
  outfitRed: '#c83c38',
  furColor: '#f7f5f6',
  dragonRed: '#cf4a40',
  wingMembrane: '#eca399',
  eyeColor: '#e8c444',
  wingSpread: 1.0,
};

// =====================================================================
// 内部ユーティリティ（向き確定チューブ・閉じた翼膜パネル・法線平滑化）
// =====================================================================

function sampleNumericArray(arr, t, fallback = 0.03) {
  if (typeof arr === 'number') return arr;
  if (!Array.isArray(arr) || arr.length === 0) return fallback;
  if (arr.length === 1) return arr[0];
  const f = THREE.MathUtils.clamp(t, 0, 1) * (arr.length - 1);
  const i = Math.floor(f);
  const frac = f - i;
  const a = arr[i];
  const b = arr[Math.min(i + 1, arr.length - 1)];
  return a + (b - a) * frac;
}

function smoothTubeSeamNormals(geometry, ringCount, radialSegments) {
  const normalAttr = geometry.attributes.normal;
  if (!normalAttr) return;
  const ringStride = radialSegments + 1;
  const n0 = new THREE.Vector3();
  const nEnd = new THREE.Vector3();

  for (let i = 0; i < ringCount; i++) {
    const idx0 = i * ringStride;
    const idxEnd = idx0 + radialSegments;
    n0.fromBufferAttribute(normalAttr, idx0);
    nEnd.fromBufferAttribute(normalAttr, idxEnd);
    n0.add(nEnd);
    if (n0.lengthSq() > 1e-12) {
      n0.normalize();
      normalAttr.setXYZ(idx0, n0.x, n0.y, n0.z);
      normalAttr.setXYZ(idxEnd, n0.x, n0.y, n0.z);
    }
  }
  normalAttr.needsUpdate = true;
}

function applyMeshProps(mesh, opts = {}, blenderDefaults = {}) {
  mesh.name = opts.name || 'part';
  mesh.castShadow = opts.castShadow !== undefined ? opts.castShadow : true;
  mesh.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : true;
  if (Array.isArray(opts.position)) {
    mesh.position.set(opts.position[0], opts.position[1], opts.position[2]);
  }
  if (Array.isArray(opts.rotation)) {
    mesh.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  }
  mesh.userData.blender = JSON.parse(
    JSON.stringify({
      style: 'anime_toon',
      category: 'organic',
      material: 'custom',
      bevelWidth: 0.002,
      subdiv: 1,
      outlineWidth: 0.0025,
      ...blenderDefaults,
      ...(opts.blender || {}),
    })
  );
  if (opts.spatial) {
    mesh.userData.spatial = JSON.parse(JSON.stringify(opts.spatial));
  }
  return mesh;
}

/**
 * 期待する外向き法線ベクトルと整合するよう三角形の巻き順を自動検証して追加する
 */
function pushTriOriented(indices, positions, a, b, c, expectedNormal) {
  const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
  const e1x = positions[b * 3] - ax, e1y = positions[b * 3 + 1] - ay, e1z = positions[b * 3 + 2] - az;
  const e2x = positions[c * 3] - ax, e2y = positions[c * 3 + 1] - ay, e2z = positions[c * 3 + 2] - az;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  const dot = nx * expectedNormal.x + ny * expectedNormal.y + nz * expectedNormal.z;
  if (dot >= 0) {
    indices.push(a, b, c);
  } else {
    indices.push(a, c, b);
  }
}

/**
 * 背腹ベクトル（upHint）を明示指定して円周UVを安定させる滑らかなチューブ生成
 * - u = 0.5 が +upVec（背側）
 * - u = 0.0 / 1.0 が -upVec（腹側）
 * 尻尾・角・腕・翼骨格など、ねじれ防止＆テクスチャ方向合わせが必須の部位に使用
 */
function buildOrientedTube(opts = {}) {
  const curvePts = (opts.points || []).map((p) =>
    p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])
  );
  const curve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', opts.tension ?? 0.45);
  const segments = Math.max(4, opts.segments ?? 28);
  const radialSegments = Math.max(6, opts.radialSegments ?? 16);
  const radiiX = opts.radiiX ?? opts.radii ?? [0.04, 0.02];
  const radiiY = opts.radiiY ?? opts.radii ?? [0.04, 0.02];
  const capStart = opts.capStart !== undefined ? opts.capStart : true;
  const capEnd = opts.capEnd !== undefined ? opts.capEnd : true;
  const radiusMod = typeof opts.radiusMod === 'function' ? opts.radiusMod : null;
  const upFn =
    typeof opts.upFn === 'function'
      ? opts.upFn
      : () => new THREE.Vector3(0, 1, 0);

  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = radialSegments + 1;
  const ringCenters = [];
  const ringTangents = [];

  for (let i = 0; i <= segments; i++) {
    const v = i / segments;
    const center = curve.getPointAt(v);
    const tangent = curve.getTangentAt(v).normalize();
    ringCenters.push(center);
    ringTangents.push(tangent);

    let up = upFn(v, center, tangent).clone();
    if (Math.abs(up.dot(tangent)) > 0.92) {
      up = Math.abs(tangent.z) < 0.8 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    }
    // up を接線に直交化（背側方向 = upVec）
    const upVec = up.addScaledVector(tangent, -up.dot(tangent)).normalize();
    // 右手系: tangent × upVec = rightVec（よって upVec × rightVec = -tangent）
    const rightVec = new THREE.Vector3().crossVectors(tangent, upVec).normalize();

    const mod = radiusMod ? radiusMod(v) : 1.0;
    const rx = sampleNumericArray(radiiX, v, 0.03) * mod;
    const ry = sampleNumericArray(radiiY, v, 0.03) * mod;

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const angle = (u - 0.5) * Math.PI * 2;
      const cosA = Math.cos(angle);
      const sinA = Math.sin(angle);

      const p = center
        .clone()
        .addScaledVector(rightVec, sinA * rx)
        .addScaledVector(upVec, cosA * ry);

      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

  // 外向き法線を vertex - center と比較して確実に自動整合させる
  const tmpOut = new THREE.Vector3();
  for (let i = 0; i < segments; i++) {
    const cMid = new THREE.Vector3().lerpVectors(ringCenters[i], ringCenters[i + 1], 0.5);
    for (let j = 0; j < radialSegments; j++) {
      const a = i * ringStride + j;
      const b = (i + 1) * ringStride + j;
      const c = (i + 1) * ringStride + (j + 1);
      const d = i * ringStride + (j + 1);
      const qa = new THREE.Vector3(
        (positions[a * 3] + positions[b * 3] + positions[c * 3] + positions[d * 3]) * 0.25,
        (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1] + positions[d * 3 + 1]) * 0.25,
        (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2] + positions[d * 3 + 2]) * 0.25
      );
      tmpOut.subVectors(qa, cMid);
      pushTriOriented(indices, positions, a, d, b, tmpOut);
      pushTriOriented(indices, positions, b, d, c, tmpOut);
    }
  }

  if (capStart) {
    const startCenter = ringCenters[0];
    const startOut = ringTangents[0].clone().negate();
    const centerIdx = positions.length / 3;
    positions.push(startCenter.x, startCenter.y, startCenter.z);
    uvs.push(0.5, 0);
    for (let j = 0; j < radialSegments; j++) {
      pushTriOriented(indices, positions, centerIdx, j, j + 1, startOut);
    }
  }

  if (capEnd) {
    const endCenter = ringCenters[segments];
    const endOut = ringTangents[segments];
    const centerIdx = positions.length / 3;
    const base = segments * ringStride;
    positions.push(endCenter.x, endCenter.y, endCenter.z);
    uvs.push(0.5, 1);
    for (let j = 0; j < radialSegments; j++) {
      pushTriOriented(indices, positions, centerIdx, base + j + 1, base + j, endOut);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothTubeSeamNormals(geo, segments + 1, radialSegments);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    color: opts.color !== undefined ? opts.color : opts.map ? 0xffffff : 0xcf4a40,
    map: opts.map || null,
    roughness: opts.roughness ?? 0.65,
    metalness: opts.metalness ?? 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return applyMeshProps(mesh, opts, {
    style: 'anime_toon',
    category: 'organic',
    material: opts.materialTag || 'custom',
    subdiv: 1,
    outlineWidth: 0.0025,
  });
}

/**
 * 2本の骨格カーブ間の皮膜を「表・裏・外周側面」の完全に閉じた薄肉ソリッドとして生成
 * 下縁（v=1）を内側にえぐるアーチ（scallop）を付けてコウモリ翼らしい曲線にする
 */
function buildWingMembranePanel(opts = {}) {
  const curveA = new THREE.CatmullRomCurve3(
    opts.edgeA.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'catmullrom',
    0.4
  );
  const curveB = new THREE.CatmullRomCurve3(
    opts.edgeB.map((p) => new THREE.Vector3(p[0], p[1], p[2])),
    false,
    'catmullrom',
    0.4
  );

  const uSeg = opts.uSegments ?? 14;
  const vSeg = opts.vSegments ?? 12;
  const halfThick = (opts.thickness ?? 0.0056) * 0.5;
  const scallopDepth = opts.scallopDepth ?? 0.24;
  const archApex = opts.archApex ? new THREE.Vector3(...opts.archApex) : null;

  // グリッド点と法線を算出
  const grid = [];
  for (let iv = 0; iv <= vSeg; iv++) {
    const v = iv / vSeg;
    const row = [];
    for (let iu = 0; iu <= uSeg; iu++) {
      const u = iu / uSeg;
      const pA = curveA.getPointAt(v);
      const pB = curveB.getPointAt(v);
      const p = new THREE.Vector3().lerpVectors(pA, pB, u);

      // 下縁へ向かうほどアーチ状に内側（上側／頂点側）へ引き込む
      const arch = Math.sin(u * Math.PI);
      const pull = arch * Math.pow(v, 1.35) * scallopDepth;
      if (archApex) {
        p.lerp(archApex, pull);
      } else {
        p.y += pull * 0.26;
      }
      // 皮膜のわずかな立体的な膨らみ（前後方向）
      p.z -= arch * Math.sin(v * Math.PI) * 0.015;
      row.push(p);
    }
    grid.push(row);
  }

  // 各グリッド点の法線を +Z 側が表になるよう算出
  const normals = [];
  for (let iv = 0; iv <= vSeg; iv++) {
    const nRow = [];
    for (let iu = 0; iu <= uSeg; iu++) {
      const pL = grid[iv][Math.max(0, iu - 1)];
      const pR = grid[iv][Math.min(uSeg, iu + 1)];
      const pU = grid[Math.max(0, iv - 1)][iu];
      const pD = grid[Math.min(vSeg, iv + 1)][iu];
      const du = new THREE.Vector3().subVectors(pR, pL);
      const dv = new THREE.Vector3().subVectors(pD, pU);
      const n = new THREE.Vector3().crossVectors(du, dv);
      if (n.lengthSq() < 1e-12) n.set(0, 0, 1);
      else n.normalize();
      if (n.z < 0) n.negate();
      nRow.push(n);
    }
    normals.push(nRow);
  }

  const stride = uSeg + 1;
  const frontCount = (vSeg + 1) * stride;
  const positions = [];
  const uvs = [];
  const indices = [];

  // 表面（+n）
  for (let iv = 0; iv <= vSeg; iv++) {
    for (let iu = 0; iu <= uSeg; iu++) {
      const p = grid[iv][iu].clone().addScaledVector(normals[iv][iu], halfThick);
      positions.push(p.x, p.y, p.z);
      uvs.push(iu / uSeg, iv / vSeg);
    }
  }
  // 裏面（-n）
  for (let iv = 0; iv <= vSeg; iv++) {
    for (let iu = 0; iu <= uSeg; iu++) {
      const p = grid[iv][iu].clone().addScaledVector(normals[iv][iu], -halfThick);
      positions.push(p.x, p.y, p.z);
      uvs.push(iu / uSeg, iv / vSeg);
    }
  }

  // 表・裏の三角形を外向き法線と厳密に照合して追加
  for (let iv = 0; iv < vSeg; iv++) {
    for (let iu = 0; iu < uSeg; iu++) {
      const a = iv * stride + iu;
      const b = a + 1;
      const c = a + stride + 1;
      const d = a + stride;
      const nFront = normals[iv][iu];
      const nBack = nFront.clone().negate();

      pushTriOriented(indices, positions, a, b, c, nFront);
      pushTriOriented(indices, positions, a, c, d, nFront);

      const ab = frontCount + a;
      const bb = frontCount + b;
      const cb = frontCount + c;
      const db = frontCount + d;
      pushTriOriented(indices, positions, ab, bb, cb, nBack);
      pushTriOriented(indices, positions, ab, cb, db, nBack);
    }
  }

  // 外周側面を外向き法線で閉じる
  const addEdgeStripOriented = (frontIds, backIds, outHintFn) => {
    for (let k = 0; k < frontIds.length - 1; k++) {
      const a = frontIds[k];
      const b = frontIds[k + 1];
      const c = backIds[k + 1];
      const d = backIds[k];
      const outDir = outHintFn(k);
      pushTriOriented(indices, positions, a, b, c, outDir);
      pushTriOriented(indices, positions, a, c, d, outDir);
    }
  };

  // 下縁 (iv = vSeg)
  const botF = [], botB = [];
  for (let iu = 0; iu <= uSeg; iu++) {
    botF.push(vSeg * stride + iu);
    botB.push(frontCount + vSeg * stride + iu);
  }
  addEdgeStripOriented(botF, botB, (k) =>
    new THREE.Vector3().subVectors(grid[vSeg][k], grid[Math.max(0, vSeg - 1)][k]).normalize()
  );

  // 上縁 (iv = 0)
  const topF = [], topB = [];
  for (let iu = 0; iu <= uSeg; iu++) {
    topF.push(iu);
    topB.push(frontCount + iu);
  }
  addEdgeStripOriented(topF, topB, (k) =>
    new THREE.Vector3().subVectors(grid[0][k], grid[Math.min(vSeg, 1)][k]).normalize()
  );

  // 左縁 (iu = 0)
  const leftF = [], leftB = [];
  for (let iv = 0; iv <= vSeg; iv++) {
    leftF.push(iv * stride);
    leftB.push(frontCount + iv * stride);
  }
  addEdgeStripOriented(leftF, leftB, (k) =>
    new THREE.Vector3().subVectors(grid[k][0], grid[k][Math.min(uSeg, 1)]).normalize()
  );

  // 右縁 (iu = uSeg)
  const rightF = [], rightB = [];
  for (let iv = 0; iv <= vSeg; iv++) {
    rightF.push(iv * stride + uSeg);
    rightB.push(frontCount + iv * stride + uSeg);
  }
  addEdgeStripOriented(rightF, rightB, (k) =>
    new THREE.Vector3().subVectors(grid[k][uSeg], grid[k][Math.max(0, uSeg - 1)]).normalize()
  );

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    color: opts.map ? 0xffffff : (opts.color ?? 0xeca399),
    map: opts.map || null,
    roughness: 0.72,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return applyMeshProps(mesh, opts, {
    style: 'anime_toon',
    category: 'raw',
    material: 'custom',
    outlineWidth: 0.0018,
  });
}

/**
 * 尻尾の背ビレ用 3D クサビ形スパイク
 */
function createTailSpikeGeometry(length = 0.028, height = 0.026, width = 0.011) {
  const shape = new THREE.Shape();
  shape.moveTo(-length * 0.55, 0);
  shape.quadraticCurveTo(-length * 0.1, height * 0.72, length * 0.45, height);
  shape.quadraticCurveTo(length * 0.28, height * 0.35, length * 0.42, 0);
  shape.closePath();

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: width,
    bevelEnabled: true,
    bevelThickness: width * 0.22,
    bevelSize: width * 0.18,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -width * 0.5);
  // 背ビレを +Z 軸方向に向け（rotateY -π/2）、X=幅, Y=高さ, Z=前後
  geo.rotateY(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

// =====================================================================
// 高精細 CanvasTexture 生成群
// =====================================================================

/**
 * 翼皮膜テクスチャ（512×512）: 上・辺縁が濃い赤 → 中央〜下縁が淡いサーモンピンク + 膜筋
 */
function createWingMembraneTexture(H, params) {
  const edgeRed = params.dragonRed || '#cf4a40';
  const basePink = params.wingMembrane || '#eca399';
  return H.canvasTexture(
    (ctx, w, h) => {
      // v=0 が上縁 (y=0), v=1 が下縁 (y=h)
      const grad = ctx.createLinearGradient(0, 0, 0, h);
      grad.addColorStop(0.0, edgeRed);
      grad.addColorStop(0.18, '#de7f75');
      grad.addColorStop(0.55, basePink);
      grad.addColorStop(0.88, '#f1b6ae');
      grad.addColorStop(1.0, '#d8766d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 左右縁（骨格沿い）の赤みグラデーション
      const leftG = ctx.createLinearGradient(0, 0, w * 0.24, 0);
      leftG.addColorStop(0, 'rgba(185, 62, 54, 0.58)');
      leftG.addColorStop(1, 'rgba(185, 62, 54, 0)');
      ctx.fillStyle = leftG;
      ctx.fillRect(0, 0, w * 0.24, h);

      const rightG = ctx.createLinearGradient(w, 0, w * 0.76, 0);
      rightG.addColorStop(0, 'rgba(185, 62, 54, 0.58)');
      rightG.addColorStop(1, 'rgba(185, 62, 54, 0)');
      ctx.fillStyle = rightG;
      ctx.fillRect(w * 0.76, 0, w * 0.24, h);

      // 放射状の繊細な皮膜ライン
      ctx.strokeStyle = 'rgba(168, 72, 66, 0.26)';
      ctx.lineWidth = 3;
      for (let i = 1; i <= 7; i++) {
        const u = i / 8;
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + (u - 0.5) * w * 0.25, 0);
        ctx.quadraticCurveTo(w * u, h * 0.48, w * u + (u - 0.5) * 35, h);
        ctx.stroke();
      }
    },
    { width: 512, height: 512, name: 'wing_membrane_tex' }
  );
}

/**
 * 尻尾テクスチャ（512×512）
 * buildOrientedTube 規約: u=0.5 が背側（赤鱗）, u=0/1 が腹側（淡ピンク蛇腹）
 */
function createDragonTailTexture(H, params) {
  const dragonRed = params.dragonRed || '#cf4a40';
  return H.canvasTexture(
    (ctx, w, h) => {
      // ベース赤鱗
      ctx.fillStyle = dragonRed;
      ctx.fillRect(0, 0, w, h);

      // 腹側バンド（u=0〜0.20 と u=0.80〜1.00）
      const drawBellyBand = (x0, bw) => {
        ctx.fillStyle = '#e8bfb0';
        ctx.fillRect(x0, 0, bw, h);
        // 境界線
        ctx.fillStyle = '#99362e';
        const borderX = x0 === 0 ? bw - 3 : x0;
        ctx.fillRect(borderX, 0, 5, h);
        // 蛇腹の横線
        ctx.strokeStyle = 'rgba(130, 62, 54, 0.58)';
        ctx.lineWidth = 3.5;
        for (let y = 14; y < h; y += 22) {
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x0 + bw, y);
          ctx.stroke();
        }
        // 蛇腹ハイライト
        ctx.strokeStyle = 'rgba(255, 236, 228, 0.35)';
        ctx.lineWidth = 2;
        for (let y = 18; y < h; y += 22) {
          ctx.beginPath();
          ctx.moveTo(x0, y);
          ctx.lineTo(x0 + bw, y);
          ctx.stroke();
        }
      };

      drawBellyBand(0, w * 0.21);
      drawBellyBand(w * 0.79, w * 0.21);

      // 背側（中央 u=0.21〜0.79）の鱗パターン
      const rows = 20;
      const cols = 6;
      const cellW = (w * 0.58) / cols;
      const cellH = h / rows;

      for (let r = 0; r < rows; r++) {
        const offset = (r % 2) * cellW * 0.5;
        for (let c = -1; c <= cols; c++) {
          const sx = w * 0.21 + c * cellW + offset;
          const sy = r * cellH;
          if (sx + cellW < w * 0.2 || sx > w * 0.8) continue;

          ctx.fillStyle = (r + c) % 3 === 0 ? '#bd3d34' : '#d65247';
          ctx.beginPath();
          ctx.moveTo(sx + cellW * 0.5, sy + cellH * 0.96);
          ctx.quadraticCurveTo(sx + cellW * 0.08, sy + cellH * 0.48, sx + cellW * 0.14, sy + cellH * 0.08);
          ctx.lineTo(sx + cellW * 0.86, sy + cellH * 0.08);
          ctx.quadraticCurveTo(sx + cellW * 0.92, sy + cellH * 0.48, sx + cellW * 0.5, sy + cellH * 0.96);
          ctx.closePath();
          ctx.fill();

          ctx.strokeStyle = 'rgba(122, 32, 26, 0.42)';
          ctx.lineWidth = 2.0;
          ctx.stroke();
        }
      }
    },
    { width: 512, height: 512, name: 'dragon_tail_tex' }
  );
}

/**
 * ショートパンツテクスチャ（512×512）: 赤生地＋前ジッパー・ポケットステッチ
 */
function createShortsTexture(H, params) {
  const red = params.outfitRed || '#c83c38';
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = red;
      ctx.fillRect(0, 0, w, h);

      // さりげない濃淡グラデ（太もも袖との色差を最小限に抑える）
      const g = ctx.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(255, 255, 255, 0.02)');
      g.addColorStop(1, 'rgba(60, 12, 12, 0.05)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);

      const cx = w * 0.5;
      ctx.strokeStyle = '#7c1c1c';
      ctx.lineWidth = 3.5;

      // 正面ジッパーフラップ線 (u = 0.5)
      ctx.beginPath();
      ctx.moveTo(cx, h * 0.08);
      ctx.lineTo(cx, h * 0.72);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + 14, h * 0.08);
      ctx.lineTo(cx + 14, h * 0.52);
      ctx.quadraticCurveTo(cx + 14, h * 0.62, cx, h * 0.62);
      ctx.stroke();

      // フロントポケットのステッチ (左右)
      ctx.setLineDash([7, 5]);
      ctx.lineWidth = 2.8;
      ctx.strokeStyle = 'rgba(110, 26, 26, 0.75)';
      ctx.beginPath();
      ctx.moveTo(cx - w * 0.18, h * 0.16);
      ctx.quadraticCurveTo(cx - w * 0.14, h * 0.42, cx - w * 0.08, h * 0.48);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx + w * 0.18, h * 0.16);
      ctx.quadraticCurveTo(cx + w * 0.14, h * 0.42, cx + w * 0.08, h * 0.48);
      ctx.stroke();
      ctx.setLineDash([]);

      // バックポケット（u=0.06〜0.18 と u=0.82〜0.94）
      const drawBackPocket = (px) => {
        ctx.strokeStyle = 'rgba(102, 22, 22, 0.85)';
        ctx.lineWidth = 3.2;
        ctx.beginPath();
        ctx.moveTo(px - 26, h * 0.25);
        ctx.lineTo(px + 26, h * 0.25);
        ctx.lineTo(px + 24, h * 0.58);
        ctx.lineTo(px, h * 0.66);
        ctx.lineTo(px - 24, h * 0.58);
        ctx.closePath();
        ctx.stroke();
      };
      drawBackPocket(w * 0.08);
      drawBackPocket(w * 0.92);
    },
    { width: 512, height: 512, name: 'santa_shorts_tex' }
  );
}

/**
 * ファーのもこもこトリム生成ヘルパー（リング＋小さな扁平パフ球）
 */
function buildFurTrimGroup(H, name, opts = {}) {
  const g = H.group(name);
  const y = opts.y ?? 0;
  const rx = opts.rx ?? 0.08;
  const rz = opts.rz ?? 0.08;
  const offsetX = opts.offsetX ?? 0;
  const offsetZ = opts.offsetZ ?? 0;
  const tubeR = opts.tubeR ?? 0.017;
  const puffCount = opts.puffCount ?? 14;
  const color = opts.color ?? 0xf7f5f6;

  // 芯となるリング
  const ringPts = [];
  const ringSteps = Math.max(16, puffCount * 2);
  for (let i = 0; i <= ringSteps; i++) {
    const a = (i / ringSteps) * Math.PI * 2;
    ringPts.push([offsetX + Math.sin(a) * rx, y, offsetZ + Math.cos(a) * rz]);
  }
  const ringGeo = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(ringPts.map((p) => new THREE.Vector3(...p)), true),
    ringSteps,
    tubeR * 0.92,
    8,
    true
  );
  const ringMat = new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0 });
  const ringMesh = new THREE.Mesh(ringGeo, ringMat);
  applyMeshProps(ringMesh, {
    name: `${name}_Core`,
    blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0022 },
  });
  g.add(ringMesh);

  // 外周を囲むもこもこパフ球
  for (let i = 0; i < puffCount; i++) {
    const a = (i / puffCount) * Math.PI * 2;
    const jitter = ((i % 2 === 0 ? 1 : -1) * 0.003);
    const px = offsetX + Math.sin(a) * (rx + tubeR * 0.25);
    const pz = offsetZ + Math.cos(a) * (rz + tubeR * 0.25);
    const puff = H.sphere({
      name: `${name}_Puff_${i}`,
      radius: tubeR * (i % 2 === 0 ? 1.05 : 0.92),
      widthSegments: 10,
      heightSegments: 8,
      anchor: 'center',
      position: [px, y + jitter, pz],
      scale: [1.08, 0.92, 1.08],
      color,
      roughness: 0.94,
      blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0018 },
    });
    g.add(puff);
  }
  return g;
}

// =====================================================================
// メインビルダー
// =====================================================================

export function buildModel(params, H) {
  const root = H.group('DragonSantaGirl', {
    spatial: { ignoreInternalOverlap: true },
  });

  const skinHex = new THREE.Color(params.skinColor || '#fde2d2').getHex();
  const hairHex = new THREE.Color(params.hairColor || '#f09986').getHex();
  const redHex = new THREE.Color(params.outfitRed || '#c83c38').getHex();
  const furHex = new THREE.Color(params.furColor || '#f7f5f6').getHex();
  const dragonRedHex = new THREE.Color(params.dragonRed || '#cf4a40').getHex();
  const clawDarkHex = 0x4b3328;
  const nailRedHex = 0xb82428;

  // 高精細テクスチャ群
  const wingMembraneTex = createWingMembraneTexture(H, params);
  const tailTex = createDragonTailTexture(H, params);
  const shortsTex = createShortsTexture(H, params);

  // ===================================================================
  // 1. 脚・ハイカットスニーカー・靴下（+X側を作って H.mirrorX）
  // ===================================================================
  const legsGroup = H.group('LegsGroup');
  const legLeft = H.group('LegAssembly_L', {
    position: [0.082, 0, 0],
    rotation: [0, 0.055, 0],
  });

  // 白ラバーソール（底面 Y = 0.000）
  const sole = H.loft({
    name: 'SneakerSole_L',
    position: [0, 0, 0.036],
    radialSegments: 24,
    verticalSubdivs: 1,
    smooth: false,
    sections: [
      { y: 0.0, rx: 0.044, rz: 0.098 },
      { y: 0.025, rx: 0.046, rz: 0.102 },
    ],
    color: 0xf7f5f4,
    roughness: 0.65,
    blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.0022 },
  });
  legLeft.add(sole);

  // ソール側面の赤いライン
  const soleStripe = H.loft({
    name: 'SneakerSoleStripe_L',
    position: [0, 0.011, 0.036],
    radialSegments: 24,
    verticalSubdivs: 1,
    smooth: false,
    capBottom: false,
    capTop: false,
    sections: [
      { y: 0.0, rx: 0.0462, rz: 0.1018 },
      { y: 0.0045, rx: 0.0464, rz: 0.102 },
    ],
    color: redHex,
    roughness: 0.6,
    blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.0 },
  });
  legLeft.add(soleStripe);

  // 白トゥキャップ（つま先の丸み）
  const toeCap = H.sphere({
    name: 'SneakerToeCap_L',
    radius: 0.044,
    anchor: 'bottom',
    position: [0, 0.016, 0.092],
    scale: [0.98, 0.72, 1.08],
    color: 0xfaf8f7,
    roughness: 0.55,
    blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.002 },
  });
  legLeft.add(toeCap);

  // 赤ハイカットスニーカー本体
  const sneakerBody = H.loft({
    name: 'SneakerBody_L',
    position: [0, 0.022, 0.025],
    radialSegments: 24,
    verticalSubdivs: 2,
    sections: [
      { y: 0.0, rx: 0.044, rz: 0.092 },
      { y: 0.032, rx: 0.043, rz: 0.088, offsetZ: -0.006 },
      { y: 0.06, rx: 0.04, rz: 0.062, offsetZ: -0.018 },
      { y: 0.094, rx: 0.042, rz: 0.046, offsetZ: -0.024 },
    ],
    color: redHex,
    roughness: 0.78,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.0022 },
  });
  legLeft.add(sneakerBody);

  // 白い履き口リム
  const sneakerCuff = H.loft({
    name: 'SneakerCuff_L',
    position: [0, 0.112, 0.0],
    radialSegments: 20,
    verticalSubdivs: 1,
    smooth: true,
    sections: [
      { y: 0.0, rx: 0.043, rz: 0.047 },
      { y: 0.014, rx: 0.044, rz: 0.048 },
      { y: 0.022, rx: 0.039, rz: 0.043 },
    ],
    color: 0xf7f5f5,
    roughness: 0.85,
    blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0018 },
  });
  legLeft.add(sneakerCuff);

  // シュータン（甲の白い舌革）
  const tongue = H.roundedBox({
    name: 'SneakerTongue_L',
    width: 0.044,
    height: 0.082,
    depth: 0.014,
    radius: 0.005,
    position: [0, 0.056, 0.048],
    rotation: [-0.36, 0, 0],
    color: 0xf7f5f5,
    roughness: 0.8,
    blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0016 },
  });
  legLeft.add(tongue);

  // 白い靴紐（X字交差3段＋結び目ループ）
  for (let i = 0; i < 3; i++) {
    const ly = 0.062 + i * 0.017;
    const lz = 0.072 - i * 0.01;
    const laceA = H.sweepRibbon({
      name: `ShoeLaceA_${i}_L`,
      profile: 'flat',
      points: [
        [-0.024, ly, lz + 0.004],
        [0, ly + 0.008, lz + 0.011],
        [0.024, ly + 0.013, lz],
      ],
      widths: [0.006, 0.0065, 0.006],
      thicknesses: [0.003, 0.003, 0.003],
      segments: 8,
      radialSegments: 6,
      color: 0xffffff,
      roughness: 0.82,
      blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.001 },
    });
    const laceB = H.sweepRibbon({
      name: `ShoeLaceB_${i}_L`,
      profile: 'flat',
      points: [
        [0.024, ly, lz + 0.004],
        [0, ly + 0.008, lz + 0.011],
        [-0.024, ly + 0.013, lz],
      ],
      widths: [0.006, 0.0065, 0.006],
      thicknesses: [0.003, 0.003, 0.003],
      segments: 8,
      radialSegments: 6,
      color: 0xffffff,
      roughness: 0.82,
      blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.001 },
    });
    legLeft.add(laceA, laceB);
  }
  const laceKnot = H.sphere({
    name: 'ShoeLaceKnot_L',
    radius: 0.007,
    anchor: 'center',
    position: [0, 0.114, 0.056],
    color: 0xffffff,
    blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0012 },
  });
  legLeft.add(laceKnot);
  const laceLoopA = H.sweepRibbon({
    name: 'ShoeLaceLoopA_L',
    profile: 'flat',
    points: [
      [0, 0.114, 0.056],
      [0.018, 0.123, 0.06],
      [0.02, 0.106, 0.062],
      [0, 0.112, 0.056],
    ],
    widths: [0.005, 0.006, 0.006, 0.005],
    thicknesses: [0.003, 0.003, 0.003, 0.003],
    segments: 10,
    color: 0xffffff,
    blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.001 },
  });
  const laceLoopB = H.sweepRibbon({
    name: 'ShoeLaceLoopB_L',
    profile: 'flat',
    points: [
      [0, 0.114, 0.056],
      [-0.018, 0.123, 0.06],
      [-0.02, 0.106, 0.062],
      [0, 0.112, 0.056],
    ],
    widths: [0.005, 0.006, 0.006, 0.005],
    thicknesses: [0.003, 0.003, 0.003, 0.003],
    segments: 10,
    color: 0xffffff,
    blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.001 },
  });
  legLeft.add(laceLoopA, laceLoopB);

  // 白ショートソックス（足首に自然フィットするリブ）
  const sock = H.loft({
    name: 'ShortSock_L',
    position: [0, 0.115, 0],
    radialSegments: 24,
    verticalSubdivs: 2,
    sections: [
      { y: 0.0, rx: 0.036, rz: 0.039, offsetZ: -0.001 },
      { y: 0.038, rx: 0.034, rz: 0.037, offsetZ: -0.002 },
      { y: 0.056, rx: 0.038, rz: 0.041, offsetZ: -0.002 },
      { y: 0.068, rx: 0.034, rz: 0.037, offsetZ: -0.002 },
    ],
    color: 0xf7f6f7,
    roughness: 0.88,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.002 },
  });
  legLeft.add(sock);

  // 脚（下腿〜膝〜太もも・9セクションで足首〜ふくらはぎ〜膝〜太ももを滑らかに造形）
  const legMesh = H.loft({
    name: 'LegSkin_L',
    position: [0, 0.165, 0],
    radialSegments: 28,
    verticalSubdivs: 3,
    sections: [
      { y: 0.0, rx: 0.03, rz: 0.033, offsetZ: -0.002 },    // 足首（細くすっきり）
      { y: 0.055, rx: 0.034, rz: 0.038, offsetZ: -0.006 },  // アキレス腱上
      { y: 0.155, rx: 0.045, rz: 0.049, offsetZ: -0.014 },  // ふくらはぎ膨らみ
      { y: 0.22, rx: 0.039, rz: 0.042, offsetZ: -0.004 },   // 膝下くびれ
      { y: 0.265, rx: 0.04, rz: 0.044, offsetZ: 0.004 },    // 膝頭
      { y: 0.335, rx: 0.049, rz: 0.054, offsetZ: 0.005 },   // 太もも下部
      { y: 0.435, rx: 0.062, rz: 0.068, offsetZ: 0.001 },   // 太もも中央
      { y: 0.525, rx: 0.068, rz: 0.072, offsetZ: -0.008 },  // 太もも上部（ヒップへ自然接続）
      { y: 0.56, rx: 0.066, rz: 0.07, offsetZ: -0.012 },
    ],
    color: skinHex,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 2, outlineWidth: 0.0024 },
  });
  legLeft.add(legMesh);

  // 底面厳密接地（Y = 0.000）してからミラー複製
  H.groundTo(legLeft, 0);
  legsGroup.add(legLeft, H.mirrorX(legLeft, { replaceFrom: '_L', replaceTo: '_R' }));
  root.add(legsGroup);

  // ===================================================================
  // 2. 胴体・サンタ衣装（ショートパンツ・ベルト・チューブトップ・ファー）
  // ===================================================================
  const torsoGroup = H.group('TorsoOutfitGroup');

  // 胴体素体（S字の背骨カーブ＋スリムな肩幅・なで肩＋ヒップの丸み）
  // 下端〜骨盤はショートパンツ内に完全に収めて SUBSURF 時の貫通・股下露出を防止
  const torsoBody = H.loft({
    name: 'TorsoSkin',
    position: [0, 0.71, 0],
    radialSegments: 28,
    verticalSubdivs: 3,
    sections: [
      { y: 0.0, rx: 0.094, rz: 0.064, offsetZ: -0.012 },   // Y=0.710 下端（ショートパンツ内側）
      { y: 0.045, rx: 0.118, rz: 0.088, offsetZ: -0.018 }, // Y=0.755 ヒップ（後ろへ丸み）
      { y: 0.135, rx: 0.11, rz: 0.078, offsetZ: 0.004 },   // Y=0.845 腰骨
      { y: 0.215, rx: 0.086, rz: 0.068, offsetZ: 0.014 },  // Y=0.925 ウエスト（前へ反ってくびれ）
      { y: 0.295, rx: 0.098, rz: 0.076, offsetZ: 0.01 },   // Y=1.005 アンダーバスト
      { y: 0.355, rx: 0.104, rz: 0.082, offsetZ: -0.002 }, // Y=1.065 バスト（チューブトップ内側）
      { y: 0.445, rx: 0.112, rz: 0.064, offsetZ: -0.014 }, // Y=1.155 背中上部・胸郭
      { y: 0.478, rx: 0.114, rz: 0.058, offsetZ: -0.01 },  // Y=1.188 スリムななで肩ライン
      { y: 0.505, rx: 0.038, rz: 0.036, offsetZ: -0.002 }, // Y=1.215 首付け根
    ],
    color: skinHex,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 2, outlineWidth: 0.0025 },
  });
  torsoGroup.add(torsoBody);

  // 左右のバスト補助（雫型チューブトップ内部に余裕をもって収め SUBSURF 貫通ゼロ）
  const bustL = H.sphere({
    name: 'BustVolume_L',
    radius: 0.046,
    anchor: 'center',
    position: [0.044, 1.032, 0.052],
    scale: [0.96, 0.88, 0.86],
    color: skinHex,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0 },
  });
  torsoGroup.add(bustL, H.mirrorX(bustL, { replaceFrom: '_L', replaceTo: '_R' }));

  // おへそ（S字ウエストに追従）
  const navel = H.sphere({
    name: 'NavelMark',
    radius: 0.006,
    anchor: 'center',
    position: [0, 0.905, 0.082],
    scale: [0.85, 1.35, 0.35],
    color: 0xd9a08f,
    roughness: 0.85,
    blender: { style: 'anime_toon', category: 'raw', material: 'skin', outlineWidth: 0.0 },
  });
  torsoGroup.add(navel);

  // 首（短め・スリムで女の子らしいライン）
  const neck = H.loft({
    name: 'NeckSkin',
    position: [0, 1.198, -0.002],
    radialSegments: 22,
    verticalSubdivs: 2,
    sections: [
      { y: 0.0, rx: 0.036, rz: 0.036 },
      { y: 0.038, rx: 0.03, rz: 0.03 },
      { y: 0.068, rx: 0.031, rz: 0.031 },
    ],
    color: skinHex,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0022 },
  });
  torsoGroup.add(neck);

  // 赤ショートパンツ（S字ヒップのぷっくり丸みを強調）
  const shortsBody = H.loft({
    name: 'SantaShortsBody',
    position: [0, 0.695, 0],
    radialSegments: 28,
    verticalSubdivs: 2,
    sections: [
      { y: 0.0, rx: 0.144, rz: 0.112, offsetZ: -0.016 },   // Y=0.695
      { y: 0.06, rx: 0.148, rz: 0.12, offsetZ: -0.022 },   // Y=0.755 お尻の丸みピーク
      { y: 0.115, rx: 0.136, rz: 0.106, offsetZ: -0.01 },  // Y=0.810
      { y: 0.155, rx: 0.122, rz: 0.094, offsetZ: 0.004 },  // Y=0.850 腰骨
    ],
    map: shortsTex,
    color: 0xffffff,
    roughness: 0.82,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 2, outlineWidth: 0.0026 },
  });
  torsoGroup.add(shortsBody);

  // 赤ショートパンツ（太もも袖＋白ファー裾・お尻〜太ももカーブに接続）
  const shortsLegL = H.loft({
    name: 'SantaShortsLeg_L',
    position: [0.08, 0.652, -0.01],
    radialSegments: 22,
    verticalSubdivs: 2,
    sections: [
      { y: 0.0, rx: 0.082, rz: 0.084 },
      { y: 0.058, rx: 0.08, rz: 0.084, offsetZ: -0.003 },
      { y: 0.105, rx: 0.078, rz: 0.084, offsetZ: -0.006 },
    ],
    color: redHex,
    roughness: 0.82,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.0025 },
  });
  const shortsFurL = buildFurTrimGroup(H, 'ShortsFur_L', {
    y: 0.648,
    rx: 0.082,
    rz: 0.084,
    offsetX: 0.08,
    offsetZ: -0.01,
    tubeR: 0.017,
    puffCount: 15,
    color: furHex,
  });
  torsoGroup.add(
    shortsLegL,
    H.mirrorX(shortsLegL, { replaceFrom: '_L', replaceTo: '_R' }),
    shortsFurL,
    H.mirrorX(shortsFurL, { replaceFrom: '_L', replaceTo: '_R' })
  );

  // 黒レザーベルト（S字腰カーブに連動）
  const belt = H.loft({
    name: 'SantaBelt',
    position: [0, 0.822, 0.002],
    radialSegments: 28,
    verticalSubdivs: 1,
    smooth: true,
    sections: [
      { y: 0.0, rx: 0.126, rz: 0.096, offsetZ: -0.002 },
      { y: 0.036, rx: 0.122, rz: 0.092, offsetZ: 0.002 },
    ],
    color: 0x332b2a,
    roughness: 0.55,
    blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.0022 },
  });
  torsoGroup.add(belt);

  // ベルトバックル（シルバー四角フレーム＋中央ピン）
  const buckleGroup = H.group('BeltBuckle', { position: [0, 0.84, 0.098] });
  const bkMat = { color: 0xc8ccd4, roughness: 0.32, metalness: 0.72 };
  const bkMeta = { style: 'anime_toon', category: 'raw', material: 'metal', outlineWidth: 0.0014 };
  buckleGroup.add(
    H.roundedBox({ name: 'BuckleTop', width: 0.044, height: 0.007, depth: 0.012, radius: 0.002, position: [0, 0.019, 0], anchor: 'center', ...bkMat, blender: bkMeta }),
    H.roundedBox({ name: 'BuckleBot', width: 0.044, height: 0.007, depth: 0.012, radius: 0.002, position: [0, -0.019, 0], anchor: 'center', ...bkMat, blender: bkMeta }),
    H.roundedBox({ name: 'BuckleL', width: 0.007, height: 0.042, depth: 0.012, radius: 0.002, position: [0.019, 0, 0], anchor: 'center', ...bkMat, blender: bkMeta }),
    H.roundedBox({ name: 'BuckleR', width: 0.007, height: 0.042, depth: 0.012, radius: 0.002, position: [-0.019, 0, 0], anchor: 'center', ...bkMat, blender: bkMeta }),
    H.roundedBox({ name: 'BucklePin', width: 0.022, height: 0.005, depth: 0.014, radius: 0.0015, position: [-0.006, 0, 0.002], anchor: 'center', ...bkMat, blender: bkMeta })
  );
  torsoGroup.add(buckleGroup);

  // 赤ベルトループ（正面2・左右2・後ろ1）
  const loopAngles = [0.42, -0.42, 1.45, -1.45, Math.PI];
  loopAngles.forEach((ang, idx) => {
    const lx = Math.sin(ang) * 0.128;
    const lz = 0.002 + Math.cos(ang) * 0.097;
    const loop = H.roundedBox({
      name: `BeltLoop_${idx}`,
      width: 0.012,
      height: 0.046,
      depth: 0.009,
      radius: 0.002,
      anchor: 'center',
      position: [lx, 0.84, lz],
      rotation: [0, ang, 0],
      color: redHex,
      roughness: 0.82,
      blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0012 },
    });
    torsoGroup.add(loop);
  });

  // 赤チューブトップ（重力で下が膨らむ雫型・上縁はデコルテに沿い控えめ）
  const tubeTop = H.loft({
    name: 'SantaTubeTop',
    position: [0, 0.988, 0],
    radialSegments: 28,
    verticalSubdivs: 3,
    sections: [
      { y: 0.0, rx: 0.104, rz: 0.088, offsetZ: 0.006 },   // Y=0.988 下縁
      { y: 0.036, rx: 0.12, rz: 0.122, offsetZ: 0.026 },  // Y=1.024 雫の下膨らみピーク
      { y: 0.078, rx: 0.118, rz: 0.106, offsetZ: 0.016 }, // Y=1.066 なだらかな上斜面
      { y: 0.128, rx: 0.108, rz: 0.084, offsetZ: 0.002 }, // Y=1.116 上縁
    ],
    color: redHex,
    roughness: 0.8,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.0026 },
  });
  torsoGroup.add(tubeTop);

  // チューブトップ上下の白ファートリム（雫型断面の上下に追従）
  torsoGroup.add(
    buildFurTrimGroup(H, 'TopFurUpper', {
      y: 1.116,
      rx: 0.107,
      rz: 0.084,
      offsetZ: 0.002,
      tubeR: 0.014,
      puffCount: 16,
      color: furHex,
    }),
    buildFurTrimGroup(H, 'TopFurLower', {
      y: 0.988,
      rx: 0.104,
      rz: 0.088,
      offsetZ: 0.006,
      tubeR: 0.0135,
      puffCount: 16,
      color: furHex,
    })
  );

  // チューブトップ正面の白いポンポン2個（雫膨らみ表面カーブに追従）
  torsoGroup.add(
    H.sphere({
      name: 'TopPomPom_Upper',
      radius: 0.017,
      anchor: 'center',
      position: [0, 1.078, 0.123],
      color: furHex,
      roughness: 0.95,
      blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0018 },
    }),
    H.sphere({
      name: 'TopPomPom_Lower',
      radius: 0.018,
      anchor: 'center',
      position: [0, 1.026, 0.148],
      color: furHex,
      roughness: 0.95,
      blender: { style: 'anime_toon', category: 'raw', material: 'fabric', outlineWidth: 0.0018 },
    })
  );

  root.add(torsoGroup);

  // ===================================================================
  // 3. 腕・手・5本指・赤い爪（+X側を作って H.mirrorX）
  // ===================================================================
  const armsGroup = H.group('ArmsGroup');
  const armLeft = H.group('ArmAssembly_L');

  // 胴体付け根〜三角筋〜上腕〜肘〜前腕〜手首を1本の滑らかなチューブで連続造形
  const armTube = buildOrientedTube({
    name: 'ArmSkin_L',
    points: [
      [0.084, 1.174, -0.01],   // 肩付け根（胴体内側へ滑らかに馴染む）
      [0.116, 1.168, -0.012],  // 三角筋の丸み
      [0.156, 1.092, -0.014],  // 上腕
      [0.204, 0.995, -0.018],  // 肘（わずかに後ろへ引く自然なライン）
      [0.246, 0.912, -0.002],  // 前腕の柔らかな膨らみ
      [0.278, 0.838, 0.01],    // 前腕先
      [0.295, 0.79, 0.014],    // 細い手首
    ],
    radii: [0.036, 0.034, 0.028, 0.025, 0.026, 0.022, 0.018],
    segments: 28,
    radialSegments: 16,
    upFn: () => new THREE.Vector3(0, 0, 1),
    color: skinHex,
    roughness: 0.72,
    materialTag: 'skin',
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0022 },
  });
  armLeft.add(armTube);

  // 手首ジョイント（腕と手のひらの滑らかな繋がり）
  const wristCap = H.sphere({
    name: 'WristJoint_L',
    radius: 0.0175,
    anchor: 'center',
    position: [0.295, 0.79, 0.014],
    scale: [0.82, 1.0, 1.02],
    color: skinHex,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0018 },
  });
  armLeft.add(wristCap);

  // 手（手のひら＋5本指＋尖った赤い爪）
  const handGroup = H.group('Hand_L', {
    position: [0.297, 0.786, 0.014],
    rotation: [0.08, -0.15, 0.38],
  });

  const palm = H.roundedBox({
    name: 'Palm_L',
    width: 0.02,
    height: 0.068,
    depth: 0.056,
    radius: 0.0095,
    anchor: 'center',
    position: [0, -0.032, 0],
    color: skinHex,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'raw', material: 'skin', outlineWidth: 0.0018 },
  });
  handGroup.add(palm);

  // 5本指（親指・人差し指・中指・薬指・小指）
  const fingers = [
    { name: 'Thumb', pos: [0.002, -0.028, 0.03], rot: [0.68, 0.2, 0.14], len: 0.046, r: 0.0085 },
    { name: 'Index', pos: [0.0, -0.064, 0.021], rot: [0.22, 0, 0.05], len: 0.056, r: 0.0072 },
    { name: 'Middle', pos: [0.0, -0.067, 0.006], rot: [0.04, 0, 0.04], len: 0.064, r: 0.0074 },
    { name: 'Ring', pos: [0.0, -0.065, -0.009], rot: [-0.1, 0, 0.05], len: 0.058, r: 0.007 },
    { name: 'Pinky', pos: [0.0, -0.06, -0.022], rot: [-0.26, 0, 0.06], len: 0.046, r: 0.006 },
  ];

  fingers.forEach((f) => {
    const fGrp = H.group(`Finger_${f.name}_L`, { position: f.pos, rotation: f.rot });
    const shaft = H.cylinder({
      name: `FingerShaft_${f.name}_L`,
      radiusTop: f.r,
      radiusBottom: f.r * 0.68,
      height: f.len,
      radialSegments: 10,
      anchor: 'center',
      position: [0, -f.len * 0.5, 0],
      color: skinHex,
      roughness: 0.72,
      blender: { style: 'anime_toon', category: 'raw', material: 'skin', outlineWidth: 0.0014 },
    });
    const tip = H.sphere({
      name: `FingerTip_${f.name}_L`,
      radius: f.r * 0.68,
      anchor: 'center',
      position: [0, -f.len, 0],
      color: skinHex,
      roughness: 0.72,
      blender: { style: 'anime_toon', category: 'raw', material: 'skin', outlineWidth: 0.0012 },
    });
    // 尖った赤いドラゴンの爪
    const nail = H.cylinder({
      name: `Nail_${f.name}_L`,
      radiusTop: f.r * 0.48,
      radiusBottom: 0.0007,
      height: 0.015,
      radialSegments: 8,
      anchor: 'center',
      position: [f.r * 0.14, -f.len - 0.006, 0],
      rotation: [0, 0, -0.14],
      color: nailRedHex,
      roughness: 0.35,
      blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.0012 },
    });
    fGrp.add(shaft, tip, nail);
    handGroup.add(fGrp);
  });

  armLeft.add(handGroup);
  armsGroup.add(armLeft, H.mirrorX(armLeft, { replaceFrom: '_L', replaceTo: '_R' }));
  root.add(armsGroup);

  // ===================================================================
  // 4. 頭部・エルフ耳・髪型（parts/head_hair.js へ分離）
  // ===================================================================
  root.add(buildHeadAndHair(params, H));

  // ===================================================================
  // 5. コウモリ翼（3本指状骨格＋爪＋閉じたスカロップ皮膜、+X → mirrorX）
  // ===================================================================
  const wingsGroup = H.group('WingsGroup');
  const ws = params.wingSpread ?? 1.0;
  const wingLeft = H.group('WingAssembly_L');

  // 主要関節座標（背中S字ラインの内側から肉厚に生えて後ろへ大きく広がる立体カーブ）
  const pRootIn = [0.026, 1.142, -0.052];
  const pRoot = [0.066, 1.146, -0.095];
  const pElbow = [0.182 * ws, 1.132, -0.235];
  const pMidArm = [0.25 * ws, 1.255, -0.305];
  const pWrist = [0.305 * ws, 1.368, -0.352];

  const pF1Mid = [0.515 * ws, 1.175, -0.45];
  const pF1Tip = [0.64 * ws, 0.835, -0.525];

  const pF2Mid = [0.415 * ws, 1.172, -0.405];
  const pF2Tip = [0.478 * ws, 0.935, -0.435];

  const pF3Mid = [0.322 * ws, 1.19, -0.345];
  const pF3Tip = [0.308 * ws, 1.0, -0.32];

  const wingBoneOpts = {
    upFn: () => new THREE.Vector3(0, 0, 1),
    color: dragonRedHex,
    roughness: 0.62,
    materialTag: 'custom',
    blender: { style: 'anime_toon', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.0024 },
  };

  // 翼腕（背中付け根フレア→肘→前腕→手首頂点の5制御点でシームレスに馴染ませる）
  wingLeft.add(
    buildOrientedTube({
      name: 'WingArm_L',
      points: [pRootIn, pRoot, pElbow, pMidArm, pWrist],
      radii: [0.044, 0.034, 0.024, 0.024, 0.026],
      segments: 24,
      radialSegments: 14,
      tension: 0.3,
      ...wingBoneOpts,
    })
  );

  // 頂点関節の親指爪（上内向き）
  wingLeft.add(
    buildOrientedTube({
      name: 'WingThumbClaw_L',
      points: [
        [pWrist[0], pWrist[1] + 0.01, pWrist[2]],
        [pWrist[0] + 0.028 * ws, pWrist[1] + 0.056, pWrist[2] - 0.006],
        [pWrist[0] + 0.048 * ws, pWrist[1] + 0.095, pWrist[2] - 0.01],
      ],
      radii: [0.016, 0.011, 0.002],
      segments: 12,
      radialSegments: 10,
      upFn: () => new THREE.Vector3(0, 0, 1),
      color: clawDarkHex,
      roughness: 0.45,
      blender: { style: 'anime_toon', category: 'organic', material: 'plastic', subdiv: 1, outlineWidth: 0.0018 },
    })
  );

  // 3本の翼指骨格＋各先端爪
  const wingFingers = [
    { name: 'WingFinger1', mid: pF1Mid, tip: pF1Tip, clawLen: 0.058, r0: 0.019, r1: 0.013, r2: 0.008 },
    { name: 'WingFinger2', mid: pF2Mid, tip: pF2Tip, clawLen: 0.048, r0: 0.015, r1: 0.011, r2: 0.007 },
    { name: 'WingFinger3', mid: pF3Mid, tip: pF3Tip, clawLen: 0.04, r0: 0.013, r1: 0.01, r2: 0.006 },
  ];

  wingFingers.forEach((wf) => {
    wingLeft.add(
      buildOrientedTube({
        name: `${wf.name}_L`,
        points: [pWrist, wf.mid, wf.tip],
        radii: [wf.r0, wf.r1, wf.r2],
        segments: 16,
        radialSegments: 10,
        tension: 0.35,
        ...wingBoneOpts,
      })
    );
    // 先端の暗茶爪
    const dir = new THREE.Vector3(...wf.tip).sub(new THREE.Vector3(...wf.mid)).normalize();
    const clawMid = new THREE.Vector3(...wf.tip).addScaledVector(dir, wf.clawLen * 0.5);
    const clawEnd = new THREE.Vector3(...wf.tip).addScaledVector(dir, wf.clawLen);
    clawEnd.y -= wf.clawLen * 0.16;
    wingLeft.add(
      buildOrientedTube({
        name: `${wf.name}Claw_L`,
        points: [wf.tip, clawMid, clawEnd],
        radii: [wf.r2 * 1.15, wf.r2 * 0.72, 0.0015],
        segments: 8,
        radialSegments: 8,
        upFn: () => new THREE.Vector3(0, 0, 1),
        color: clawDarkHex,
        roughness: 0.45,
        blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.0015 },
      })
    );
  });

  // 翼の皮膜（3区画の閉じた薄肉ソリッド＋スカロップ曲線）
  wingLeft.add(
    buildWingMembranePanel({
      name: 'WingMembraneOuter_L',
      edgeA: [pWrist, pF1Mid, pF1Tip],
      edgeB: [pWrist, pF2Mid, pF2Tip],
      archApex: [pWrist[0] + 0.14 * ws, 1.12, -0.4],
      scallopDepth: 0.3,
      thickness: 0.006,
      map: wingMembraneTex,
    }),
    buildWingMembranePanel({
      name: 'WingMembraneMid_L',
      edgeA: [pWrist, pF2Mid, pF2Tip],
      edgeB: [pWrist, pF3Mid, pF3Tip],
      archApex: [pWrist[0] + 0.06 * ws, 1.16, -0.35],
      scallopDepth: 0.28,
      thickness: 0.006,
      map: wingMembraneTex,
    }),
    buildWingMembranePanel({
      name: 'WingMembraneInner_L',
      edgeA: [pWrist, pF3Mid, pF3Tip],
      edgeB: [pWrist, pElbow, [pRoot[0] - 0.01 * ws, pRoot[1] - 0.045, pRoot[2] + 0.015]],
      archApex: [pElbow[0] + 0.04 * ws, 1.17, -0.26],
      scallopDepth: 0.28,
      thickness: 0.006,
      map: wingMembraneTex,
    })
  );

  wingsGroup.add(wingLeft, H.mirrorX(wingLeft, { replaceFrom: '_L', replaceTo: '_R' }));
  root.add(wingsGroup);

  // ===================================================================
  // 6. 太いドラゴン尻尾（背側赤鱗＋腹側蛇腹＋背ビレ列）
  // ===================================================================
  const tailGroup = H.group('TailGroup');

  // S字ヒップからどっしり一体で生える、大きく後ろへ広がる美しいドラゴン尻尾
  const tailControlPts = [
    [0.0, 0.785, -0.062],    // 腰内部へ馴染む太い付け根
    [0.022, 0.748, -0.142],  // お尻出口
    [0.135, 0.635, -0.248],  // 左後ろへの大きな膨らみ
    [0.195, 0.475, -0.335],  // 左下カーブ
    [0.105, 0.315, -0.395],  // 下端回り込み
    [-0.085, 0.245, -0.44],  // 後ろ横切り
    [-0.235, 0.195, -0.46],  // 右側抜け
    [-0.222, 0.12, -0.435],  // 先端跳ね
  ];
  const tailRadiiX = [0.074, 0.07, 0.062, 0.052, 0.04, 0.028, 0.016, 0.004];
  const tailRadiiY = [0.082, 0.076, 0.066, 0.055, 0.042, 0.03, 0.017, 0.004];

  // 背側ベクトルを常に「後ろ外上側」へ向けることで、蛇腹が必ず腹側（内前下側）に来る
  const tailUpFn = (v) => {
    const zBack = -0.92;
    const xOut = THREE.MathUtils.lerp(0.28, -0.35, v);
    const yUp = THREE.MathUtils.lerp(0.32, 0.22, v);
    return new THREE.Vector3(xOut, yUp, zBack).normalize();
  };

  const tailMesh = buildOrientedTube({
    name: 'DragonTail',
    points: tailControlPts,
    radiiX: tailRadiiX,
    radiiY: tailRadiiY,
    segments: 48,
    radialSegments: 20,
    tension: 0.45,
    upFn: tailUpFn,
    map: tailTex,
    color: 0xffffff,
    roughness: 0.64,
    materialTag: 'custom',
    blender: { style: 'anime_toon', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.0026 },
  });
  tailGroup.add(tailMesh);

  // 背ビレ列（15個のスパイク）
  const tailCurve = new THREE.CatmullRomCurve3(
    tailControlPts.map((p) => new THREE.Vector3(...p)),
    false,
    'catmullrom',
    0.45
  );
  const spikeCount = 15;
  for (let i = 0; i < spikeCount; i++) {
    const t = 0.06 + (i / (spikeCount - 1)) * 0.84;
    const center = tailCurve.getPointAt(t);
    const tangent = tailCurve.getTangentAt(t).normalize();
    const upRaw = tailUpFn(t);
    const dorsal = upRaw.clone().addScaledVector(tangent, -upRaw.dot(tangent)).normalize();
    const right = new THREE.Vector3().crossVectors(dorsal, tangent).normalize();

    const r = sampleNumericArray(tailRadiiY, t, 0.03);
    const scaleFactor = THREE.MathUtils.lerp(1.0, 0.34, t);
    const geo = createTailSpikeGeometry(0.036 * scaleFactor, 0.032 * scaleFactor, 0.012 * scaleFactor);
    const mat = new THREE.MeshStandardMaterial({ color: dragonRedHex, roughness: 0.6 });
    const spike = new THREE.Mesh(geo, mat);

    spike.position.copy(center).addScaledVector(dorsal, r * 0.84);
    // ローカル +X=right, +Y=dorsal, +Z=tangent に合わせる
    const basis = new THREE.Matrix4().makeBasis(right, dorsal, tangent);
    spike.quaternion.setFromRotationMatrix(basis);

    applyMeshProps(spike, {
      name: `TailSpike_${i}`,
      blender: { style: 'anime_toon', category: 'raw', material: 'custom', outlineWidth: 0.0018 },
    });
    tailGroup.add(spike);
  }

  root.add(tailGroup);

  // 最終安全チェック: 全体底面が Y = 0.000 からずれていれば微調整
  H.groundTo(root, 0);
  return root;
}
