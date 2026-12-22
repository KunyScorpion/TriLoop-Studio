import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

/**
 * Blender 連携メタデータの既定値
 * 注意: userData は GLTFExporter が JSON シリアライズするため、プリミティブ値のみ格納すること
 */
const DEFAULT_BLENDER_META = {
  style: 'pbr',
  category: 'hard_surface',
  material: 'plastic',
  bevelWidth: 0.004,
  subdiv: 1,
  outlineWidth: 0.003,
};

/**
 * JSON 安全なディープクローン
 */
function cloneJsonSafe(value) {
  if (value === undefined || value === null) return value;
  if (typeof value !== 'object') return value;
  try {
    return JSON.parse(JSON.stringify(value));
  } catch {
    return {};
  }
}

/**
 * 標準マテリアル生成
 */
function createMaterial(opts = {}) {
  if (opts.material instanceof THREE.Material) {
    return opts.material;
  }
  const hasMap = Boolean(opts.map);
  const mat = new THREE.MeshStandardMaterial({
    color: opts.color !== undefined ? opts.color : hasMap ? 0xffffff : 0xcbd5e1,
    roughness: opts.roughness !== undefined ? opts.roughness : 0.6,
    metalness: opts.metalness !== undefined ? opts.metalness : 0.05,
    map: opts.map || null,
    transparent: Boolean(opts.transparent || (opts.opacity !== undefined && opts.opacity < 1)),
    opacity: opts.opacity !== undefined ? opts.opacity : 1,
    side: opts.doubleSide ? THREE.DoubleSide : THREE.FrontSide,
  });
  if (opts.emissive !== undefined) {
    mat.emissive = new THREE.Color(opts.emissive);
    mat.emissiveIntensity = opts.emissiveIntensity !== undefined ? opts.emissiveIntensity : 0.35;
  }
  return mat;
}

/**
 * メッシュに共通オプション（アンカー・姿勢・影・メタデータ）を適用する
 */
function finalizeMesh(geometry, opts = {}, blenderDefaults = {}) {
  const anchor = opts.anchor || 'bottom';
  geometry.computeBoundingBox();

  if (anchor === 'bottom' && geometry.boundingBox) {
    const minY = geometry.boundingBox.min.y;
    if (Math.abs(minY) > 1e-7) {
      geometry.translate(0, -minY, 0);
      geometry.computeBoundingBox();
    }
  } else if (anchor === 'center' && geometry.boundingBox) {
    const center = new THREE.Vector3();
    geometry.boundingBox.getCenter(center);
    geometry.translate(-center.x, -center.y, -center.z);
    geometry.computeBoundingBox();
  }

  geometry.computeBoundingSphere();

  const material = createMaterial(opts);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = opts.name || 'part';
  mesh.castShadow = opts.castShadow !== undefined ? opts.castShadow : true;
  mesh.receiveShadow = opts.receiveShadow !== undefined ? opts.receiveShadow : true;

  if (Array.isArray(opts.position)) {
    mesh.position.set(opts.position[0], opts.position[1], opts.position[2]);
  } else if (opts.position instanceof THREE.Vector3) {
    mesh.position.copy(opts.position);
  }

  if (Array.isArray(opts.rotation)) {
    mesh.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
  } else if (opts.rotation instanceof THREE.Euler) {
    mesh.rotation.copy(opts.rotation);
  }

  if (typeof opts.scale === 'number') {
    mesh.scale.setScalar(opts.scale);
  } else if (Array.isArray(opts.scale)) {
    mesh.scale.set(opts.scale[0], opts.scale[1], opts.scale[2]);
  } else if (opts.scale instanceof THREE.Vector3) {
    mesh.scale.copy(opts.scale);
  }

  mesh.userData.blender = cloneJsonSafe({
    ...DEFAULT_BLENDER_META,
    ...blenderDefaults,
    ...(opts.blender || {}),
  });

  if (opts.spatial) {
    mesh.userData.spatial = cloneJsonSafe(opts.spatial);
  }

  return mesh;
}

