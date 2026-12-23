import * as THREE from 'three';

/**
 * 再利用プリセット: 彫刻アニメ調頭部・隙間ゼロ髪ベースドーム・内耳凹み付きエルフ耳
 * 座標規約: Y-up, 正面 +Z (UV u = 0.5), v = 0..1 下→上
 * 注意: userData には JSON シリアライズ可能なプリミティブ値のみ格納する
 */

function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

function gaussian(x, center, width) {
  const d = (x - center) / width;
  return Math.exp(-d * d);
}

function pushTriOriented(indices, positions, a, b, c, expectedNormal) {
  const ax = positions[a * 3], ay = positions[a * 3 + 1], az = positions[a * 3 + 2];
  const e1x = positions[b * 3] - ax, e1y = positions[b * 3 + 1] - ay, e1z = positions[b * 3 + 2] - az;
  const e2x = positions[c * 3] - ax, e2y = positions[c * 3 + 1] - ay, e2z = positions[c * 3 + 2] - az;
  const nx = e1y * e2z - e1z * e2y;
  const ny = e1z * e2x - e1x * e2z;
  const nz = e1x * e2y - e1y * e2x;
  if (nx * expectedNormal.x + ny * expectedNormal.y + nz * expectedNormal.z >= 0) {
    indices.push(a, b, c);
  } else {
    indices.push(a, c, b);
  }
}

