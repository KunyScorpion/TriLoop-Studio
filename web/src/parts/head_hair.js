import * as THREE from 'three';

// =====================================================================
// 頭部・髪型・角・エルフ耳 自己完結モジュール (Iteration 7)
// 規約: userData には JSON シリアライズ可能なプリミティブ値のみ格納すること
// =====================================================================

const HEAD_CENTER = new THREE.Vector3(0, 1.376, -0.008);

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

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gaussian(x, center, width) {
  const d = (x - center) / width;
  return Math.exp(-d * d);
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
    const upVec = up.addScaledVector(tangent, -up.dot(tangent)).normalize();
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

// =====================================================================
// 頭皮法線追従アニメ髪リボンビルダー (クレセント＋稜線ブレード断面)
// =====================================================================

function buildHeadHairStrand(opts = {}) {
  const rawPts = opts.points || [];
  const curvePts = rawPts.map((p) =>
    p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])
  );
  const curve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', opts.tension ?? 0.45);
  const segments = Math.max(8, opts.segments ?? 20);
  const radialSegments = Math.max(8, opts.radialSegments ?? 10);
  const widths = opts.widths ?? [0.04, 0.032, 0.002];
  const thicknesses = opts.thicknesses ?? [0.016, 0.012, 0.0018];
  const arch = opts.arch ?? 0.24;
  const ridge = opts.ridge ?? 0.34;
  const rollAngles = opts.rollAngles ?? 0;
  const refCenter = opts.refCenter instanceof THREE.Vector3 ? opts.refCenter : HEAD_CENTER;
  const tipSharp = opts.tipSharp !== undefined ? opts.tipSharp : true;

  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = radialSegments + 1;
  const ringCenters = [];
  const ringTangents = [];
  const qRoll = new THREE.Quaternion();

  let prevNrm = null;

  for (let i = 0; i <= segments; i++) {
    const v = i / segments;
    const center = curve.getPointAt(v);
    const tangent = curve.getTangentAt(v).normalize();
    ringCenters.push(center);
    ringTangents.push(tangent);

    // 頭皮中心から外向きのベクトルを厚み方向（表裏軸）の基準とする
    let outDir = center.clone().sub(refCenter);
    if (opts.outBias) {
      outDir.add(opts.outBias);
    }
    if (outDir.lengthSq() < 1e-8) {
      outDir.set(0, 0, 1);
    } else {
      outDir.normalize();
    }

    // 接線とほぼ平行な区間は前フレームの法線から安定補間
    let nrm = outDir.clone().addScaledVector(tangent, -outDir.dot(tangent));
    if (nrm.lengthSq() < 1e-5) {
      nrm = prevNrm
        ? prevNrm.clone().addScaledVector(tangent, -prevNrm.dot(tangent))
        : new THREE.Vector3(0, 0, 1).addScaledVector(tangent, -tangent.z);
    }
    nrm.normalize();
    if (prevNrm && nrm.dot(prevNrm) < 0) {
      // 急激な180°フリップ防止
      nrm.negate();
    }
    prevNrm = nrm.clone();

    const roll = Array.isArray(rollAngles) ? sampleNumericArray(rollAngles, v, 0) : rollAngles * v;
    if (Math.abs(roll) > 1e-5) {
      qRoll.setFromAxisAngle(tangent, roll);
      nrm.applyQuaternion(qRoll).normalize();
    }
    const widthDir = new THREE.Vector3().crossVectors(tangent, nrm).normalize();

    let wVal = sampleNumericArray(widths, v, 0.03);
    let tVal = sampleNumericArray(thicknesses, v, 0.012);
    if (tipSharp && v > 0.85) {
      const tipK = (v - 0.85) / 0.15;
      wVal = THREE.MathUtils.lerp(wVal, Math.max(0.0014, wVal * 0.16), tipK * tipK);
      tVal = THREE.MathUtils.lerp(tVal, Math.max(0.0012, tVal * 0.25), tipK * tipK);
    }
    const halfW = Math.max(0.0008, wVal * 0.5);
    const halfT = Math.max(0.0006, tVal * 0.5);

    for (let j = 0; j <= radialSegments; j++) {
      const u = j / radialSegments;
      const theta = u * Math.PI * 2;
      const sx = Math.cos(theta);
      const sy = Math.sin(theta);

      // アニメ調クレセント＋中央稜線ブレード断面（両端シャープ、内側フラット、外側丸み＋稜線）
      const lx = Math.sign(sx) * Math.pow(Math.abs(sx), 0.92);
      let ly;
      if (sy >= 0) {
        const dome = Math.pow(sy, 0.85);
        const peak = Math.pow(1 - Math.abs(sx), 1.6) * ridge;
        ly = dome * 0.72 + peak;
      } else {
        ly = -Math.pow(-sy, 1.2) * 0.36;
      }
      // 頭皮に沿う緩やかなクレセント湾曲
      ly -= sx * sx * arch;

      const p = center
        .clone()
        .addScaledVector(widthDir, lx * halfW)
        .addScaledVector(nrm, ly * halfT);

      positions.push(p.x, p.y, p.z);
      uvs.push(u, v);
    }
  }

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

  // 始端・終端キャップ
  const startCenter = ringCenters[0];
  const startOut = ringTangents[0].clone().negate();
  const sIdx = positions.length / 3;
  positions.push(startCenter.x, startCenter.y, startCenter.z);
  uvs.push(0.5, 0);
  for (let j = 0; j < radialSegments; j++) {
    pushTriOriented(indices, positions, sIdx, j, j + 1, startOut);
  }

  const endCenter = ringCenters[segments];
  const endOut = ringTangents[segments];
  const eIdx = positions.length / 3;
  const base = segments * ringStride;
  positions.push(endCenter.x, endCenter.y, endCenter.z);
  uvs.push(0.5, 1);
  for (let j = 0; j < radialSegments; j++) {
    pushTriOriented(indices, positions, eIdx, base + j + 1, base + j, endOut);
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
    color: opts.map ? 0xffffff : (opts.color ?? 0xf09986),
    map: opts.map || null,
    roughness: opts.roughness ?? 0.56,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return applyMeshProps(mesh, opts, {
    style: 'anime_toon',
    category: 'organic',
    material: 'hair',
    subdiv: 1,
    outlineWidth: opts.outlineWidth ?? 0.0014,
  });
}

// =====================================================================
// 28×48 パラメトリック彫刻アニメ頭部メッシュ
// side.jpg 準拠: 額→眉間→小さな上向き鼻→人中→口元→繊細な丸み顎→切れ上がる顎ライン
// UV規約: u = 0.5 が正面 (+Z), v = 0..1 が下→上
// =====================================================================