/**
 * 数値配列を t ∈ [0, 1] で線形補間する
 */
function sampleArray(arr, t, fallback = 1) {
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

/**
 * Parallel Transport（平行移動）フレーム列を計算する
 * Frenet フレームと異なり、S字カーブの変曲点で180°フリップしない
 */
function computeParallelTransportFrames(curve, segments) {
  const tangents = [];
  const normals = [];
  const binormals = [];

  for (let i = 0; i <= segments; i++) {
    tangents.push(curve.getTangentAt(i / segments).normalize());
  }

  // 初期法線は接線とほぼ直交するベクトルから構築
  const t0 = tangents[0];
  const ref = Math.abs(t0.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
  const n0 = new THREE.Vector3().crossVectors(t0, ref).normalize();
  const b0 = new THREE.Vector3().crossVectors(t0, n0).normalize();
  normals.push(n0);
  binormals.push(b0);

  const axis = new THREE.Vector3();
  const q = new THREE.Quaternion();

  for (let i = 1; i <= segments; i++) {
    const prevT = tangents[i - 1];
    const currT = tangents[i];
    const n = normals[i - 1].clone();

    const dot = THREE.MathUtils.clamp(prevT.dot(currT), -1, 1);
    if (dot < 0.999999) {
      axis.crossVectors(prevT, currT);
      if (axis.lengthSq() > 1e-10) {
        axis.normalize();
        const angle = Math.acos(dot);
        q.setFromAxisAngle(axis, angle);
        n.applyQuaternion(q);
      }
    }
    // 接線直交化
    n.addScaledVector(currT, -n.dot(currT)).normalize();
    const b = new THREE.Vector3().crossVectors(currT, n).normalize();
    normals.push(n);
    binormals.push(b);
  }

  return { tangents, normals, binormals };
}

/**
 * 断面仕様を統一フォーマットへ正規化（H.loft 用）
 */
function sampleLoftSection(sec, radialSegments) {
  // 既に 3D 点列（[[x,y,z], ...] または Vector3[]）で渡された場合
  if (Array.isArray(sec)) {
    const pts = sec.map((p) =>
      p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])
    );
    const out = [];
    for (let j = 0; j <= radialSegments; j++) {
      const idx = j % pts.length;
      out.push(pts[idx].clone());
    }
    return out;
  }

  const y = sec.y ?? 0;
  const rx = sec.rx ?? sec.r ?? 0.1;
  const rz = sec.rz ?? sec.rx ?? sec.r ?? 0.1;
  const ox = sec.offsetX ?? 0;
  const oz = sec.offsetZ ?? 0;
  const flattenFront = sec.flattenFront ?? 0;
  const flattenBack = sec.flattenBack ?? 0;
  const pinchZ = sec.pinchZ ?? 0;

  const ring = [];
  for (let j = 0; j <= radialSegments; j++) {
    const u = j / radialSegments;
    // u = 0.5 が正面 (+Z) に来る角度規約（顔テクスチャの正面合わせ用）
    const angle = (u - 0.5) * Math.PI * 2;
    let x = Math.sin(angle) * rx;
    let z = Math.cos(angle) * rz;

    if (flattenFront > 0 && z > 0) {
      z *= 1 - flattenFront;
    }
    if (flattenBack > 0 && z < 0) {
      z *= 1 - flattenBack;
    }
    if (pinchZ !== 0) {
      const frontFactor = Math.max(0, Math.cos(angle));
      x *= 1 - pinchZ * frontFactor * 0.25;
    }

    ring.push(new THREE.Vector3(ox + x, y, oz + z));
  }
  return ring;
}

/**
 * 断面ループ配列を垂直方向に Catmull-Rom 補間して滑らかにする
 */