function smoothSeamNormals(geometry, ringCount, radialSegments) {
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

function finalizePresetMesh(geometry, opts, defaults) {
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();

  const mat = new THREE.MeshStandardMaterial({
    color: opts.map ? 0xffffff : (opts.color ?? defaults.color ?? 0xffffff),
    map: opts.map || null,
    roughness: opts.roughness ?? defaults.roughness ?? 0.72,
    metalness: opts.metalness ?? 0.0,
  });

  const mesh = new THREE.Mesh(geometry, mat);
  mesh.name = opts.name || defaults.name;
  mesh.castShadow = opts.castShadow !== undefined ? opts.castShadow : true;
  mesh.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : false;

  if (Array.isArray(opts.position)) {
    mesh.position.set(opts.position[0], opts.position[1], opts.position[2]);
  }
  if (Array.isArray(opts.rotation)) {
    mesh.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  }
  mesh.userData.blender = JSON.parse(JSON.stringify({ ...defaults.blender, ...(opts.blender || {}) }));
  if (opts.spatial) {
    mesh.userData.spatial = JSON.parse(JSON.stringify(opts.spatial));
  }
  return mesh;
}

/**
 * 28×48 パラメトリック彫刻アニメ頭部メッシュを生成する
 * - 額 → 眉間 → 小さな上向き鼻 (+0.011m) → 人中 → 口元 → 柔らかな小顎U字＋ぷっくり頬
 * - 顔テクスチャ描画時は円周・高さの UV アスペクト比補正（目安 UX = headH / (2πr) ≈ 0.39）を併用すること
 */
export function createSculptedAnimeHead(H, opts = {}) {
  const vSeg = opts.verticalSegments ?? 28;
  const rSeg = opts.radialSegments ?? 48;
  const headH = opts.height ?? 0.242;
  const sx = opts.scaleX ?? 1.07;
  const sy = opts.scaleY ?? 1.0;
  const sz = opts.scaleZ ?? 1.04;
  const noseProtrusion = opts.noseProtrusion ?? 0.011;

  const rxCurve = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.025),
    new THREE.Vector2(0.06, 0.048),
    new THREE.Vector2(0.14, 0.072),
    new THREE.Vector2(0.26, 0.092),
    new THREE.Vector2(0.40, 0.100),
    new THREE.Vector2(0.56, 0.101),
    new THREE.Vector2(0.74, 0.096),
    new THREE.Vector2(0.90, 0.072),
    new THREE.Vector2(0.97, 0.038),
    new THREE.Vector2(1.00, 0.006),
  ]);

  const rzFrontCurve = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.026),
    new THREE.Vector2(0.06, 0.060),
    new THREE.Vector2(0.14, 0.074),
    new THREE.Vector2(0.25, 0.082),
    new THREE.Vector2(0.36, 0.086),
    new THREE.Vector2(0.48, 0.087),
    new THREE.Vector2(0.64, 0.090),
    new THREE.Vector2(0.80, 0.082),
    new THREE.Vector2(0.93, 0.056),
    new THREE.Vector2(1.00, 0.006),
  ]);

  const rzBackCurve = new THREE.SplineCurve([
    new THREE.Vector2(0.0, 0.028),
    new THREE.Vector2(0.10, 0.042),
    new THREE.Vector2(0.24, 0.068),
    new THREE.Vector2(0.42, 0.095),
    new THREE.Vector2(0.60, 0.102),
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
      const angle = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);
      const absA = Math.abs(angle);

      let x = sinA * rxBase;
      let y = baseY;
      let z = cosA >= 0 ? cosA * rzF : cosA * rzB;

      const chinRegion = smoothstep(0.26, 0.04, v);
      if (cosA > -0.15) {
        const frontW = Math.max(0, cosA);
        x *= 1.0 - 0.07 * chinRegion * smoothstep(0.15, 0.95, frontW);
        y -= 0.0025 * gaussian(absA, 0.0, 0.55) * gaussian(v, 0.08, 0.09);
        y += 0.011 * smoothstep(0.35, 1.50, absA) * gaussian(v, 0.14, 0.15);
        z -= smoothstep(0.16, 0.0, v) * smoothstep(0.55, 1.55, absA) * 0.005;
      } else {
        z += smoothstep(0.26, 0.02, v) * 0.004 * Math.abs(cosA);
      }

      const cheekBulge = gaussian(absA, 0.72, 0.44) * gaussian(v, 0.25, 0.13);
      x += Math.sign(sinA) * 0.009 * cheekBulge;
      z += Math.max(0, cosA) * 0.004 * cheekBulge;

      z -= gaussian(v, 0.36, 0.18) * Math.pow(Math.max(0, cosA), 2.0) * 0.0045;

      const profileCenter = gaussian(absA, 0.0, 0.20);
      const noseCenter = gaussian(absA, 0.0, 0.14);
      const noseTip = gaussian(v, 0.315, 0.034) * noseCenter;
      z += noseTip * noseProtrusion + gaussian(v, 0.370, 0.042) * noseCenter * 0.003;
      y += noseTip * 0.0015;

      z -= gaussian(v, 0.430, 0.048) * profileCenter * 0.0020;
      z -= gaussian(v, 0.265, 0.028) * profileCenter * 0.0028;
      z += gaussian(v, 0.215, 0.038) * profileCenter * 0.0032;
      z -= gaussian(v, 0.148, 0.028) * profileCenter * 0.0022;
      z += gaussian(v, 0.095, 0.042) * profileCenter * 0.0040;

      if (cosA < -0.2) {
        z -= gaussian(v, 0.56, 0.22) * Math.pow(-cosA, 1.4) * 0.005;
      }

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

  const botC = ringCenters[0];
  const botIdx = positions.length / 3;
  positions.push(botC.x, botC.y, botC.z);
  uvs.push(0.5, 0);
  const downN = new THREE.Vector3(0, -1, 0);
  for (let j = 0; j < rSeg; j++) pushTriOriented(indices, positions, botIdx, j + 1, j, downN);

  const topC = ringCenters[vSeg];
  const topIdx = positions.length / 3;
  const topBase = vSeg * ringStride;
  positions.push(topC.x, topC.y, topC.z);
  uvs.push(0.5, 1);
  const upN = new THREE.Vector3(0, 1, 0);
  for (let j = 0; j < rSeg; j++) pushTriOriented(indices, positions, topIdx, topBase + j, topBase + j + 1, upN);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothSeamNormals(geo, vSeg + 1, rSeg);

  return finalizePresetMesh(geo, opts, {
    name: 'SculptedAnimeHead',
    color: 0xfde2d2,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'custom', subdiv: 1, outlineWidth: 0.0021 },
  });
}