function buildAnimeHeadMesh(opts = {}) {
  const vSeg = 28;
  const rSeg = 48;
  const headH = 0.242; // ワールド Y = 1.248 .. 1.490

  // 垂直方向プロファイル（ぷっくり頬＋柔らかな小顎U字＋丸い後頭部）
  const rxCurve = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.025),   // 首受け底
    new THREE.Vector2(0.06, 0.048),  // 柔らかな顎先高さ（尖り過ぎ防止）
    new THREE.Vector2(0.14, 0.072),  // 下顎カーブ（丸みのある可愛らしいV-U）
    new THREE.Vector2(0.26, 0.092),  // 頬ふっくら下部
    new THREE.Vector2(0.40, 0.100),  // 頬〜目元横幅ピーク
    new THREE.Vector2(0.56, 0.101),  // こめかみ
    new THREE.Vector2(0.74, 0.096),  // 額上部
    new THREE.Vector2(0.90, 0.072),  // 頭頂カーブ
    new THREE.Vector2(0.97, 0.038),
    new THREE.Vector2(1.00, 0.006),
  ]);

  const rzFrontCurve = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.026),   // 顎裏の首側
    new THREE.Vector2(0.06, 0.060),  // 顎先の前方位置
    new THREE.Vector2(0.14, 0.074),  // 下唇〜顎前面
    new THREE.Vector2(0.25, 0.082),  // 口元前面
    new THREE.Vector2(0.36, 0.086),  // 鼻根〜頬
    new THREE.Vector2(0.48, 0.087),  // 目元高さ
    new THREE.Vector2(0.64, 0.090),  // おでこ丸み
    new THREE.Vector2(0.80, 0.082),  // 生え際
    new THREE.Vector2(0.93, 0.056),
    new THREE.Vector2(1.00, 0.006),
  ]);

  const rzBackCurve = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.028),   // 後頸部接続
    new THREE.Vector2(0.10, 0.042),  // 顎下〜後頸
    new THREE.Vector2(0.24, 0.068),  // 後頭部下
    new THREE.Vector2(0.42, 0.095),  // 後頭部の丸み
    new THREE.Vector2(0.60, 0.102),  // 後頭部ピーク
    new THREE.Vector2(0.78, 0.095),
    new THREE.Vector2(0.92, 0.064),
    new THREE.Vector2(1.00, 0.006),
  ]);

  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = rSeg + 1;
  const ringCenters = [];

  for (let i = 0; i <= vSeg; i++) {
    const v = i / vSeg;
    const baseY = v * headH;
    const rxBase = Math.max(0.004, rxCurve.getPointAt(v).y);
    const rzF = Math.max(0.004, rzFrontCurve.getPointAt(v).y);
    const rzB = Math.max(0.004, rzBackCurve.getPointAt(v).y);

    let sumX = 0, sumY = 0, sumZ = 0;

    for (let j = 0; j <= rSeg; j++) {
      const u = j / rSeg;
      // u = 0.5 が正面 (+Z) に来る角度規約
      const angle = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const absA = Math.abs(angle);

      let x = sinA * rxBase;
      let y = baseY;
      let z = cosA >= 0 ? cosA * rzF : cosA * rzB;

      // 顎先はキュッとさせすぎず柔らかなU字ラインにし、耳下へなだらかに上がる
      const chinRegion = smoothstep(0.26, 0.04, v);
      if (cosA > -0.15) {
        const frontW = Math.max(0, cosA);
        // 過度なV字ピンチを撤廃し、控えめで可愛い小顎シェイプに
        x *= 1.0 - 0.07 * chinRegion * smoothstep(0.15, 0.95, frontW);
        y -= 0.0025 * gaussian(absA, 0.0, 0.55) * gaussian(v, 0.08, 0.09);
        y += 0.011 * smoothstep(0.35, 1.50, absA) * gaussian(v, 0.14, 0.15);
        // 顎下の滑らかな引き込み
        const underJaw = smoothstep(0.16, 0.0, v) * smoothstep(0.55, 1.55, absA);
        z -= underJaw * 0.005;
      } else {
        const backJaw = smoothstep(0.26, 0.02, v);
        z += backJaw * 0.004 * Math.abs(cosA);
      }

      // ぷっくりした頬の丸み（front.jpg 準拠の柔らかく幼可愛い輪郭）
      const cheekAngle = gaussian(absA, 0.72, 0.44);
      const cheekV = gaussian(v, 0.25, 0.13);
      const cheekBulge = cheekAngle * cheekV;
      x += Math.sign(sinA) * 0.009 * cheekBulge;
      z += Math.max(0, cosA) * 0.004 * cheekBulge;

      // 目元〜口元領域を穏やかにフラット化してテクスチャ歪み・影割れを抑制
      const faceFlat = gaussian(v, 0.36, 0.18) * Math.pow(Math.max(0, cosA), 2.0);
      z -= faceFlat * 0.0045;

      // side.jpg 準拠の横顔彫刻: 穏やかな眉間 → 小さな上向き鼻 → 繊細な人中・口元 → 丸み小顎
      const profileCenter = gaussian(absA, 0.0, 0.20);
      const noseCenter = gaussian(absA, 0.0, 0.14);

      // 小さな上向きアニメ鼻（+0.011m で尖り過ぎない可愛さ）
      const noseTip = gaussian(v, 0.315, 0.034) * noseCenter;
      const noseBridge = gaussian(v, 0.370, 0.042) * noseCenter;
      z += noseTip * 0.011 + noseBridge * 0.003;
      y += noseTip * 0.0015;

      // 眉間・鼻下の繊細な凹凸
      z -= gaussian(v, 0.430, 0.048) * profileCenter * 0.0020;
      z -= gaussian(v, 0.265, 0.028) * profileCenter * 0.0028;

      // 口元の穏やかな丸み
      z += gaussian(v, 0.215, 0.038) * profileCenter * 0.0032;

      // 下唇下の小さなくびれと丸い小顎先
      z -= gaussian(v, 0.148, 0.028) * profileCenter * 0.0022;
      z += gaussian(v, 0.095, 0.042) * profileCenter * 0.0040;

      // 後頭部のふんわりボリューム
      if (cosA < -0.2) {
        const backVol = gaussian(v, 0.56, 0.22) * Math.pow(-cosA, 1.4);
        z -= backVol * 0.005;
      }

      // 横幅バランス（front.jpg の可愛らしい少し丸めのアニメ比率）
      const sx = 1.07;
      const sy = 1.0;
      const sz = 1.04;
      x *= sx;
      y *= sy;
      z *= sz;

      positions.push(x, y, z);
      uvs.push(u, v);
      if (j < rSeg) {
        sumX += x;
        sumY += y;
        sumZ += z;
      }
    }

    ringCenters.push(new THREE.Vector3(sumX / rSeg, sumY / rSeg, sumZ / rSeg));
  }

  const tmpOut = new THREE.Vector3();
  for (let i = 0; i < vSeg; i++) {
    const cMid = new THREE.Vector3().lerpVectors(ringCenters[i], ringCenters[i + 1], 0.5);
    for (let j = 0; j < rSeg; j++) {
      const a = i * ringStride + j;
      const b = i * ringStride + (j + 1);
      const c = (i + 1) * ringStride + (j + 1);
      const d = (i + 1) * ringStride + j;
      const qa = new THREE.Vector3(
        (positions[a * 3] + positions[b * 3] + positions[c * 3] + positions[d * 3]) * 0.25,
        (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1] + positions[d * 3 + 1]) * 0.25,
        (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2] + positions[d * 3 + 2]) * 0.25
      );
      tmpOut.subVectors(qa, cMid);
      pushTriOriented(indices, positions, a, b, d, tmpOut);
      pushTriOriented(indices, positions, b, c, d, tmpOut);
    }
  }

  // 底面キャップ（-Y向き）
  const botC = ringCenters[0];
  const botIdx = positions.length / 3;
  positions.push(botC.x, botC.y, botC.z);
  uvs.push(0.5, 0);
  const downN = new THREE.Vector3(0, -1, 0);
  for (let j = 0; j < rSeg; j++) {
    pushTriOriented(indices, positions, botIdx, j + 1, j, downN);
  }

  // 頭頂キャップ（+Y向き）
  const topC = ringCenters[vSeg];
  const topIdx = positions.length / 3;
  const topBase = vSeg * ringStride;
  positions.push(topC.x, topC.y, topC.z);
  uvs.push(0.5, 1);
  const upN = new THREE.Vector3(0, 1, 0);
  for (let j = 0; j < rSeg; j++) {
    pushTriOriented(indices, positions, topIdx, topBase + j, topBase + j + 1, upN);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothTubeSeamNormals(geo, vSeg + 1, rSeg);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: opts.map || null,
    roughness: 0.72,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return applyMeshProps(mesh, {
    name: 'DragonHead',
    position: opts.position || [0, 1.248, 0.002],
    receiveShadow: false,
    blender: { style: 'anime_toon', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.0021 },
  });
}

// =====================================================================
// 頭頂・側頭・後頭部専用ベースドーム（隙間ゼロ＆顔面 +Z 開口を確保）
// =====================================================================

