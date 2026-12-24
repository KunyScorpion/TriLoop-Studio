import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * 再利用プリセット: ボタニカル＆クリスタル装飾ジオメトリ群
 * 球体の寄せ集めに頼らず、3D 閉曲面リーフ・丸弁4層ガーデンローズ・5弁小花・多面体クリスタルドロップを提供する。
 * すべての返却 BufferGeometry は position / normal / uv 属性のみを持つ非インデックス形式のため、
 * H.mergeGeometries へそのまま渡して安全にマテリアル単位結合できる。
 */

function mergeNormalizedGeometries(geometries) {
  const valid = [];
  for (const raw of geometries) {
    if (!raw || !raw.attributes?.position || raw.attributes.position.count === 0) continue;
    const g = raw.index ? raw.toNonIndexed() : raw.clone();
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) {
      const count = g.attributes.position.count;
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        g.deleteAttribute(key);
      }
    }
    valid.push(g);
  }
  if (valid.length === 0) return null;
  if (valid.length === 1) {
    valid[0].computeBoundingBox();
    valid[0].computeBoundingSphere();
    return valid[0];
  }
  const merged = mergeGeometries(valid, false);
  for (const g of valid) g.dispose();
  if (!merged) {
    throw new Error('botanical_parts: ジオメトリ結合に失敗しました。');
  }
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  return merged;
}

/**
 * 先端が尖り中央葉脈に厚み・反り・カップ窪みを持つ 3D 閉曲面リーフブレードを生成する
 * 基部 (0, 0, 0) から +Z 方向へ伸び、+Y が上面（負スケール・裏返りなし）
 * @param {object} [opts] - length, width, thickness, arch, droop, cup, widthPower, tipSharp, segL, segW
 * @returns {THREE.BufferGeometry}
 */
export function createCurvedLeafGeometry({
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
    const v = i / segL;
    const zBase = v * length;
    const env =
      Math.pow(Math.sin(Math.pow(v, widthPower) * Math.PI), tipSharp) *
      (1 - 0.08 * v);
    const halfW = Math.max(0.0005, width * 0.5 * env);
    const yArch = Math.sin(v * Math.PI) * arch - v * v * droop;

    for (let j = 0; j <= segW; j++) {
      const u = j / segW;
      const s = (u - 0.5) * 2;
      const x = s * halfW;
      const yCup = Math.abs(s) * cup * env;
      const halfT = thickness * 0.5 * (1 - Math.abs(s) * 0.72) * Math.max(0.18, env);

      const topIdx = i * cols + j;
      positions[topIdx * 3] = x;
      positions[topIdx * 3 + 1] = yArch + yCup + halfT;
      positions[topIdx * 3 + 2] = zBase;
      uvs[topIdx * 2] = u;
      uvs[topIdx * 2 + 1] = v;

      const botIdx = vertPerSide + topIdx;
      positions[botIdx * 3] = x;
      positions[botIdx * 3 + 1] = yArch + yCup - halfT;
      positions[botIdx * 3 + 2] = zBase;
      uvs[botIdx * 2] = u;
      uvs[botIdx * 2 + 1] = v;
    }
  }

  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = i * cols + j;
      const b = (i + 1) * cols + j;
      const c = (i + 1) * cols + (j + 1);
      const d = i * cols + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  for (let i = 0; i < segL; i++) {
    for (let j = 0; j < segW; j++) {
      const a = vertPerSide + i * cols + j;
      const b = vertPerSide + (i + 1) * cols + j;
      const c = vertPerSide + (i + 1) * cols + (j + 1);
      const d = vertPerSide + i * cols + (j + 1);
      indices.push(a, d, b, b, d, c);
    }
  }

  for (let i = 0; i < segL; i++) {
    const lt0 = i * cols;
    const lt1 = (i + 1) * cols;
    const lb0 = vertPerSide + lt0;
    const lb1 = vertPerSide + lt1;
    indices.push(lt0, lb0, lt1, lb0, lb1, lt1);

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
 * 丸みのある扇型カップ花弁（1枚分・閉曲面）を生成する
 * 基部 (0, 0, 0) から +Y 方向へ立ち上がり、上端が +Z（外側）へ控えめに反る
 * @param {object} [opts] - width, height, cupDepth, curlOut, thickness, segU, segV
 * @returns {THREE.BufferGeometry}
 */
export function createRosePetalGeometry({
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
    const v = iv / segV;
    const wEnv = 0.28 + 0.72 * Math.sin(Math.pow(v, 0.55) * Math.PI * 0.86);
    const halfW = Math.max(0.002, width * 0.5 * wEnv);
    const y = v * height;
    const zCurve = Math.sin(v * Math.PI * 0.9) * -cupDepth + Math.pow(v, 2.5) * curlOut;

    for (let iu = 0; iu <= segU; iu++) {
      const u = iu / segU;
      const s = (u - 0.5) * 2;
      const x = s * halfW;
      const zCup = -(s * s) * cupDepth * 0.72 * (0.4 + 0.6 * v);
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
 * 球体不使用の多層カップ状ガーデンローズ花冠ジオメトリを生成する
 * 内芯 (4枚) + 内層 (5枚) + 中層 (6枚) + 外層 (7枚) の計22枚を非インデックス結合済みで返す
 * @param {object} [opts] - radius, height
 * @returns {THREE.BufferGeometry}
 */
export function createLayeredRoseGeometry({ radius = 0.055, height = 0.044 } = {}) {
  const parts = [];
  const layers = [
    { count: 4, w: 0.74, h: 0.78, cup: 0.26, curl: 0.06, tilt: 0.18, rOff: 0.12, yOff: 0.08, phase: 0.1 },
    { count: 5, w: 0.96, h: 0.9, cup: 0.3, curl: 0.11, tilt: 0.38, rOff: 0.24, yOff: 0.05, phase: 0.45 },
    { count: 6, w: 1.18, h: 0.98, cup: 0.32, curl: 0.14, tilt: 0.62, rOff: 0.38, yOff: 0.02, phase: 0.22 },
    { count: 7, w: 1.32, h: 1.04, cup: 0.3, curl: 0.16, tilt: 0.84, rOff: 0.5, yOff: 0.0, phase: 0.72 },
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

  return mergeNormalizedGeometries(parts);
}

/**
 * 5弁カップ状の小花ジオメトリ（白花鉢・かすみ草風アクセント用）を生成する
 * @param {object} [opts] - radius
 * @returns {THREE.BufferGeometry}
 */
export function createSmallBlossomGeometry({ radius = 0.022 } = {}) {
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
  return mergeNormalizedGeometries(parts);
}

/**
 * 涙型（ティアドロップ）多面体クリスタルドロップジオメトリを生成する
 * シャンデリア・壁掛け燭台等のガラス装飾に再利用できる
 * @param {object} [opts] - radius, height, segments
 * @returns {THREE.BufferGeometry}
 */
export function createCrystalDropGeometry({ radius = 0.016, height = 0.056, segments = 8 } = {}) {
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
