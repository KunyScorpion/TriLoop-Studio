import * as THREE from 'three';

/**
 * 元マテリアル退避用 WeakMap
 * 重要: GLTFExporter が JSON 化する userData には絶対に Material 等を入れないこと
 */
const originalMaterialMap = new WeakMap();
const toonMaterialCache = new WeakMap();
const colorIdMaterialCache = new WeakMap();

let cachedToonGradient = null;

function getToonGradientMap() {
  if (cachedToonGradient) return cachedToonGradient;
  // 3段階セルルック（影・中間・明部）
  const data = new Uint8Array([
    108, 108, 108, 255,
    182, 182, 182, 255,
    255, 255, 255, 255,
  ]);
  const tex = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  cachedToonGradient = tex;
  return tex;
}

function getOriginalMaterial(mesh) {
  if (!originalMaterialMap.has(mesh)) {
    originalMaterialMap.set(mesh, mesh.material);
  }
  return originalMaterialMap.get(mesh);
}

/**
 * モデルの元マテリアルを確実に復元する（GLBエクスポート前にも使用）
 */
export function restoreOriginalMaterials(modelRoot) {
  if (!modelRoot) return;
  modelRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    if (originalMaterialMap.has(obj)) {
      obj.material = originalMaterialMap.get(obj);
    }
  });
}

/**
 * 一時マテリアルを解放しつつモデル切替に備える
 */
export function clearMaterialCachesForModel(modelRoot) {
  if (!modelRoot) return;
  restoreOriginalMaterials(modelRoot);
  modelRoot.traverse((obj) => {
    if (!obj.isMesh) return;
    const tMat = toonMaterialCache.get(obj);
    if (tMat && tMat.dispose) tMat.dispose();
    toonMaterialCache.delete(obj);

    const cMat = colorIdMaterialCache.get(obj);
    if (cMat && cMat.dispose) cMat.dispose();
    colorIdMaterialCache.delete(obj);
  });
}

/**
 * 背面法アウトライン用 ShaderMaterial を作成
 */