function buildHairBaseDome(opts = {}) {
  const vSeg = 20;
  const rSeg = 40;
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = rSeg + 1;
  const ringCenters = [];

  for (let i = 0; i <= vSeg; i++) {
    const v = i / vSeg;
    // v=0 が襟足側下端, v=1 が頭頂
    const thetaV = v * Math.PI * 0.88 + 0.12;
    const baseY = 1.272 + (1 - Math.cos(thetaV)) * 0.118;
    const radScale = Math.sin(thetaV);
    const rx = (0.112 + 0.012 * gaussian(v, 0.45, 0.35)) * (0.28 + 0.78 * radScale);
    const rzBack = (0.114 + 0.016 * gaussian(v, 0.48, 0.34)) * (0.28 + 0.80 * radScale);
    const rzFront = (0.098 + 0.010 * gaussian(v, 0.65, 0.25)) * (0.28 + 0.76 * radScale);

    let sumX = 0, sumY = 0, sumZ = 0;
    for (let j = 0; j <= rSeg; j++) {
      const u = j / rSeg;
      const angle = (u - 0.5) * Math.PI * 2; // u=0.5 が +Z
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      let x = sinA * rx;
      let y = baseY;
      let z = cosA >= 0 ? cosA * rzFront : cosA * rzBack;

      // 正面顔面エリア (+Z, 下側) は上方向へアーチ状に逃がして顔テクスチャを絶対遮らない
      if (cosA > -0.10) {
        const frontFactor = smoothstep(-0.10, 0.85, cosA);
        const lowFactor = smoothstep(0.66, 0.0, v);
        // 前髪生え際の上側へ引き上げ＆奥へ少し寄せてベース帽子化を防ぐ
        y += frontFactor * lowFactor * 0.128;
        z -= frontFactor * lowFactor * 0.036;
      }

      // 襟足〜側頭部の丸みボリュームをわずかに強調
      if (cosA < -0.15) {
        const backPuff = gaussian(v, 0.46, 0.28) * Math.pow(-cosA, 0.9);
        z -= backPuff * 0.010;
        x += Math.sign(sinA) * backPuff * 0.005;
      }

      positions.push(x, y, z);
      uvs.push(u, v);
      if (j < rSeg) {
        sumX += x;
        sumY += y;
        sumZ += z;
      }
    }
    ringCenters.push(new THREE.Vector3(sumX / rSeg, sumY / rSeg, sumZ / rSeg));
  }

  const tmpOut = new THREE.Vector3();
  for (let i = 0; i < vSeg; i++) {
    const cMid = new THREE.Vector3().lerpVectors(ringCenters[i], ringCenters[i + 1], 0.5);
    for (let j = 0; j < rSeg; j++) {
      const a = i * ringStride + j;
      const b = i * ringStride + (j + 1);
      const c = (i + 1) * ringStride + (j + 1);
      const d = (i + 1) * ringStride + j;
      const qa = new THREE.Vector3(
        (positions[a * 3] + positions[b * 3] + positions[c * 3] + positions[d * 3]) * 0.25,
        (positions[a * 3 + 1] + positions[b * 3 + 1] + positions[c * 3 + 1] + positions[d * 3 + 1]) * 0.25,
        (positions[a * 3 + 2] + positions[b * 3 + 2] + positions[c * 3 + 2] + positions[d * 3 + 2]) * 0.25
      );
      tmpOut.subVectors(qa, cMid);
      pushTriOriented(indices, positions, a, b, d, tmpOut);
      pushTriOriented(indices, positions, b, c, d, tmpOut);
    }
  }

  // 底面・頭頂キャップ
  const botC = ringCenters[0];
  const botIdx = positions.length / 3;
  positions.push(botC.x, botC.y + 0.012, botC.z - 0.018);
  uvs.push(0.5, 0);
  const downN = new THREE.Vector3(0, -1, 0);
  for (let j = 0; j < rSeg; j++) {
    pushTriOriented(indices, positions, botIdx, j + 1, j, downN);
  }

  const topC = ringCenters[vSeg];
  const topIdx = positions.length / 3;
  const topBase = vSeg * ringStride;
  positions.push(topC.x, topC.y + 0.002, topC.z);
  uvs.push(0.5, 1);
  const upN = new THREE.Vector3(0, 1, 0);
  for (let j = 0; j < rSeg; j++) {
    pushTriOriented(indices, positions, topIdx, topBase + j, topBase + j + 1, upN);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothTubeSeamNormals(geo, vSeg + 1, rSeg);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    color: opts.map ? 0xffffff : (opts.color ?? 0xf09986),
    map: opts.map || null,
    roughness: 0.56,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return applyMeshProps(mesh, {
    name: 'HairBaseDome',
    receiveShadow: false,
    blender: { style: 'anime_toon', category: 'organic', material: 'hair', subdiv: 1, outlineWidth: 0.0018 },
  });
}

// =====================================================================
// 20×20 カスタム彫刻エルフ耳メッシュ（内耳凹みコンカ＋耳輪リム＋後上方鋭角）
// =====================================================================

function buildElfEarMesh(opts = {}) {
  const seg = 22;
  const radial = 20;
  const len = 0.098; // 側面でも正面でも髪からしっかり覗くシャープな長さ

  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = radial + 1;
  const ringCenters = [];

  for (let i = 0; i <= seg; i++) {
    const t = i / seg; // 0 = 根元, 1 = 先端
    // 耳の軸方向カーブ（+X 外へ、+Y 上方へ、-Z 後ろへ滑らかに反る）
    const cx = t * len;
    const cy = Math.pow(t, 1.12) * 0.028 + Math.sin(t * Math.PI) * 0.005;
    const cz = -Math.pow(t, 1.15) * 0.026;

    // 垂直高さ（根元の幅を少し豊かにして側面から美しい三角形の耳シルエットにする）
    const hProfile =
      t < 0.24
        ? THREE.MathUtils.lerp(0.024, 0.026, t / 0.24)
        : 0.026 * Math.pow(1 - (t - 0.24) / 0.76, 1.18);
    const halfH = Math.max(0.0014, hProfile);

    // 前後厚み（根元ふっくら、先端シャープ）
    const baseThick = Math.max(0.0014, 0.0125 * Math.pow(1 - t * 0.86, 1.08));

    // 上縁が緩やかなS字で少し反り返る
    const yCenterShift = Math.sin(t * Math.PI * 0.9) * 0.003;
    ringCenters.push(new THREE.Vector3(cx, cy + yCenterShift, cz));

    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const theta = u * Math.PI * 2;
      // sy: -1 (下縁) .. +1 (上縁/耳輪)
      const sy = Math.sin(theta);
      // sz: +1 (前面/内耳側) .. -1 (背面)
      const sz = Math.cos(theta);

      // 下側の丸み vs 上側のシャープな縁
      const yOff = sy * halfH * (sy > 0 ? 1.06 : 0.92);
      // 前面 (+sz) にコンカ（内耳の凹み）、上下の縁は耳輪リムで丸く隆起させる
      let zOff;
      if (sz >= 0) {
        const rim = smoothstep(0.55, 0.98, Math.abs(sy));
        const concMask = (1 - rim) * smoothstep(0.02, 0.22, t) * smoothstep(0.90, 0.35, t);
        const rimBump = rim * 0.42 * (1 - t * 0.65);
        zOff = (sz * (0.48 - 0.38 * concMask) + rimBump * sz) * baseThick;
      } else {
        // 背面 (-sz) は滑らかな丸み
        zOff = sz * baseThick * 0.82;
      }

      // わずかに耳先を後ろへ反らす
      const xOff = cx - (sz > 0 ? 0.002 * (1 - Math.abs(sy)) * smoothstep(0.15, 0.7, t) : 0);

      positions.push(xOff, cy + yCenterShift + yOff, cz + zOff);
      // UV: v=0 根元〜v=1 先端、u は前面中央(0.5)付近が内耳の凹みになるよう調整
      uvs.push(u, t);
    }
  }

  const tmpOut = new THREE.Vector3();
  for (let i = 0; i < seg; i++) {
    const cMid = new THREE.Vector3().lerpVectors(ringCenters[i], ringCenters[i + 1], 0.5);
    for (let j = 0; j < radial; j++) {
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

  // 根元キャップ & 先端キャップ
  const sIdx = positions.length / 3;
  positions.push(ringCenters[0].x, ringCenters[0].y, ringCenters[0].z);
  uvs.push(0.5, 0);
  const startOut = new THREE.Vector3(-1, 0, 0);
  for (let j = 0; j < radial; j++) {
    pushTriOriented(indices, positions, sIdx, j, j + 1, startOut);
  }

  const eIdx = positions.length / 3;
  const eBase = seg * ringStride;
  positions.push(ringCenters[seg].x + 0.002, ringCenters[seg].y + 0.0008, ringCenters[seg].z - 0.0006);
  uvs.push(0.5, 1);
  const endOut = new THREE.Vector3(1, 0.25, -0.22).normalize();
  for (let j = 0; j < radial; j++) {
    pushTriOriented(indices, positions, eIdx, eBase + j + 1, eBase + j, endOut);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothTubeSeamNormals(geo, seg + 1, radial);
  geo.computeBoundingBox();
  geo.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    color: opts.map ? 0xffffff : (opts.color ?? 0xfde2d2),
    map: opts.map || null,
    roughness: 0.72,
    metalness: 0.0,
  });

  const mesh = new THREE.Mesh(geo, mat);
  return applyMeshProps(mesh, {
    name: opts.name || 'ElfEar_L',
    position: opts.position || [0.098, 1.350, -0.010],
    rotation: opts.rotation || [0.04, -0.18, 0.02],
    receiveShadow: false,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0018 },
  });
}

/**
 * エルフ耳専用テクスチャ（512×512）: 肌ベース＋前面コンカ（u=0.0/1.0 が +Z 内耳側）に柔らかな桃色陰影
 */
function createEarTexture(H, params) {
  const skinColor = params.skinColor || '#fde2d2';
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = skinColor;
      ctx.fillRect(0, 0, w, h);

      // u=0 / u=1 付近が sz=+1 (前面・内耳凹み)。v=0.12..0.72 (canvas y=0.28..0.88) に淡い桃色陰影
      const drawInnerTint = (cx) => {
        const g = ctx.createRadialGradient(cx, h * 0.62, 6, cx, h * 0.62, w * 0.24);
        g.addColorStop(0.0, 'rgba(222, 128, 118, 0.62)');
        g.addColorStop(0.52, 'rgba(232, 152, 140, 0.28)');
        g.addColorStop(1.0, 'rgba(232, 152, 140, 0.0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, 0, w, h);
      };
      drawInnerTint(0);
      drawInnerTint(w);

      // 先端にほんのり赤み
      const tipGrad = ctx.createLinearGradient(0, 0, 0, h * 0.36);
      tipGrad.addColorStop(0.0, 'rgba(226, 142, 132, 0.30)');
      tipGrad.addColorStop(1.0, 'rgba(226, 142, 132, 0.0)');
      ctx.fillStyle = tipGrad;
      ctx.fillRect(0, 0, w, h * 0.36);

      // 繊細な内耳の折れ線（アニメ調のディテール）
      ctx.strokeStyle = 'rgba(176, 102, 92, 0.42)';
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(w * 0.04, h * 0.78);
      ctx.quadraticCurveTo(w * 0.06, h * 0.56, w * 0.01, h * 0.38);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(w * 0.96, h * 0.78);
      ctx.quadraticCurveTo(w * 0.94, h * 0.56, w * 0.99, h * 0.38);
      ctx.stroke();
    },
    { width: 512, height: 512, name: 'dragon_ear_tex', wrapS: THREE.RepeatWrapping }
  );
}

// =====================================================================
// ドラゴン角 7制御点立体S字ビルダー (72×22 分割 + 13段非対称3Dステップ節)
// =====================================================================

const HORN_RIDGE_COUNT = 13;
const HORN_RIDGE_START = 0.03;
const HORN_RIDGE_END = 0.78;