function subdivideLoftRings(rawRings, verticalSubdivs, smooth) {
  if (rawRings.length < 2 || !smooth || verticalSubdivs <= 1) {
    return rawRings;
  }
  const ringLen = rawRings[0].length;
  const outCount = (rawRings.length - 1) * verticalSubdivs + 1;
  const result = Array.from({ length: outCount }, () => new Array(ringLen));

  for (let j = 0; j < ringLen; j++) {
    const colPts = rawRings.map((r) => r[j]);
    const curve = new THREE.CatmullRomCurve3(colPts, false, 'catmullrom', 0.35);
    for (let i = 0; i < outCount; i++) {
      const t = i / (outCount - 1);
      result[i][j] = curve.getPoint(t);
    }
  }
  return result;
}

/**
 * 円周シーム（j = 0 と j = radialSegments）の法線を平均化して縦の継ぎ目を平滑化する
 */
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

/**
 * ジオメトリの左右反転複製（負スケール回避・法線＆巻き順を正しく反転）
 */
function mirrorGeometryX(srcGeometry) {
  const geo = srcGeometry.clone();
  const hasNormals = Boolean(geo.attributes.normal);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    pos.setX(i, -pos.getX(i));
  }
  pos.needsUpdate = true;

  if (hasNormals) {
    const nrm = geo.attributes.normal;
    for (let i = 0; i < nrm.count; i++) {
      nrm.setX(i, -nrm.getX(i));
    }
    nrm.needsUpdate = true;
  }

  // 三角形巻き順を反転（[a, b, c] → [a, c, b]）
  if (geo.index) {
    const idx = geo.index.array;
    for (let i = 0; i < idx.length; i += 3) {
      const tmp = idx[i + 1];
      idx[i + 1] = idx[i + 2];
      idx[i + 2] = tmp;
    }
    geo.index.needsUpdate = true;
  } else {
    // 非インデックスジオメトリの頂点スワップ
    const attrNames = Object.keys(geo.attributes);
    for (let i = 0; i < pos.count; i += 3) {
      for (const name of attrNames) {
        const attr = geo.attributes[name];
        const size = attr.itemSize;
        for (let k = 0; k < size; k++) {
          const v1 = attr.array[(i + 1) * size + k];
          const v2 = attr.array[(i + 2) * size + k];
          attr.array[(i + 1) * size + k] = v2;
          attr.array[(i + 2) * size + k] = v1;
        }
        attr.needsUpdate = true;
      }
    }
  }

  // 元ジオメトリに平滑化済み法線があれば X 反転結果をそのまま維持する
  if (!hasNormals) {
    geo.computeVertexNormals();
  }
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * 文字列名を反転側用にリネームする
 */
function renameMirrored(name, { namePrefix = 'mirrored_', replaceFrom = '_L', replaceTo = '_R' } = {}) {
  if (!name) return `${namePrefix}part`;
  if (replaceFrom && name.includes(replaceFrom)) {
    return name.replace(replaceFrom, replaceTo);
  }
  return `${namePrefix}${name}`;
}

/**
 * Object3D 配下の Geometry / Material / Texture を安全に破棄する
 */
export function disposeObject3D(root) {
  if (!root) return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();

  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry);
    if (obj.material) {
      const list = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of list) {
        materials.add(mat);
        for (const key of Object.keys(mat)) {
          const val = mat[key];
          if (val && val.isTexture) {
            textures.add(val);
          }
        }
      }
    }
  });

  for (const t of textures) t.dispose();
  for (const m of materials) m.dispose();
  for (const g of geometries) g.dispose();
}

/**
 * モデリング支援ヘルパー群（モデル定義へ H として渡される）
 */