function createOutlineMaterial(width = 0.003, colorHex = 0x1b1418) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uOutlineWidth: { value: width },
      uColor: { value: new THREE.Color(colorHex) },
    },
    vertexShader: `
      uniform float uOutlineWidth;
      void main() {
        vec3 n = normalize(normal);
        vec3 displaced = position + n * uOutlineWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: true,
  });
}

/**
 * シェーディング・デバッグ補助オブジェクト管理
 */
export class DebugManager {
  constructor(scene, renderer, envTexture) {
    this.scene = scene;
    this.renderer = renderer;
    this.envTexture = envTexture;

    this.shading = 'pbr';
    this.nightMode = false;
    this.flags = {
      grid: true,
      bbox: false,
      colorId: false,
      wireframe: false,
    };

    // グリッド（1m主線 + 10cm補助線）＆XYZ軸
    this.gridGroup = new THREE.Group();
    this.gridGroup.name = '__debug_grid__';

    const subGrid = new THREE.GridHelper(6, 60, 0x334155, 0x263142);
    subGrid.position.y = -0.0004;
    const mainGrid = new THREE.GridHelper(6, 6, 0x64748b, 0x475569);
    mainGrid.position.y = -0.0002;
    const axes = new THREE.AxesHelper(0.65);
    axes.position.y = 0.001;
    this.gridGroup.add(subGrid, mainGrid, axes);
    scene.add(this.gridGroup);

    // バウンディングボックス
    this.bboxHelper = new THREE.Box3Helper(new THREE.Box3(), 0x38bdf8);
    this.bboxHelper.name = '__debug_bbox__';
    this.bboxHelper.visible = false;
    scene.add(this.bboxHelper);

    // 独立オーバーレイグループ（modelRoot外なのでGLBに絶対混入しない）
    this.outlineGroup = new THREE.Group();
    this.outlineGroup.name = '__debug_outlines__';
    this.outlineGroup.visible = false;
    scene.add(this.outlineGroup);

    this.wireframeGroup = new THREE.Group();
    this.wireframeGroup.name = '__debug_wireframes__';
    this.wireframeGroup.visible = false;
    scene.add(this.wireframeGroup);

    this.wireframeMaterial = new THREE.MeshBasicMaterial({
      color: 0x38e8ff,
      wireframe: true,
      transparent: true,
      opacity: 0.45,
      depthTest: true,
    });
  }

  /**
   * オーバーレイ用メッシュ群をモデルから再構築する
   */
  rebuildHelpers(modelRoot) {
    // 既存アウトライン破棄
    while (this.outlineGroup.children.length > 0) {
      const child = this.outlineGroup.children.pop();
      if (child.material && child.material.dispose) child.material.dispose();
    }
    // 既存ワイヤーフレーム破棄
    while (this.wireframeGroup.children.length > 0) {
      this.wireframeGroup.children.pop();
    }

    if (!modelRoot) return;
    modelRoot.updateMatrixWorld(true);

    modelRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      getOriginalMaterial(obj);

      // アウトライン生成
      const bMeta = obj.userData?.blender || {};
      const outlineWidth =
        bMeta.outlineWidth !== undefined ? bMeta.outlineWidth : 0.0025;
      if (outlineWidth > 0 && bMeta.material !== 'glass') {
        const outMat = createOutlineMaterial(outlineWidth, 0x1b1418);
        const outMesh = new THREE.Mesh(obj.geometry, outMat);
        outMesh.matrixAutoUpdate = false;
        outMesh.matrix.copy(obj.matrixWorld);
        outMesh.userData.sourceMesh = obj;
        this.outlineGroup.add(outMesh);
      }

      // ワイヤーフレーム生成
      const wireMesh = new THREE.Mesh(obj.geometry, this.wireframeMaterial);
      wireMesh.matrixAutoUpdate = false;
      wireMesh.matrix.copy(obj.matrixWorld);
      wireMesh.userData.sourceMesh = obj;
      this.wireframeGroup.add(wireMesh);
    });

    this.updateBBox(modelRoot);
    this.applyAppearance(modelRoot);
  }

  updateBBox(modelRoot) {
    if (!modelRoot) return;
    modelRoot.updateMatrixWorld(true);
    const box = new THREE.Box3().setFromObject(modelRoot);
    if (!box.isEmpty()) {
      this.bboxHelper.box.copy(box);
    }
  }

  /**
   * 現在の shading / debug フラグをモデルへ適用
   */
  applyAppearance(modelRoot) {
    this.gridGroup.visible = Boolean(this.flags.grid);
    this.bboxHelper.visible = Boolean(this.flags.bbox);
    this.wireframeGroup.visible = Boolean(this.flags.wireframe);
    this.outlineGroup.visible = this.shading === 'toon' && !this.flags.colorId;

    if (this.shading === 'toon' && !this.flags.colorId) {
      this.scene.environment = null;
      this.renderer.toneMapping = THREE.NoToneMapping;
    } else {
      this.scene.environment = this.envTexture;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      if (this.nightMode && !this.flags.colorId) {
        this.scene.environmentIntensity = 0.08;
        this.renderer.toneMappingExposure = 0.72;
      } else {
        this.scene.environmentIntensity = 1.0;
        this.renderer.toneMappingExposure = 1.05;
      }
    }

    if (!modelRoot) return;
    this.updateBBox(modelRoot);

    let meshIdx = 0;
    modelRoot.traverse((obj) => {
      if (!obj.isMesh) return;
      const orig = getOriginalMaterial(obj);

      if (this.flags.colorId) {
        let cMat = colorIdMaterialCache.get(obj);
        if (!cMat) {
          // 黄金角 HSL で高コントラストなマット原色を割当
          const hue = ((meshIdx * 137.508) % 360) / 360;
          const sat = 0.82;
          const light = meshIdx % 3 === 0 ? 0.56 : meshIdx % 3 === 1 ? 0.48 : 0.64;
          const color = new THREE.Color().setHSL(hue, sat, light);
          cMat = new THREE.MeshLambertMaterial({
            color,
            side: orig?.side ?? THREE.FrontSide,
          });
          colorIdMaterialCache.set(obj, cMat);
        }
        obj.material = cMat;
      } else if (this.shading === 'toon') {
        let tMat = toonMaterialCache.get(obj);
        if (!tMat) {
          const src = Array.isArray(orig) ? orig[0] : orig;
          tMat = new THREE.MeshToonMaterial({
            color: src?.color ? src.color.clone() : new THREE.Color(0xffffff),
            map: src?.map || null,
            gradientMap: getToonGradientMap(),
            transparent: Boolean(src?.transparent),
            opacity: src?.opacity ?? 1,
            side: src?.side ?? THREE.FrontSide,
          });
          toonMaterialCache.set(obj, tMat);
        }
        obj.material = tMat;
      } else {
        obj.material = orig;
      }
      meshIdx++;
    });

    this.syncOverlayMatrices();
  }

  syncOverlayMatrices() {
    for (const m of this.outlineGroup.children) {
      const src = m.userData.sourceMesh;
      if (src) {
        m.matrix.copy(src.matrixWorld);
        m.visible = src.visible;
      }
    }
    for (const m of this.wireframeGroup.children) {
      const src = m.userData.sourceMesh;
      if (src) {
        m.matrix.copy(src.matrixWorld);
        m.visible = src.visible;
      }
    }
  }

  setNightMode(enabled) {
    this.nightMode = Boolean(enabled);
  }

  setShading(shading, modelRoot) {
    this.shading = shading === 'toon' ? 'toon' : 'pbr';
    this.applyAppearance(modelRoot);
  }

  setFlags(partial, modelRoot) {
    this.flags = { ...this.flags, ...partial };
    this.applyAppearance(modelRoot);
  }
}

/**
 * 親子関係または同一 ignoreInternalOverlap グループ内かどうかを判定
 */
function shouldSkipOverlap(a, b) {
  // どちらかが明示的に全許可
  if (a.userData?.spatial?.allowOverlap || b.userData?.spatial?.allowOverlap) {
    return true;
  }

  // allowOverlapWith による個別許可
  const allowA = a.userData?.spatial?.allowOverlapWith;
  const allowB = b.userData?.spatial?.allowOverlapWith;
  if (Array.isArray(allowA) && allowA.includes(b.name)) return true;
  if (Array.isArray(allowB) && allowB.includes(a.name)) return true;

  // 親子関係チェック
  let cur = a.parent;
  while (cur) {
    if (cur === b) return true;
    cur = cur.parent;
  }
  cur = b.parent;
  while (cur) {
    if (cur === a) return true;
    cur = cur.parent;
  }

  // 共通祖先が ignoreInternalOverlap: true を持つ場合は同一内部パーツとして除外
  const ancestorsA = new Set();
  cur = a.parent;
  while (cur) {
    if (cur.userData?.spatial?.ignoreInternalOverlap) ancestorsA.add(cur);
    cur = cur.parent;
  }
  cur = b.parent;
  while (cur) {
    if (ancestorsA.has(cur)) return true;
    cur = cur.parent;
  }

  return false;
}

/**
 * 数値丸めユーティリティ（4桁）
 */
function r4(v) {
  return Math.round(v * 10000) / 10000;
}

/**
 * 空間診断レポート（getSpatialReport）を算出する
 */
export function computeSpatialReport(modelRoot, tolerance = 0.001) {
  if (!modelRoot) {
    return {
      dimensions: { width: 0, height: 0, depth: 0 },
      bounds: { min: [0, 0, 0], max: [0, 0, 0] },
      groundOffset: 0,
      isGrounded: false,
      groupGroundOffsets: [],
      meshCount: 0,
      parts: [],
      interferences: [],
    };
  }

  modelRoot.updateMatrixWorld(true);
  const totalBox = new THREE.Box3().setFromObject(modelRoot);
  const size = new THREE.Vector3();
  if (!totalBox.isEmpty()) totalBox.getSize(size);

  const meshes = [];
  const boxes = [];
  const parts = [];

  modelRoot.traverse((obj) => {
    if (!obj.isMesh || !obj.visible) return;
    const box = new THREE.Box3().setFromObject(obj);
    const s = new THREE.Vector3();
    const c = new THREE.Vector3();
    box.getSize(s);
    box.getCenter(c);

    const triCount = obj.geometry.index
      ? obj.geometry.index.count / 3
      : (obj.geometry.attributes.position?.count || 0) / 3;

    meshes.push(obj);
    boxes.push(box);
    parts.push({
      name: obj.name,
      center: [r4(c.x), r4(c.y), r4(c.z)],
      size: [r4(s.x), r4(s.y), r4(s.z)],
      minY: r4(box.min.y),
      maxY: r4(box.max.y),
      triangles: Math.round(triCount),
      blender: obj.userData?.blender || {},
    });
  });

  // ワールド Box3 による意図しない干渉ペア検出
  const interferences = [];
  for (let i = 0; i < meshes.length; i++) {
    for (let j = i + 1; j < meshes.length; j++) {
      if (shouldSkipOverlap(meshes[i], meshes[j])) continue;
      const ba = boxes[i];
      const bb = boxes[j];
      const ox = Math.min(ba.max.x, bb.max.x) - Math.max(ba.min.x, bb.min.x);
      const oy = Math.min(ba.max.y, bb.max.y) - Math.max(ba.min.y, bb.min.y);
      const oz = Math.min(ba.max.z, bb.max.z) - Math.max(ba.min.z, bb.min.z);

      if (ox > tolerance && oy > tolerance && oz > tolerance) {
        interferences.push({
          a: meshes[i].name || `mesh_${i}`,
          b: meshes[j].name || `mesh_${j}`,
          overlap: [r4(ox), r4(oy), r4(oz)],
          maxPenetration: r4(Math.min(ox, oy, oz)),
        });
      }
    }
  }

  const groundOffset = totalBox.isEmpty() ? 0 : r4(totalBox.min.y);

  // トップレベル子オブジェクトごとの接地オフセット計測
  const groupGroundOffsets = [];
  for (const child of modelRoot.children) {
    if (!child.visible) continue;
    const childBox = new THREE.Box3().setFromObject(child);
    if (childBox.isEmpty()) continue;
    const minY = r4(childBox.min.y);
    groupGroundOffsets.push({
      name: child.name || child.type,
      minY,
      isGrounded: Math.abs(minY) <= tolerance,
    });
  }

  return {
    units: 'meters (1.0 = 1m, Y-up, floor Y=0, front +Z)',
    dimensions: {
      width: r4(size.x),
      height: r4(size.y),
      depth: r4(size.z),
    },
    bounds: {
      min: totalBox.isEmpty() ? [0, 0, 0] : [r4(totalBox.min.x), r4(totalBox.min.y), r4(totalBox.min.z)],
      max: totalBox.isEmpty() ? [0, 0, 0] : [r4(totalBox.max.x), r4(totalBox.max.y), r4(totalBox.max.z)],
    },
    groundOffset,
    isGrounded: Math.abs(groundOffset) <= tolerance,
    groupGroundOffsets,
    meshCount: meshes.length,
    parts,
    interferences,
  };
}