function sampleHornRidgeWave(v) {
  if (v < HORN_RIDGE_START || v > HORN_RIDGE_END) return 0;
  const k = (v - HORN_RIDGE_START) / (HORN_RIDGE_END - HORN_RIDGE_START);
  const fadeIn = smoothstep(0.0, 0.08, k);
  const fadeOut = smoothstep(1.0, 0.78, k);
  const phase = k * HORN_RIDGE_COUNT;
  const frac = phase - Math.floor(phase);
  // 非対称ステップ状リング（先端側に鋭い溝アンダーカット、根元側に丸い山）
  const wave =
    frac < 0.72
      ? Math.sin((frac / 0.72) * Math.PI * 0.85) * 1.0 - 0.12
      : THREE.MathUtils.lerp(Math.sin(0.85 * Math.PI) - 0.12, -0.78, (frac - 0.72) / 0.28);
  return wave * fadeIn * fadeOut;
}

function buildDragonHornMesh(opts = {}) {
  const hornPoints = [
    [0.064, 1.440, -0.008], // 根元（頭頂側面の髪から太くどっしり生える）
    [0.118, 1.430, -0.048], // 外＋後ろへ力強く張り出す
    [0.168, 1.448, -0.088], // 大きく後ろ外へ回り込む肘カーブ
    [0.188, 1.496, -0.106], // 勢いよく立ち上がる
    [0.182, 1.546, -0.104], // 上方への力強い湾曲
    [0.178, 1.586, -0.096], // 立体S字のわずかな絞り
    [0.194, 1.620, -0.092], // 優雅に外・上へ跳ね返るシャープ先端
  ];
  const hornRadiiX = [0.041, 0.038, 0.032, 0.025, 0.017, 0.0095, 0.0022];
  const hornRadiiY = [0.039, 0.036, 0.030, 0.023, 0.016, 0.0090, 0.0022];

  return buildOrientedTube({
    name: opts.name || 'DragonHorn_L',
    points: hornPoints,
    radiiX: hornRadiiX,
    radiiY: hornRadiiY,
    segments: 72,
    radialSegments: 22,
    tension: 0.48,
    radiusMod: (v) => 1.0 + sampleHornRidgeWave(v) * 0.115,
    upFn: (v) => new THREE.Vector3(0, THREE.MathUtils.lerp(0.15, 0.0, v), 1).normalize(),
    map: opts.map || null,
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.02,
    receiveShadow: false,
    materialTag: 'custom',
    blender: { style: 'anime_toon', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.0024 },
  });
}

// =====================================================================
// テクスチャ生成群（髪・顔・角）
// =====================================================================

/**
 * 髪グラデーションテクスチャ（512×512）
 * 根元〜中間〜天使の輪ハイライト〜毛先で毛束の立体感を強調
 */
function createHairTexture(H, params) {
  const baseHex = params.hairColor || '#f09986';
  const baseCol = new THREE.Color(baseHex);
  const rootCol = baseCol.clone().offsetHSL(-0.01, 0.05, -0.07);
  const hiCol = baseCol.clone().offsetHSL(0.01, 0.02, 0.10);
  const tipCol = baseCol.clone().offsetHSL(-0.008, 0.04, -0.03);

  return H.canvasTexture(
    (ctx, w, h) => {
      // CanvasTexture flipY=true のため y=0 が v=1 (毛先), y=h が v=0 (根元)
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0.0, `#${rootCol.getHexString()}`);
      grad.addColorStop(0.28, `#${baseCol.getHexString()}`);
      grad.addColorStop(0.45, `#${hiCol.getHexString()}`);
      grad.addColorStop(0.62, `#${baseCol.getHexString()}`);
      grad.addColorStop(1.0, `#${tipCol.getHexString()}`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // 繊細な縦筋のツヤライン（アニメ髪の毛流れ表現）
      for (let i = 0; i < 24; i++) {
        const x = (i / 24) * w;
        const alpha = (i % 3 === 0) ? 0.10 : 0.045;
        ctx.fillStyle = i % 2 === 0
          ? `rgba(255, 232, 224, ${alpha})`
          : `rgba(176, 86, 72, ${alpha * 0.7})`;
        ctx.fillRect(x, 0, w / 42, h);
      }
    },
    { width: 512, height: 512, name: 'dragon_hair_tex', wrapS: THREE.RepeatWrapping }
  );
}

/**
 * 顔テクスチャ（2048×2048）
 * Iteration 4: 頭部円周(u≈0.62m) vs 高さ(v=0.242m) の約2.56:1 UVアスペクト比を厳密補正！
 * detail.jpg 準拠: 縦に大きく丸く輝く黄金猫目 + 鋭い縦長スリット瞳孔 + 大きく開いた笑顔 Gao! 八重歯
 */