export const H = {
  /**
   * 名前付きグループを作成する
   */
  group(name = 'group', opts = {}) {
    const g = new THREE.Group();
    g.name = name;
    if (Array.isArray(opts.position)) {
      g.position.set(opts.position[0], opts.position[1], opts.position[2]);
    }
    if (Array.isArray(opts.rotation)) {
      g.rotation.set(opts.rotation[0], opts.rotation[1], opts.rotation[2]);
    }
    if (opts.blender) {
      g.userData.blender = cloneJsonSafe(opts.blender);
    }
    if (opts.spatial) {
      g.userData.spatial = cloneJsonSafe(opts.spatial);
    }
    return g;
  },

  /**
   * 直方体
   */
  box(opts = {}) {
    const w = opts.width ?? opts.w ?? 0.2;
    const h = opts.height ?? opts.h ?? 0.2;
    const d = opts.depth ?? opts.d ?? 0.2;
    const geo = new THREE.BoxGeometry(w, h, d, opts.ws || 1, opts.hs || 1, opts.ds || 1);
    return finalizeMesh(geo, opts, {
      style: 'pbr',
      category: 'hard_surface',
      material: 'plastic',
      bevelWidth: 0.003,
    });
  },

  /**
   * 角丸ボックス（ハードサーフェスの基本パーツ）
   */
  roundedBox(opts = {}) {
    const w = opts.width ?? opts.w ?? 0.2;
    const h = opts.height ?? opts.h ?? 0.2;
    const d = opts.depth ?? opts.d ?? 0.2;
    const segments = opts.segments ?? 3;
    const radius = opts.radius ?? Math.min(w, h, d) * 0.12;
    const geo = new RoundedBoxGeometry(w, h, d, segments, radius);
    return finalizeMesh(geo, opts, {
      style: 'pbr',
      category: 'hard_surface',
      material: 'wood',
      bevelWidth: 0.004,
    });
  },

  /**
   * 円柱・円錐台
   */
  cylinder(opts = {}) {
    const rt = opts.radiusTop ?? opts.radius ?? opts.r ?? 0.05;
    const rb = opts.radiusBottom ?? opts.radius ?? opts.r ?? 0.05;
    const h = opts.height ?? opts.h ?? 0.2;
    const seg = opts.radialSegments ?? 24;
    const openEnded = Boolean(opts.openEnded);
    const geo = new THREE.CylinderGeometry(rt, rb, h, seg, opts.heightSegments || 1, openEnded);
    return finalizeMesh(geo, opts, {
      style: 'pbr',
      category: 'hard_surface',
      material: 'metal',
      bevelWidth: 0.002,
    });
  },

  /**
   * 球体
   */
  sphere(opts = {}) {
    const r = opts.radius ?? opts.r ?? 0.1;
    const ws = opts.widthSegments ?? 24;
    const hs = opts.heightSegments ?? 18;
    const geo = new THREE.SphereGeometry(r, ws, hs);
    return finalizeMesh(geo, opts, {
      style: 'pbr',
      category: 'organic',
      material: 'plastic',
      subdiv: 1,
    });
  },

  /**
   * 押し出し形状（THREE.Shape または [x, y] 点列）
   */
  extrude(opts = {}) {
    let shape = opts.shape;
    if (!shape && Array.isArray(opts.points) && opts.points.length >= 3) {
      shape = new THREE.Shape();
      opts.points.forEach((p, idx) => {
        const x = Array.isArray(p) ? p[0] : p.x;
        const y = Array.isArray(p) ? p[1] : p.y;
        if (idx === 0) shape.moveTo(x, y);
        else shape.lineTo(x, y);
      });
      shape.closePath();
    }
    if (!shape) {
      throw new Error('H.extrude: shape または 3点以上の points を指定してください。');
    }
    const depth = opts.depth ?? 0.05;
    const bevelEnabled = opts.bevelEnabled !== undefined ? opts.bevelEnabled : true;
    const geo = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled,
      bevelThickness: opts.bevelThickness ?? 0.004,
      bevelSize: opts.bevelSize ?? 0.004,
      bevelSegments: opts.bevelSegments ?? 2,
      curveSegments: opts.curveSegments ?? 16,
    });
    if (opts.centerDepth !== false) {
      geo.translate(0, 0, -depth * 0.5);
    }
    return finalizeMesh(geo, opts, {
      style: 'pbr',
      category: 'hard_surface',
      material: 'metal',
      bevelWidth: 0.003,
    });
  },

  /**
   * 回転体（[r, y] 配列または THREE.Vector2 配列）
   */
  lathe(opts = {}) {
    const rawPts = opts.points || [
      [0.0, 0.0],
      [0.08, 0.0],
      [0.06, 0.12],
      [0.0, 0.14],
    ];
    const pts = rawPts.map((p) =>
      p instanceof THREE.Vector2 ? p : new THREE.Vector2(Math.max(0.0005, p[0]), p[1])
    );
    const seg = opts.segments ?? 28;
    const geo = new THREE.LatheGeometry(pts, seg);
    geo.computeVertexNormals();
    return finalizeMesh(geo, opts, {
      style: 'pbr',
      category: 'hard_surface',
      material: 'plastic',
      subdiv: 1,
    });
  },

  /**
   * 対象オブジェクトの下端 (minY) を targetY（既定 0 = 床面）へ厳密に合わせる
   */
  groundTo(obj, targetY = 0) {
    obj.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(obj);
    if (!box.isEmpty()) {
      obj.position.y += targetY - box.min.y;
      obj.updateMatrixWorld(true);
    }
    return obj;
  },

  /**
   * 対象オブジェクトの上面 (maxY + offsetY) に mesh を接地させる
   */
  placeOn(mesh, target, offsetY = 0) {
    mesh.updateMatrixWorld(true);
    target.updateMatrixWorld(true);
    const targetBox = new THREE.Box3().setFromObject(target);
    const meshBox = new THREE.Box3().setFromObject(mesh);
    if (!targetBox.isEmpty() && !meshBox.isEmpty()) {
      const deltaY = targetBox.max.y + offsetY - meshBox.min.y;
      mesh.position.y += deltaY;
      mesh.updateMatrixWorld(true);
    }
    return mesh;
  },

  /**
   * 左右対称複製（負スケールを使わずジオメトリ頂点X・法線X・巻き順を反転）
   */
  mirrorX(obj, options = {}) {
    const cloneRecursive = (src) => {
      if (src.isMesh) {
        const geo = mirrorGeometryX(src.geometry);
        const mat = Array.isArray(src.material)
          ? src.material.map((m) => m.clone())
          : src.material.clone();
        const dst = new THREE.Mesh(geo, mat);
        dst.name = renameMirrored(src.name, options);
        dst.castShadow = src.castShadow;
        dst.receiveShadow = src.receiveShadow;
        dst.position.set(-src.position.x, src.position.y, src.position.z);
        dst.rotation.set(src.rotation.x, -src.rotation.y, -src.rotation.z, src.rotation.order);
        dst.scale.copy(src.scale);
        dst.userData = cloneJsonSafe(src.userData);
        return dst;
      }

      const grp = new THREE.Group();
      grp.name = renameMirrored(src.name, options);
      grp.position.set(-src.position.x, src.position.y, src.position.z);
      grp.rotation.set(src.rotation.x, -src.rotation.y, -src.rotation.z, src.rotation.order);
      grp.scale.copy(src.scale);
      grp.userData = cloneJsonSafe(src.userData);
      for (const child of src.children) {
        grp.add(cloneRecursive(child));
      }
      return grp;
    };

    return cloneRecursive(obj);
  },

  /**
   * CatmullRomCurve3 に沿って断面を押し出すクリーン Quad トポロジ生成ヘルパー
   * 髪束・リボン・フリル・ケーブル等に使用する
   */
  sweepRibbon(opts = {}) {
    const rawPoints = opts.points || [
      [0, 0.25, 0],
      [0.03, 0.14, 0.03],
      [0.01, 0.02, 0.04],
    ];
    const curvePts = rawPoints.map((p) =>
      p instanceof THREE.Vector3 ? p.clone() : new THREE.Vector3(p[0], p[1], p[2])
    );
    const curve = new THREE.CatmullRomCurve3(curvePts, false, 'catmullrom', opts.tension ?? 0.5);

    const segments = Math.max(4, opts.segments ?? 18);
    const radialSegments = Math.max(4, opts.radialSegments ?? 8);
    const profile = opts.profile || 'ellipse';
    const widths = opts.widths ?? [0.045, 0.038, 0.008];
    const thicknesses = opts.thicknesses ?? [0.022, 0.016, 0.004];
    const twistTotal = opts.twist ?? 0;
    const capStart = opts.capStart !== undefined ? opts.capStart : true;
    const capEnd = opts.capEnd !== undefined ? opts.capEnd : true;

    const { normals, binormals } = computeParallelTransportFrames(curve, segments);

    const positions = [];
    const uvs = [];
    const indices = [];
    const ringStride = radialSegments + 1;

    for (let i = 0; i <= segments; i++) {
      const v = i / segments;
      const center = curve.getPointAt(v);
      const halfW = sampleArray(widths, v, 0.03) * 0.5;
      const halfT = sampleArray(thicknesses, v, 0.015) * 0.5;
      const twistAngle = twistTotal * v;
      const cosTw = Math.cos(twistAngle);
      const sinTw = Math.sin(twistAngle);

      const n = normals[i];
      const b = binormals[i];
      const rx = n.clone().multiplyScalar(cosTw).addScaledVector(b, sinTw);
      const ry = b.clone().multiplyScalar(cosTw).addScaledVector(n, -sinTw);

      for (let j = 0; j <= radialSegments; j++) {
        const u = j / radialSegments;
        const theta = u * Math.PI * 2;
        let lx = Math.cos(theta);
        let ly = Math.sin(theta);

        if (profile === 'diamond') {
          const sx = Math.sign(lx);
          const sy = Math.sign(ly);
          lx = sx * Math.pow(Math.abs(lx), 1.45);
          ly = sy * Math.pow(Math.abs(ly), 1.45);
        } else if (profile === 'flat') {
          ly *= 0.4;
        }

        const p = center
          .clone()
          .addScaledVector(rx, lx * halfW)
          .addScaledVector(ry, ly * halfT);

        positions.push(p.x, p.y, p.z);
        uvs.push(u, v);
      }
    }

    // 外向き法線となるよう Quad を2三角形に分割（t × dP/dθ が外向きになる順序）
    for (let i = 0; i < segments; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * ringStride + j;
        const b = (i + 1) * ringStride + j;
        const c = (i + 1) * ringStride + (j + 1);
        const d = i * ringStride + (j + 1);
        indices.push(a, d, b);
        indices.push(b, d, c);
      }
    }

    if (capStart) {
      const startCenter = curve.getPointAt(0);
      const centerIdx = positions.length / 3;
      positions.push(startCenter.x, startCenter.y, startCenter.z);
      uvs.push(0.5, 0);
      for (let j = 0; j < radialSegments; j++) {
        indices.push(centerIdx, j + 1, j);
      }
    }

    if (capEnd) {
      const endCenter = curve.getPointAt(1);
      const centerIdx = positions.length / 3;
      const base = segments * ringStride;
      positions.push(endCenter.x, endCenter.y, endCenter.z);
      uvs.push(0.5, 1);
      for (let j = 0; j < radialSegments; j++) {
        indices.push(centerIdx, base + j, base + j + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    smoothSeamNormals(geo, segments + 1, radialSegments);

    return finalizeMesh(
      geo,
      {
        anchor: opts.anchor || 'raw',
        ...opts,
      },
      {
        style: 'anime_toon',
        category: 'organic',
        material: 'hair',
        subdiv: 1,
        outlineWidth: 0.0025,
      }
    );
  },

  /**
   * 髪束用エイリアス（H.sweepRibbon と同義）
   */
  hairStrand(opts = {}) {
    return H.sweepRibbon({
      profile: 'diamond',
      radialSegments: 8,
      segments: 16,
      ...opts,
    });
  },

  /**
   * 複数断面ループを滑らかに補間して Quad トポロジ＋UV付きメッシュを生成する
   * 頭部・胴体・スカート・袖・ボトル等に使用する
   * 正面 (+Z) が UV の u = 0.5 に一致する
   */
  loft(opts = {}) {
    const sections = opts.sections || [
      { y: 0.0, rx: 0.08, rz: 0.08 },
      { y: 0.14, rx: 0.1, rz: 0.09 },
      { y: 0.24, rx: 0.04, rz: 0.04 },
    ];
    if (sections.length < 2) {
      throw new Error('H.loft: 2つ以上の sections を指定してください。');
    }

    const radialSegments = Math.max(6, opts.radialSegments ?? 24);
    const smooth = opts.smooth !== undefined ? opts.smooth : true;
    const verticalSubdivs = Math.max(1, opts.verticalSubdivs ?? 2);
    const closed = Boolean(opts.closed);
    const capBottom = opts.capBottom !== undefined ? opts.capBottom : !closed;
    const capTop = opts.capTop !== undefined ? opts.capTop : !closed;

    const rawRings = sections.map((s) => sampleLoftSection(s, radialSegments));
    if (closed) {
      rawRings.push(rawRings[0].map((p) => p.clone()));
    }

    const rings = subdivideLoftRings(rawRings, verticalSubdivs, smooth);
    const ringCount = rings.length;
    const ringStride = radialSegments + 1;

    const positions = [];
    const uvs = [];
    const indices = [];

    for (let i = 0; i < ringCount; i++) {
      const v = i / (ringCount - 1);
      const ring = rings[i];
      for (let j = 0; j <= radialSegments; j++) {
        const p = ring[j];
        positions.push(p.x, p.y, p.z);
        uvs.push(j / radialSegments, v);
      }
    }

    // 外向き法線となる巻き順（angle = (u-0.5)*2π, x=sin, z=cos に対し +X→+Z 方向へ進む）
    for (let i = 0; i < ringCount - 1; i++) {
      for (let j = 0; j < radialSegments; j++) {
        const a = i * ringStride + j;
        const b = i * ringStride + (j + 1);
        const c = (i + 1) * ringStride + (j + 1);
        const d = (i + 1) * ringStride + j;
        indices.push(a, b, d);
        indices.push(b, c, d);
      }
    }

    if (capBottom) {
      const ring0 = rings[0];
      const avg = new THREE.Vector3();
      for (let j = 0; j < radialSegments; j++) avg.add(ring0[j]);
      avg.divideScalar(radialSegments);
      const centerIdx = positions.length / 3;
      positions.push(avg.x, avg.y, avg.z);
      uvs.push(0.5, 0);
      for (let j = 0; j < radialSegments; j++) {
        indices.push(centerIdx, j + 1, j);
      }
    }

    if (capTop) {
      const last = rings[ringCount - 1];
      const avg = new THREE.Vector3();
      for (let j = 0; j < radialSegments; j++) avg.add(last[j]);
      avg.divideScalar(radialSegments);
      const centerIdx = positions.length / 3;
      const base = (ringCount - 1) * ringStride;
      positions.push(avg.x, avg.y, avg.z);
      uvs.push(0.5, 1);
      for (let j = 0; j < radialSegments; j++) {
        indices.push(centerIdx, base + j, base + j + 1);
      }
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    smoothSeamNormals(geo, ringCount, radialSegments);

    return finalizeMesh(geo, opts, {
      style: 'anime_toon',
      category: 'organic',
      material: 'fabric',
      subdiv: 2,
      outlineWidth: 0.0025,
    });
  },

  /**
   * Canvas 2D でプロシージャルテクスチャを生成する
   * 目・眉・チーク・レース柄・木目などを直接描いてマテリアルに適用可能
   */
  canvasTexture(drawFn, options = {}) {
    const width = options.width ?? 512;
    const height = options.height ?? 512;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    drawFn(ctx, width, height);

    const tex = new THREE.CanvasTexture(canvas);
    tex.name = options.name || 'canvas_tex';
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    tex.flipY = options.flipY !== undefined ? options.flipY : true;
    tex.wrapS = options.wrapS ?? THREE.ClampToEdgeWrapping;
    tex.wrapT = options.wrapT ?? THREE.ClampToEdgeWrapping;
    tex.needsUpdate = true;
    return tex;
  },
};