/**
 * 隙間ゼロの頭頂・側頭・後頭部ベースドームを生成する（正面顔面 +Z はアーチ状に開口）
 */
export function createHairBaseDome(H, opts = {}) {
  const vSeg = opts.verticalSegments ?? 20;
  const rSeg = opts.radialSegments ?? 40;
  const baseBottomY = opts.baseY ?? 1.272;
  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = rSeg + 1;
  const ringCenters = [];

  for (let i = 0; i <= vSeg; i++) {
    const v = i / vSeg;
    const thetaV = v * Math.PI * 0.88 + 0.12;
    const baseY = baseBottomY + (1 - Math.cos(thetaV)) * 0.118;
    const radScale = Math.sin(thetaV);
    const rx = (0.112 + 0.012 * gaussian(v, 0.45, 0.35)) * (0.28 + 0.78 * radScale);
    const rzBack = (0.114 + 0.016 * gaussian(v, 0.48, 0.34)) * (0.28 + 0.80 * radScale);
    const rzFront = (0.098 + 0.010 * gaussian(v, 0.65, 0.25)) * (0.28 + 0.76 * radScale);

    let sumX = 0, sumY = 0, sumZ = 0;
    for (let j = 0; j <= rSeg; j++) {
      const u = j / rSeg;
      const angle = (u - 0.5) * Math.PI * 2;
      const sinA = Math.sin(angle);
      const cosA = Math.cos(angle);

      let x = sinA * rx;
      let y = baseY;
      let z = cosA >= 0 ? cosA * rzFront : cosA * rzBack;

      if (cosA > -0.10) {
        const frontFactor = smoothstep(-0.10, 0.85, cosA);
        const lowFactor = smoothstep(0.66, 0.0, v);
        y += frontFactor * lowFactor * 0.128;
        z -= frontFactor * lowFactor * 0.036;
      }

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

  const botC = ringCenters[0];
  const botIdx = positions.length / 3;
  positions.push(botC.x, botC.y + 0.012, botC.z - 0.018);
  uvs.push(0.5, 0);
  const downN = new THREE.Vector3(0, -1, 0);
  for (let j = 0; j < rSeg; j++) pushTriOriented(indices, positions, botIdx, j + 1, j, downN);

  const topC = ringCenters[vSeg];
  const topIdx = positions.length / 3;
  const topBase = vSeg * ringStride;
  positions.push(topC.x, topC.y + 0.002, topC.z);
  uvs.push(0.5, 1);
  const upN = new THREE.Vector3(0, 1, 0);
  for (let j = 0; j < rSeg; j++) pushTriOriented(indices, positions, topIdx, topBase + j, topBase + j + 1, upN);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothSeamNormals(geo, vSeg + 1, rSeg);

  return finalizePresetMesh(geo, opts, {
    name: 'HairBaseDome',
    color: 0xf09986,
    roughness: 0.56,
    blender: { style: 'anime_toon', category: 'organic', material: 'hair', subdiv: 1, outlineWidth: 0.0018 },
  });
}

/**
 * エルフ耳専用テクスチャ（512×512）: 肌ベース＋前面コンカ（u=0/1側）に淡い桃色陰影
 */
export function createEarTexture(H, opts = {}) {
  const skinColor = opts.skinColor || '#fde2d2';
  return H.canvasTexture(
    (ctx, w, h) => {
      ctx.fillStyle = skinColor;
      ctx.fillRect(0, 0, w, h);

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

      const tipGrad = ctx.createLinearGradient(0, 0, 0, h * 0.36);
      tipGrad.addColorStop(0.0, 'rgba(226, 142, 132, 0.30)');
      tipGrad.addColorStop(1.0, 'rgba(226, 142, 132, 0.0)');
      ctx.fillStyle = tipGrad;
      ctx.fillRect(0, 0, w, h * 0.36);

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
    { width: 512, height: 512, name: opts.name || 'elf_ear_tex', wrapS: THREE.RepeatWrapping }
  );
}

/**
 * 22×20 内耳凹みコンカ＋耳輪リム付きエルフ耳メッシュ（+X 側用・H.mirrorX で左右対称化）
 * 注意: 右手系で後方 (-Z) へ振るため既定 rotation.y は正の値 (+0.50)
 */
export function createSculptedElfEar(H, opts = {}) {
  const seg = opts.segments ?? 22;
  const radial = opts.radialSegments ?? 20;
  const len = opts.length ?? 0.098;
  const map = opts.map !== undefined ? opts.map : createEarTexture(H, opts);

  const positions = [];
  const uvs = [];
  const indices = [];
  const ringStride = radial + 1;
  const ringCenters = [];

  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    const cx = t * len;
    const cy = Math.pow(t, 1.12) * 0.028 + Math.sin(t * Math.PI) * 0.005;
    const cz = -Math.pow(t, 1.15) * 0.026;

    const hProfile =
      t < 0.24
        ? THREE.MathUtils.lerp(0.024, 0.026, t / 0.24)
        : 0.026 * Math.pow(1 - (t - 0.24) / 0.76, 1.18);
    const halfH = Math.max(0.0014, hProfile);
    const baseThick = Math.max(0.0014, 0.0125 * Math.pow(1 - t * 0.86, 1.08));
    const yCenterShift = Math.sin(t * Math.PI * 0.9) * 0.003;
    ringCenters.push(new THREE.Vector3(cx, cy + yCenterShift, cz));

    for (let j = 0; j <= radial; j++) {
      const u = j / radial;
      const theta = u * Math.PI * 2;
      const sy = Math.sin(theta);
      const sz = Math.cos(theta);

      const yOff = sy * halfH * (sy > 0 ? 1.06 : 0.92);
      let zOff;
      if (sz >= 0) {
        const rim = smoothstep(0.55, 0.98, Math.abs(sy));
        const concMask = (1 - rim) * smoothstep(0.02, 0.22, t) * smoothstep(0.90, 0.35, t);
        const rimBump = rim * 0.42 * (1 - t * 0.65);
        zOff = (sz * (0.48 - 0.38 * concMask) + rimBump * sz) * baseThick;
      } else {
        zOff = sz * baseThick * 0.82;
      }

      const xOff = cx - (sz > 0 ? 0.002 * (1 - Math.abs(sy)) * smoothstep(0.15, 0.7, t) : 0);
      positions.push(xOff, cy + yCenterShift + yOff, cz + zOff);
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

  const sIdx = positions.length / 3;
  positions.push(ringCenters[0].x, ringCenters[0].y, ringCenters[0].z);
  uvs.push(0.5, 0);
  const startOut = new THREE.Vector3(-1, 0, 0);
  for (let j = 0; j < radial; j++) pushTriOriented(indices, positions, sIdx, j, j + 1, startOut);

  const eIdx = positions.length / 3;
  const eBase = seg * ringStride;
  positions.push(ringCenters[seg].x + 0.002, ringCenters[seg].y + 0.0008, ringCenters[seg].z - 0.0006);
  uvs.push(0.5, 1);
  const endOut = new THREE.Vector3(1, 0.25, -0.22).normalize();
  for (let j = 0; j < radial; j++) pushTriOriented(indices, positions, eIdx, eBase + j + 1, eBase + j, endOut);

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  smoothSeamNormals(geo, seg + 1, radial);

  return finalizePresetMesh(
    geo,
    {
      ...opts,
      map,
      position: opts.position || [0.099, 1.334, -0.012],
      rotation: opts.rotation || [0.04, 0.50, 0.04],
    },
    {
      name: 'ElfEar_L',
      color: 0xfde2d2,
      roughness: 0.72,
      blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0018 },
    }
  );
}