function createDragonFaceTexture(H, params) {
  const skinColor = params.skinColor || '#fde2d2';
  const eyeColor = params.eyeColor || '#f2ce3c';
  const gao = Boolean(params.gaoExpression);

  // UV上の横スケール係数: 高さ 1.0 = 0.242m に対し、前面円周 1.0 ≈ 0.62m -> 0.242 / 0.62 ≈ 0.39
  const UX = 0.39;

  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = skinColor;
      ctx.fillRect(0, 0, w, h);

      // おでこ上部の柔らかな前髪ドロップシャドウ
      const topGrad = ctx.createLinearGradient(0, 0, 0, h * 0.44);
      topGrad.addColorStop(0.0, 'rgba(202, 124, 110, 0.20)');
      topGrad.addColorStop(0.60, 'rgba(212, 138, 124, 0.06)');
      topGrad.addColorStop(1.0, 'rgba(212, 138, 124, 0.0)');
      ctx.fillStyle = topGrad;
      ctx.fillRect(0, 0, w, h * 0.44);

      const cx = w * 0.5;
      const eyeY = h * (1 - 0.440); // v = 0.440 -> 0.560
      // 目の間隔: 実寸左右 ±0.044m -> u方向 ±0.071
      const eyeSpacing = w * 0.071;
      // 1つの目: 実寸 ~0.046m幅 × ~0.046m高 (正方形〜やや縦長の可愛らしい大きな丸目！)
      const eyeR = h * 0.095; // 垂直半径 (直径 ≈ 0.046m)

      const drawEye = (side) => {
        const ex = cx + side * eyeSpacing;
        ctx.save();
        // UVアスペクト比補正: 中心(ex, eyeY)を原点として X軸のみ UX 倍に圧縮して正円座標で美しく描画！
        ctx.translate(ex, eyeY);
        ctx.scale(UX, 1.0);

        const ew = eyeR * 1.04; // 正円座標上の半幅 (実寸 ≈ 0.024m -> 幅 0.048m)
        const eh = eyeR * 0.96; // 正円座標上の半高 (実寸 ≈ 0.022m -> 高 0.044m)

        // 白目パス（大きく愛らしい丸みアーモンド形）
        const eyePath = () => {
          ctx.beginPath();
          ctx.moveTo(-side * ew * 0.96, eh * 0.12);
          ctx.bezierCurveTo(
            -side * ew * 0.72, -eh * 0.92,
            side * ew * 0.62, -eh * 0.94,
            side * ew * 1.04, -eh * 0.06
          );
          ctx.bezierCurveTo(
            side * ew * 0.74, eh * 0.88,
            -side * ew * 0.58, eh * 0.90,
            -side * ew * 0.96, eh * 0.12
          );
          ctx.closePath();
        };

        eyePath();
        ctx.fillStyle = '#fffefd';
        ctx.fill();

        ctx.save();
        eyePath();
        ctx.clip();

        // 上まぶた直下の繊細なドロップシャドウ
        const lidShadow = ctx.createLinearGradient(0, -eh * 0.95, 0, eh * 0.08);
        lidShadow.addColorStop(0.0, 'rgba(138, 102, 108, 0.36)');
        lidShadow.addColorStop(0.45, 'rgba(148, 114, 118, 0.14)');
        lidShadow.addColorStop(1.0, 'rgba(148, 114, 118, 0.0)');
        ctx.fillStyle = lidShadow;
        ctx.fillRect(-ew * 1.3, -eh * 1.1, ew * 2.6, eh * 1.3);

        // 虹彩（縦長でキラキラ大きく輝く黄金アンバー→レモン三日月）
        const irisRx = ew * 0.70;
        const irisRy = eh * 0.84;
        const irisY = eh * 0.04;

        const irisGrad = ctx.createLinearGradient(0, irisY - irisRy, 0, irisY + irisRy);
        irisGrad.addColorStop(0.0, '#6a4b12');
        irisGrad.addColorStop(0.24, '#b0861c');
        irisGrad.addColorStop(0.54, eyeColor);
        irisGrad.addColorStop(0.78, '#fae45e');
        irisGrad.addColorStop(1.0, '#fffac0');
        ctx.fillStyle = irisGrad;
        ctx.beginPath();
        ctx.ellipse(0, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
        ctx.fill();

        // 下部の明るいレモンイエロー三日月グロウ
        const glowGrad = ctx.createRadialGradient(
          0, irisY + irisRy * 0.50, irisRx * 0.08,
          0, irisY + irisRy * 0.44, irisRx * 0.95
        );
        glowGrad.addColorStop(0.0, 'rgba(255, 255, 218, 0.96)');
        glowGrad.addColorStop(0.55, 'rgba(255, 240, 118, 0.50)');
        glowGrad.addColorStop(1.0, 'rgba(255, 230, 90, 0.0)');
        ctx.fillStyle = glowGrad;
        ctx.beginPath();
        ctx.ellipse(0, irisY + irisRy * 0.42, irisRx * 0.90, irisRy * 0.52, 0, 0, Math.PI * 2);
        ctx.fill();

        // 虹彩上部の深い影バンド
        const irisTopShadow = ctx.createLinearGradient(0, irisY - irisRy, 0, irisY + irisRy * 0.02);
        irisTopShadow.addColorStop(0.0, 'rgba(72, 48, 12, 0.62)');
        irisTopShadow.addColorStop(0.6, 'rgba(92, 64, 16, 0.16)');
        irisTopShadow.addColorStop(1.0, 'rgba(92, 64, 16, 0.0)');
        ctx.fillStyle = irisTopShadow;
        ctx.beginPath();
        ctx.ellipse(0, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
        ctx.fill();

        // 繊細な放射ライン（24本）
        for (let a = 0; a < 24; a++) {
          const ang = (a / 24) * Math.PI * 2;
          const isBright = a % 2 === 0;
          ctx.strokeStyle = isBright ? 'rgba(255, 252, 198, 0.38)' : 'rgba(116, 80, 16, 0.24)';
          ctx.lineWidth = isBright ? 4.2 : 2.8;
          ctx.beginPath();
          ctx.moveTo(Math.cos(ang) * irisRx * 0.28, irisY + Math.sin(ang) * irisRy * 0.28);
          ctx.lineTo(Math.cos(ang) * irisRx * 0.90, irisY + Math.sin(ang) * irisRy * 0.90);
          ctx.stroke();
        }

        // 虹彩外輪リング
        ctx.strokeStyle = '#5a3d10';
        ctx.lineWidth = 9.0;
        ctx.beginPath();
        ctx.ellipse(0, irisY, irisRx, irisRy, 0, 0, Math.PI * 2);
        ctx.stroke();

        // 鋭いドラゴン縦長猫目スリット瞳孔（detail.jpg 準拠！）
        ctx.fillStyle = 'rgba(120, 82, 14, 0.42)';
        ctx.beginPath();
        ctx.ellipse(0, irisY + irisRy * 0.02, irisRx * 0.26, irisRy * 0.60, 0, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#24160a';
        ctx.beginPath();
        ctx.ellipse(0, irisY + irisRy * 0.02, irisRx * 0.16, irisRy * 0.54, 0, 0, Math.PI * 2);
        ctx.fill();

        // 3点ハイライト（正円座標で歪みゼロ！）
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(-irisRx * 0.38, irisY - irisRy * 0.36, irisRx * 0.31, irisRy * 0.23, -0.35, 0, Math.PI * 2);
        ctx.fill();

        ctx.beginPath();
        ctx.ellipse(irisRx * 0.42, irisY + irisRy * 0.36, irisRx * 0.15, irisRy * 0.12, 0.2, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
        ctx.beginPath();
        ctx.arc(irisRx * 0.42, irisY - irisRy * 0.26, irisRx * 0.095, 0, Math.PI * 2);
        ctx.fill();

        ctx.restore(); // clip 解除

        // 上まつ毛（正円座標の可変幅ベジェカーブ）
        ctx.fillStyle = '#2c1614';
        ctx.beginPath();
        ctx.moveTo(-side * ew * 0.98, eh * 0.10);
        ctx.bezierCurveTo(
          -side * ew * 0.72, -eh * 0.98,
          side * ew * 0.64, -eh * 1.06,
          side * ew * 1.16, -eh * 0.20
        );
        ctx.lineTo(side * ew * 1.02, -eh * 0.02);
        ctx.bezierCurveTo(
          side * ew * 0.58, -eh * 0.80,
          -side * ew * 0.66, -eh * 0.78,
          -side * ew * 0.92, eh * 0.12
        );
        ctx.closePath();
        ctx.fill();

        // 目尻の繊細な跳ね上げまつ毛（2本）
        ctx.strokeStyle = '#2c1614';
        ctx.lineCap = 'round';
        ctx.lineWidth = 11.0;
        ctx.beginPath();
        ctx.moveTo(side * ew * 0.94, -eh * 0.24);
        ctx.quadraticCurveTo(side * ew * 1.16, -eh * 0.36, side * ew * 1.28, -eh * 0.46);
        ctx.stroke();
        ctx.lineWidth = 7.5;
        ctx.beginPath();
        ctx.moveTo(side * ew * 0.96, -eh * 0.10);
        ctx.quadraticCurveTo(side * ew * 1.12, -eh * 0.16, side * ew * 1.22, -eh * 0.20);
        ctx.stroke();

        // 二重まぶたの柔らかな線
        ctx.strokeStyle = 'rgba(138, 70, 62, 0.72)';
        ctx.lineWidth = 6.2;
        ctx.beginPath();
        ctx.moveTo(-side * ew * 0.64, -eh * 0.96);
        ctx.quadraticCurveTo(side * ew * 0.04, -eh * 1.22, side * ew * 0.76, -eh * 0.86);
        ctx.stroke();

        // 下まつ毛
        ctx.strokeStyle = 'rgba(72, 34, 30, 0.68)';
        ctx.lineWidth = 6.5;
        ctx.beginPath();
        ctx.moveTo(-side * ew * 0.60, eh * 0.70);
        ctx.quadraticCurveTo(side * ew * 0.06, eh * 0.94, side * ew * 0.72, eh * 0.64);
        ctx.stroke();

        // 眉（温かみのあるテラコッタ茶）
        ctx.strokeStyle = '#92443a';
        ctx.lineWidth = 10.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-side * ew * 0.84, -eh * 1.38);
        ctx.quadraticCurveTo(
          side * ew * 0.06, -eh * (gao ? 1.64 : 1.50),
          side * ew * 0.78, -eh * (gao ? 1.56 : 1.36)
        );
        ctx.stroke();

        // 頬の柔らかなウォームピンクチーク
        const cheekX = side * ew * 0.42;
        const cheekY = eh * 1.16;
        const blushGrad = ctx.createRadialGradient(cheekX, cheekY, 12, cheekX, cheekY, ew * 0.82);
        blushGrad.addColorStop(0.0, 'rgba(248, 124, 122, 0.48)');
        blushGrad.addColorStop(0.6, 'rgba(248, 138, 132, 0.18)');
        blushGrad.addColorStop(1.0, 'rgba(248, 138, 132, 0.0)');
        ctx.fillStyle = blushGrad;
        ctx.beginPath();
        ctx.ellipse(cheekX, cheekY, ew * 0.82, eh * 0.36, 0, 0, Math.PI * 2);
        ctx.fill();

        // 繊細なアニメ斜線チーク（3本）
        ctx.strokeStyle = 'rgba(232, 96, 94, 0.56)';
        ctx.lineWidth = 6.2;
        ctx.lineCap = 'round';
        for (let s = -1; s <= 1; s++) {
          const bx = cheekX + s * (ew * 0.24);
          ctx.beginPath();
          ctx.moveTo(bx - 12, cheekY + 14);
          ctx.lineTo(bx + 12, cheekY - 14);
          ctx.stroke();
        }

        ctx.restore();
      };

      drawEye(-1);
      drawEye(1);

      // 3D鼻の下面に合わせた極小・繊細な影点
      const noseY = h * (1 - 0.305);
      ctx.save();
      ctx.translate(cx, noseY);
      ctx.scale(UX, 1.0);
      ctx.fillStyle = 'rgba(176, 100, 84, 0.48)';
      ctx.beginPath();
      ctx.ellipse(0, 0, 12.0, 5.5, 0.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 口（正円座標で描く detail.jpg 準拠の縦にも大きく開いた Gao! 八重歯）
      const mouthY = h * (1 - 0.236);
      ctx.save();
      ctx.translate(cx, mouthY);
      ctx.scale(UX, 1.0);

      if (gao) {
        const mw = h * 0.092;  // 正円座標上の半幅 (元気で明るい幅広スマイル)
        const mh = h * 0.092;  // 正円座標上の高さ (detail.jpg の大きく笑った Gao! 口径)

        ctx.beginPath();
        ctx.moveTo(-mw, -mh * 0.24);
        ctx.quadraticCurveTo(0, -mh * 0.44, mw, -mh * 0.24);
        ctx.bezierCurveTo(
          mw * 0.86, mh * 1.12,
          -mw * 0.86, mh * 1.12,
          -mw, -mh * 0.24
        );
        ctx.closePath();

        // 口内の奥影（深みのあるローズ）
        const mouthBg = ctx.createLinearGradient(0, -mh * 0.4, 0, mh * 1.1);
        mouthBg.addColorStop(0.0, '#782838');
        mouthBg.addColorStop(0.45, '#a83c4e');
        mouthBg.addColorStop(1.0, '#c85866');
        ctx.fillStyle = mouthBg;
        ctx.fill();

        ctx.save();
        ctx.clip();

        // 明るいピンクの舌
        const tongueGrad = ctx.createRadialGradient(0, mh * 0.72, 16, 0, mh * 0.78, mw * 0.78);
        tongueGrad.addColorStop(0.0, '#ffacb2');
        tongueGrad.addColorStop(0.65, '#f2828e');
        tongueGrad.addColorStop(1.0, '#d86070');
        ctx.fillStyle = tongueGrad;
        ctx.beginPath();
        ctx.ellipse(0, mh * 0.82, mw * 0.80, mh * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();

        // 上の歯ライン
        ctx.fillStyle = '#fffefd';
        ctx.beginPath();
        ctx.moveTo(-mw * 0.82, -mh * 0.52);
        ctx.lineTo(mw * 0.82, -mh * 0.52);
        ctx.lineTo(mw * 0.74, -mh * 0.08);
        ctx.quadraticCurveTo(0, -mh * 0.02, -mw * 0.74, -mh * 0.08);
        ctx.closePath();
        ctx.fill();

        // 下の歯（ちらっと）
        ctx.beginPath();
        ctx.ellipse(0, mh * 1.14, mw * 0.48, mh * 0.16, 0, 0, Math.PI * 2);
        ctx.fill();

        // 両端のキュートな白い八重歯2本
        const drawFang = (fx, tilt) => {
          ctx.fillStyle = '#ffffff';
          ctx.beginPath();
          ctx.moveTo(fx - mw * 0.14, -mh * 0.16);
          ctx.lineTo(fx + mw * 0.14, -mh * 0.16);
          ctx.lineTo(fx + tilt * mw * 0.03, mh * 0.34);
          ctx.closePath();
          ctx.fill();
        };
        drawFang(-mw * 0.58, -1);
        drawFang(mw * 0.58, 1);

        ctx.restore();

        // 繊細な口輪郭
        ctx.strokeStyle = '#68222c';
        ctx.lineWidth = 10.5;
        ctx.lineJoin = 'round';
        ctx.stroke();

        // 口角の小さな微笑みアクセント
        ctx.strokeStyle = 'rgba(138, 60, 62, 0.44)';
        ctx.lineWidth = 6.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-mw * 0.96, -mh * 0.24);
        ctx.lineTo(-mw * 1.10, -mh * 0.38);
        ctx.moveTo(mw * 0.96, -mh * 0.24);
        ctx.lineTo(mw * 1.10, -mh * 0.38);
        ctx.stroke();
      } else {
        ctx.strokeStyle = '#753234';
        ctx.lineWidth = 11.0;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(-h * 0.056, 0);
        ctx.quadraticCurveTo(0, h * 0.026, h * 0.056, 0);
        ctx.stroke();
      }

      ctx.restore();
    },
    { width: 2048, height: 2048, name: 'dragon_face_tex' }
  );
}

/**
 * 角テクスチャ（1024×1024）: ジオメトリの13段ステップ節 (sampleHornRidgeWave) と完全同期
 */
function createHornTexture(H) {
  return H.canvasTexture(
    (ctx, w, h) => {
      // CanvasTexture flipY=true 前提: y = h*(1-v)
      const grad = ctx.createLinearGradient(0, h, 0, 0);
      grad.addColorStop(0.0, '#d9c596');
      grad.addColorStop(0.28, '#c2ab78');
      grad.addColorStop(0.58, '#958052');
      grad.addColorStop(0.82, '#625236');
      grad.addColorStop(1.0, '#3a2e1d');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);

      // ジオメトリの節位置に1px単位で完全同期した暗い溝シャドウ & 明るい隆起ハイライト
      for (let py = 0; py < h; py++) {
        const v = 1 - py / h;
        const wv = sampleHornRidgeWave(v);
        if (Math.abs(wv) > 0.02) {
          if (wv < 0) {
            ctx.fillStyle = `rgba(34, 24, 12, ${Math.min(0.62, -wv * 0.68)})`;
          } else {
            ctx.fillStyle = `rgba(255, 244, 206, ${Math.min(0.42, wv * 0.44)})`;
          }
          ctx.fillRect(0, py, w, 1);
        }
      }

      // 繊細な縦方向の角質筋
      for (let x = 6; x < w; x += 18) {
        ctx.strokeStyle = x % 36 === 6 ? 'rgba(54, 40, 22, 0.16)' : 'rgba(248, 236, 198, 0.10)';
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.bezierCurveTo(x + Math.sin(x * 0.1) * 14, h * 0.35, x - Math.cos(x * 0.1) * 12, h * 0.70, x, h);
        ctx.stroke();
      }

      // 先端の艶やかなダークグラデーション引き締め
      const tipG = ctx.createLinearGradient(0, h * 0.25, 0, 0);
      tipG.addColorStop(0.0, 'rgba(42, 32, 18, 0.0)');
      tipG.addColorStop(1.0, 'rgba(32, 24, 14, 0.42)');
      ctx.fillStyle = tipG;
      ctx.fillRect(0, 0, w, h * 0.25);
    },
    { width: 1024, height: 1024, name: 'dragon_horn_tex', wrapS: THREE.RepeatWrapping }
  );
}

// =====================================================================
// 頭部・髪型・角・エルフ耳 メインビルダー
// =====================================================================

export function buildHeadAndHair(params, H) {
  const skinHex = new THREE.Color(params.skinColor || '#fde2d2').getHex();
  const hairHex = new THREE.Color(params.hairColor || '#f09986').getHex();

  const faceTex = createDragonFaceTexture(H, params);
  const hornTex = createHornTexture(H);
  const hairTex = createHairTexture(H, params);
  const earTex = createEarTexture(H, params);

  const headGroup = H.group('HeadGroup');

  // 1. 彫刻アニメ頭部（28×48 パラメトリックメッシュ・receiveShadow: false）
  const head = buildAnimeHeadMesh({
    map: faceTex,
    position: [0, 1.248, 0.002],
  });
  headGroup.add(head);

  // 2. 彫刻エルフ耳（eye level へ下げ、角の根元とクリアに分離して side.jpg の位置・角度に完全一致）
  const earL = buildElfEarMesh({
    name: 'ElfEar_L',
    map: earTex,
    position: [0.099, 1.334, -0.012],
    rotation: [0.04, 0.50, 0.04],
  });
  headGroup.add(earL, H.mirrorX(earL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 3. ドラゴン角（7制御点立体S字×72×22分割＋13段非対称3Dステップ節＋同期テクスチャ）
  const hornL = buildDragonHornMesh({
    name: 'DragonHorn_L',
    map: hornTex,
  });
  headGroup.add(hornL, H.mirrorX(hornL, { replaceFrom: '_L', replaceTo: '_R' }));

  // --- 髪型ベースドーム（隙間ゼロの頭頂〜側頭〜後頭部カバー・セルルック落ち影無効） ---
  const hairMeta = { style: 'anime_toon', category: 'organic', material: 'hair', subdiv: 1, outlineWidth: 0.0014 };
  headGroup.add(buildHairBaseDome({ map: hairTex }));

  // ===================================================================
  // 前髪: 頭皮法線追従リボン 3レイヤー・計12本（幅広で柔らかく瞳を邪魔しない設計）
  // ===================================================================
  const addHeadStrand = (name, opts) => {
    const s = buildHeadHairStrand({
      name,
      map: hairTex,
      roughness: 0.56,
      receiveShadow: false,
      blender: hairMeta,
      ...opts,
    });
    headGroup.add(s);
    if (opts.mirror) {
      headGroup.add(H.mirrorX(s, { replaceFrom: '_L', replaceTo: '_R' }));
    }
  };

  // --- Layer 1: ベース前髪 7本（中央へ柔らかく流れるフェザー束・眉と瞳を可愛く演出） ---
  // 中央主束（鼻筋寄りへ優しくカーブ）
  addHeadStrand('BangBase_Center', {
    points: [
      [-0.006, 1.500, 0.020],
      [-0.002, 1.474, 0.075],
      [0.004, 1.428, 0.102],
      [0.006, 1.384, 0.101],
      [0.000, 1.354, 0.095],
    ],
    widths: [0.048, 0.044, 0.032, 0.016, 0.002],
    thicknesses: [0.018, 0.016, 0.012, 0.007, 0.002],
    segments: 20,
    arch: 0.28,
    ridge: 0.28,
  });

  // 中央左寄り（毛先を少し中央へ寄せて柔らかなV字バランス）
  addHeadStrand('BangBase_InnerL', {
    points: [
      [0.022, 1.498, 0.018],
      [0.030, 1.470, 0.073],
      [0.032, 1.428, 0.099],
      [0.022, 1.390, 0.098],
      [0.012, 1.368, 0.093],
    ],
    widths: [0.048, 0.044, 0.032, 0.015, 0.002],
    thicknesses: [0.018, 0.016, 0.012, 0.007, 0.002],
    segments: 18,
    arch: 0.26,
    ridge: 0.26,
  });

  // 中央右寄り（左右非対称で中央へ柔らかく寄る）
  addHeadStrand('BangBase_InnerR', {
    points: [
      [-0.022, 1.498, 0.018],
      [-0.032, 1.470, 0.073],
      [-0.034, 1.426, 0.099],
      [-0.026, 1.384, 0.098],
      [-0.015, 1.358, 0.093],
    ],
    widths: [0.050, 0.046, 0.034, 0.015, 0.002],
    thicknesses: [0.018, 0.016, 0.012, 0.007, 0.002],
    segments: 18,
    arch: 0.26,
    ridge: 0.26,
  });

  // 目外上〜眉尻（瞳の上をすっきり残してアーチ状に流す）
  addHeadStrand('BangBase_OuterL', {
    points: [
      [0.048, 1.490, 0.010],
      [0.068, 1.454, 0.062],
      [0.080, 1.404, 0.084],
      [0.078, 1.356, 0.086],
      [0.072, 1.330, 0.080],
    ],
    widths: [0.052, 0.048, 0.036, 0.018, 0.002],
    thicknesses: [0.019, 0.017, 0.013, 0.008, 0.002],
    segments: 20,
    arch: 0.30,
    ridge: 0.28,
  });

  addHeadStrand('BangBase_OuterR', {
    points: [
      [-0.048, 1.490, 0.010],
      [-0.070, 1.454, 0.060],
      [-0.082, 1.402, 0.083],
      [-0.082, 1.352, 0.085],
      [-0.074, 1.324, 0.079],
    ],
    widths: [0.052, 0.048, 0.036, 0.018, 0.002],
    thicknesses: [0.019, 0.017, 0.013, 0.008, 0.002],
    segments: 20,
    arch: 0.30,
    ridge: 0.28,
  });

  // こめかみ〜頬を包む長めサイドバング（L/R ミラー）
  addHeadStrand('BangSideFrame_L', {
    points: [
      [0.072, 1.476, 0.008],
      [0.098, 1.430, 0.048],
      [0.106, 1.366, 0.066],
      [0.096, 1.304, 0.060],
      [0.084, 1.268, 0.052],
    ],
    widths: [0.046, 0.042, 0.032, 0.018, 0.002],
    thicknesses: [0.018, 0.016, 0.013, 0.008, 0.002],
    segments: 22,
    arch: 0.26,
    ridge: 0.28,
    mirror: true,
  });

  // --- Layer 2: 瞳の上を柔らかくかすめる繊細ウィスプ 3本（本数を絞り線混雑を防止） ---
  addHeadStrand('BangWisp_CenterLeft', {
    points: [
      [0.008, 1.500, 0.024],
      [0.016, 1.470, 0.082],
      [0.012, 1.424, 0.108],
      [0.002, 1.384, 0.106],
    ],
    widths: [0.022, 0.020, 0.013, 0.0018],
    thicknesses: [0.011, 0.010, 0.006, 0.0014],
    segments: 18,
    ridge: 0.36,
    arch: 0.22,
  });

  addHeadStrand('BangWisp_MidLeft', {
    points: [
      [0.036, 1.494, 0.018],
      [0.050, 1.462, 0.072],
      [0.062, 1.422, 0.096],
      [0.064, 1.386, 0.094],
    ],
    widths: [0.026, 0.024, 0.016, 0.0018],
    thicknesses: [0.012, 0.010, 0.007, 0.0014],
    segments: 18,
    ridge: 0.34,
  });

  addHeadStrand('BangWisp_MidRight', {
    points: [
      [-0.036, 1.494, 0.018],
      [-0.050, 1.462, 0.072],
      [-0.060, 1.420, 0.096],
      [-0.054, 1.382, 0.096],
    ],
    widths: [0.026, 0.024, 0.016, 0.0018],
    thicknesses: [0.012, 0.010, 0.007, 0.0014],
    segments: 18,
    ridge: 0.34,
  });

  // 頭頂のふんわり生え際カバー（おでこ最上部を丸く整え、アホ毛で可愛さを添える）
  addHeadStrand('HairTopTuft_A', {
    points: [
      [0.002, 1.496, -0.004],
      [0.010, 1.522, 0.008],
      [0.024, 1.530, 0.018],
      [0.034, 1.520, 0.024],
    ],
    widths: [0.014, 0.012, 0.007, 0.0014],
    thicknesses: [0.008, 0.007, 0.004, 0.0014],
    segments: 12,
    outBias: new THREE.Vector3(0, 0.5, 0.5),
  });

  // 角の根元を自然に包む髪分けタフト（左右各2本）
  addHeadStrand('HornRootTuftFront_L', {
    points: [
      [0.048, 1.474, 0.022],
      [0.072, 1.466, 0.030],
      [0.096, 1.448, 0.022],
    ],
    widths: [0.030, 0.026, 0.004],
    thicknesses: [0.015, 0.012, 0.003],
    segments: 10,
    mirror: true,
  });
  addHeadStrand('HornRootTuftBack_L', {
    points: [
      [0.056, 1.474, -0.040],
      [0.088, 1.462, -0.056],
      [0.114, 1.440, -0.064],
    ],
    widths: [0.030, 0.026, 0.004],
    thicknesses: [0.015, 0.012, 0.003],
    segments: 10,
    mirror: true,
  });

  // ===================================================================
  // サイド髪（耳を挟まないクリアなポケットを確保し、側面でも耳を美しく露出）
  // ===================================================================
  // 耳上の元気な外ハネ束（耳より高い位置で外後ろへ流れる）
  addHeadStrand('SideEarTopFlick_L', {
    points: [
      [0.086, 1.454, -0.006],
      [0.124, 1.426, -0.010],
      [0.154, 1.414, -0.022],
      [0.168, 1.408, -0.030],
    ],
    widths: [0.044, 0.038, 0.024, 0.002],
    thicknesses: [0.019, 0.016, 0.010, 0.002],
    segments: 16,
    arch: 0.22,
    mirror: true,
  });
  addHeadStrand('SideEarTopSub_L', {
    points: [
      [0.090, 1.442, -0.032],
      [0.128, 1.418, -0.044],
      [0.152, 1.404, -0.058],
    ],
    widths: [0.036, 0.028, 0.002],
    thicknesses: [0.016, 0.012, 0.002],
    segments: 14,
    arch: 0.20,
    mirror: true,
  });

  // 頬沿いの柔らかな内巻き束（耳の前 +Z を通って顎先横をフレーム）
  addHeadStrand('SideCheekFront_L', {
    points: [
      [0.086, 1.444, 0.030],
      [0.108, 1.388, 0.048],
      [0.104, 1.320, 0.050],
      [0.086, 1.268, 0.038],
    ],
    widths: [0.040, 0.038, 0.028, 0.002],
    thicknesses: [0.017, 0.016, 0.012, 0.002],
    segments: 18,
    arch: 0.26,
    mirror: true,
  });
  addHeadStrand('SideCheekBack_L', {
    points: [
      [0.094, 1.428, 0.020],
      [0.114, 1.370, 0.032],
      [0.112, 1.308, 0.028],
      [0.098, 1.264, 0.020],
    ],
    widths: [0.034, 0.030, 0.022, 0.002],
    thicknesses: [0.015, 0.013, 0.010, 0.002],
    segments: 16,
    arch: 0.24,
    mirror: true,
  });

  // 耳下のふんわり外ハネボブ層（耳の後ろ -Z・下 -Y に配置して耳と完全分離）
  addHeadStrand('SideBobUpper_L', {
    points: [
      [0.090, 1.380, -0.042],
      [0.126, 1.328, -0.038],
      [0.148, 1.286, -0.032],
      [0.166, 1.270, -0.024],
    ],
    widths: [0.048, 0.046, 0.032, 0.002],
    thicknesses: [0.022, 0.019, 0.013, 0.002],
    segments: 18,
    arch: 0.24,
    mirror: true,
  });
  addHeadStrand('SideBobMid_L', {
    points: [
      [0.088, 1.368, -0.056],
      [0.122, 1.312, -0.052],
      [0.136, 1.264, -0.042],
      [0.152, 1.242, -0.032],
    ],
    widths: [0.050, 0.046, 0.032, 0.002],
    thicknesses: [0.022, 0.019, 0.013, 0.002],
    segments: 18,
    arch: 0.24,
    mirror: true,
  });
  addHeadStrand('SideBobWisp_L', {
    points: [
      [0.098, 1.328, -0.018],
      [0.132, 1.292, -0.010],
      [0.152, 1.268, 0.000],
    ],
    widths: [0.028, 0.022, 0.002],
    thicknesses: [0.012, 0.009, 0.002],
    segments: 14,
    ridge: 0.38,
    mirror: true,
  });

  // ===================================================================
  // 後ろ髪（back.jpg 準拠: 頭頂 y=1.496 から隙間なく流れる多層ボブ）
  // ===================================================================
  addHeadStrand('BackInner_Center', {
    points: [
      [0.0, 1.496, -0.028],
      [0.0, 1.454, -0.104],
      [0.0, 1.384, -0.128],
      [0.0, 1.302, -0.122],
      [0.0, 1.244, -0.136],
    ],
    widths: [0.078, 0.088, 0.084, 0.068, 0.006],
    thicknesses: [0.030, 0.034, 0.034, 0.026, 0.003],
    segments: 22,
    arch: 0.16,
    ridge: 0.22,
  });

  addHeadStrand('BackInner_1_L', {
    points: [
      [0.036, 1.492, -0.026],
      [0.052, 1.448, -0.098],
      [0.060, 1.380, -0.120],
      [0.058, 1.300, -0.114],
      [0.070, 1.240, -0.126],
    ],
    widths: [0.072, 0.080, 0.076, 0.062, 0.005],
    thicknesses: [0.028, 0.032, 0.032, 0.024, 0.003],
    segments: 22,
    arch: 0.18,
    ridge: 0.22,
    mirror: true,
  });

  addHeadStrand('BackInner_2_L', {
    points: [
      [0.064, 1.478, -0.024],
      [0.092, 1.430, -0.082],
      [0.102, 1.368, -0.098],
      [0.104, 1.298, -0.092],
      [0.124, 1.242, -0.100],
    ],
    widths: [0.066, 0.074, 0.070, 0.056, 0.005],
    thicknesses: [0.026, 0.030, 0.028, 0.022, 0.003],
    segments: 22,
    arch: 0.20,
    ridge: 0.22,
    mirror: true,
  });

  addHeadStrand('BackInner_3_L', {
    points: [
      [0.084, 1.454, -0.024],
      [0.114, 1.394, -0.066],
      [0.122, 1.318, -0.068],
      [0.138, 1.252, -0.064],
    ],
    widths: [0.058, 0.064, 0.052, 0.005],
    thicknesses: [0.024, 0.026, 0.018, 0.003],
    segments: 18,
    arch: 0.22,
    ridge: 0.24,
    mirror: true,
  });

  // --- アウター彫刻層（頭頂から丸く流れ襟足で軽やかに外ハネ） ---
  addHeadStrand('BackOuter_Center', {
    points: [
      [0.002, 1.498, -0.016],
      [0.004, 1.456, -0.108],
      [-0.002, 1.384, -0.136],
      [0.002, 1.310, -0.132],
      [0.008, 1.250, -0.148],
    ],
    widths: [0.048, 0.054, 0.050, 0.034, 0.002],
    thicknesses: [0.020, 0.024, 0.022, 0.014, 0.002],
    segments: 22,
    ridge: 0.34,
  });

  addHeadStrand('BackOuter_1_L', {
    points: [
      [0.028, 1.494, -0.016],
      [0.042, 1.450, -0.104],
      [0.048, 1.376, -0.130],
      [0.058, 1.300, -0.126],
      [0.076, 1.242, -0.142],
    ],
    widths: [0.046, 0.052, 0.046, 0.028, 0.002],
    thicknesses: [0.020, 0.022, 0.021, 0.013, 0.002],
    segments: 22,
    ridge: 0.34,
    mirror: true,
  });

  addHeadStrand('BackOuter_2_L', {
    points: [
      [0.054, 1.482, -0.018],
      [0.082, 1.434, -0.094],
      [0.096, 1.366, -0.114],
      [0.112, 1.298, -0.108],
      [0.138, 1.250, -0.118],
    ],
    widths: [0.044, 0.048, 0.044, 0.026, 0.002],
    thicknesses: [0.018, 0.020, 0.019, 0.012, 0.002],
    segments: 22,
    ridge: 0.34,
    mirror: true,
  });

  addHeadStrand('BackOuter_MidShort_L', {
    points: [
      [0.018, 1.486, -0.036],
      [0.030, 1.434, -0.122],
      [0.032, 1.362, -0.142],
      [0.038, 1.314, -0.146],
    ],
    widths: [0.038, 0.042, 0.032, 0.002],
    thicknesses: [0.016, 0.018, 0.013, 0.002],
    segments: 18,
    ridge: 0.36,
    mirror: true,
  });

  addHeadStrand('BackOuter_3_L', {
    points: [
      [0.078, 1.460, -0.020],
      [0.118, 1.394, -0.084],
      [0.134, 1.320, -0.078],
      [0.158, 1.280, -0.078],
    ],
    widths: [0.040, 0.044, 0.030, 0.002],
    thicknesses: [0.018, 0.018, 0.013, 0.002],
    segments: 18,
    ridge: 0.34,
    mirror: true,
  });

  // ===================================================================
  // 低いツインお下げ（首元〜鎖骨前・黄色ダブルリングヘアゴム＋5束ボリューム）
  // 衣装チューブトップ上端ファー (Y=1.116) に絶対めり込まないよう下端 Y>=1.142 に収める
  // ===================================================================
  const tiePos = [0.078, 1.224, 0.034];
  const tieGroupL = H.group('HairTieGroup_L', {
    position: tiePos,
    rotation: [0.18, 0.14, -0.22],
  });
  const tieMatOpts = {
    color: 0xf2cb30,
    roughness: 0.42,
    metalness: 0.05,
    blender: { style: 'anime_toon', category: 'raw', material: 'plastic', outlineWidth: 0.0014 },
  };
  const tieGeoA = new THREE.TorusGeometry(0.0185, 0.0068, 12, 24);
  tieGeoA.rotateX(Math.PI / 2);
  const tieRingA = new THREE.Mesh(tieGeoA, new THREE.MeshStandardMaterial({ color: tieMatOpts.color, roughness: tieMatOpts.roughness, metalness: tieMatOpts.metalness }));
  tieRingA.position.y = 0.0055;
  applyMeshProps(tieRingA, { name: 'HairTieRingA_L', blender: tieMatOpts.blender });

  const tieGeoB = new THREE.TorusGeometry(0.0175, 0.0064, 12, 24);
  tieGeoB.rotateX(Math.PI / 2);
  const tieRingB = new THREE.Mesh(tieGeoB, new THREE.MeshStandardMaterial({ color: 0xe6b822, roughness: 0.44, metalness: 0.05 }));
  tieRingB.position.y = -0.0050;
  applyMeshProps(tieRingB, { name: 'HairTieRingB_L', blender: tieMatOpts.blender });

  tieGroupL.add(tieRingA, tieRingB);
  headGroup.add(tieGroupL, H.mirrorX(tieGroupL, { replaceFrom: '_L', replaceTo: '_R' }));

  const pigtailCenter = new THREE.Vector3(0.078, 1.205, 0.034);

  // 結び目へ集束する上側の束（2本）
  addHeadStrand('TwinGatherFront_L', {
    points: [
      [0.088, 1.296, 0.014],
      [0.082, 1.260, 0.026],
      [0.078, 1.226, 0.034],
    ],
    widths: [0.038, 0.030, 0.022],
    thicknesses: [0.020, 0.018, 0.016],
    segments: 12,
    tipSharp: false,
    refCenter: pigtailCenter,
    outBias: new THREE.Vector3(0.3, 0, 1.0),
    mirror: true,
  });
  addHeadStrand('TwinGatherBack_L', {
    points: [
      [0.074, 1.294, -0.010],
      [0.078, 1.258, 0.012],
      [0.078, 1.226, 0.032],
    ],
    widths: [0.038, 0.030, 0.022],
    thicknesses: [0.020, 0.018, 0.016],
    segments: 12,
    tipSharp: false,
    refCenter: pigtailCenter,
    outBias: new THREE.Vector3(0.5, 0, 0.8),
    mirror: true,
  });

  // 結び目下のボリュームある5束ツインお下げ（Y>=1.142 で鎖骨上を可愛く飾る）
  addHeadStrand('TwinDropMain_L', {
    points: [
      [0.078, 1.224, 0.034],
      [0.086, 1.196, 0.052],
      [0.078, 1.164, 0.058],
      [0.068, 1.142, 0.054],
    ],
    widths: [0.026, 0.044, 0.034, 0.002],
    thicknesses: [0.020, 0.030, 0.020, 0.002],
    segments: 16,
    arch: 0.16,
    ridge: 0.36,
    refCenter: new THREE.Vector3(0.060, 1.190, 0.000),
    mirror: true,
  });
  addHeadStrand('TwinDropOuter_L', {
    points: [
      [0.082, 1.222, 0.032],
      [0.104, 1.196, 0.044],
      [0.114, 1.168, 0.042],
      [0.122, 1.150, 0.034],
    ],
    widths: [0.022, 0.034, 0.024, 0.002],
    thicknesses: [0.016, 0.024, 0.016, 0.002],
    segments: 16,
    arch: 0.18,
    ridge: 0.38,
    refCenter: new THREE.Vector3(0.060, 1.190, 0.000),
    mirror: true,
  });
  addHeadStrand('TwinDropInner_L', {
    points: [
      [0.074, 1.222, 0.036],
      [0.064, 1.196, 0.052],
      [0.054, 1.170, 0.056],
      [0.050, 1.148, 0.050],
    ],
    widths: [0.020, 0.030, 0.020, 0.002],
    thicknesses: [0.016, 0.022, 0.014, 0.002],
    segments: 14,
    arch: 0.16,
    ridge: 0.36,
    refCenter: new THREE.Vector3(0.060, 1.190, 0.000),
    mirror: true,
  });
  addHeadStrand('TwinDropBack_L', {
    points: [
      [0.078, 1.222, 0.028],
      [0.092, 1.192, 0.028],
      [0.098, 1.162, 0.022],
      [0.106, 1.146, 0.014],
    ],
    widths: [0.022, 0.034, 0.024, 0.002],
    thicknesses: [0.016, 0.022, 0.014, 0.002],
    segments: 14,
    arch: 0.16,
    refCenter: new THREE.Vector3(0.060, 1.190, 0.000),
    mirror: true,
  });
  addHeadStrand('TwinDropWisp_L', {
    points: [
      [0.080, 1.222, 0.042],
      [0.096, 1.198, 0.064],
      [0.092, 1.170, 0.070],
      [0.084, 1.152, 0.064],
    ],
    widths: [0.014, 0.018, 0.012, 0.0014],
    thicknesses: [0.010, 0.012, 0.008, 0.0014],
    segments: 14,
    ridge: 0.45,
    refCenter: new THREE.Vector3(0.060, 1.190, 0.000),
    mirror: true,
  });

  return headGroup;
}
