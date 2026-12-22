import { createSimpleHead } from './presets/simple_head.js';
import { createModernChair } from './presets/modern_chair.js';

/**
 * 調整可能なモデルパラメータ（lil-gui へ自動公開）
 */
export const defaultParams = {
  chairWidth: 0.44,
  chairSeatHeight: 0.42,
  cushionColor: '#3f6a8a',
  woodTint: '#b9824f',
  hairColor: '#4c7be8',
  dressColor: '#eef2f9',
  ribbonColor: '#ff5d7a',
  eyeColor: '#2f6fe4',
  spacing: 0.66,
};

/**
 * ハードサーフェス（PBR モダンチェア）＆ アニメ調マスコット複合テストモデル
 * 座標規約: 1.0 = 1m, Y-up, 床面 Y = 0, 正面 +Z
 */
export function buildModel(params, H) {
  const root = H.group('StudioShowcaseModel');
  const halfGap = params.spacing * 0.5;

  // =========================================================
  // 1. 左側: PBR モダンウッドチェア（プリセット再利用）
  // =========================================================
  const chair = createModernChair(H, {
    name: 'ModernChair',
    position: [-halfGap, 0, 0],
    chairWidth: params.chairWidth,
    chairSeatHeight: params.chairSeatHeight,
    cushionColor: params.cushionColor,
    woodTint: params.woodTint,
  });

  // =========================================================
  // 2. 右側: Anime Toon デフォルメ・マスコット（有機物・髪・顔検証）
  // =========================================================
  const mascot = H.group('AnimeMascot', {
    position: [halfGap, 0, 0],
    spatial: { ignoreInternalOverlap: true },
  });

  // ブーツ & 脚（+X側を作って mirrorX）
  const bootL = H.roundedBox({
    name: 'MascotBoot_L',
    width: 0.068,
    height: 0.088,
    depth: 0.112,
    radius: 0.022,
    position: [0.056, 0, 0.018],
    color: 0x2b3042,
    roughness: 0.52,
    metalness: 0.1,
    blender: { style: 'anime_toon', category: 'hard_surface', material: 'plastic', bevelWidth: 0.003, outlineWidth: 0.0025 },
  });
  mascot.add(bootL, H.mirrorX(bootL, { replaceFrom: '_L', replaceTo: '_R' }));

  const legL = H.cylinder({
    name: 'MascotLeg_L',
    radiusTop: 0.028,
    radiusBottom: 0.023,
    height: 0.15,
    position: [0.056, 0.072, 0],
    color: 0xffe3d2,
    roughness: 0.72,
    metalness: 0.0,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.0022 },
  });
  mascot.add(legL, H.mirrorX(legL, { replaceFrom: '_L', replaceTo: '_R' }));

  // フレアスカート（H.loft）
  const skirt = H.loft({
    name: 'MascotSkirt',
    position: [0, 0.17, 0],
    radialSegments: 24,
    verticalSubdivs: 2,
    capBottom: true,
    capTop: true,
    sections: [
      { y: 0.0, rx: 0.155, rz: 0.135 },
      { y: 0.09, rx: 0.115, rz: 0.1 },
      { y: 0.17, rx: 0.078, rz: 0.068 },
    ],
    color: params.hairColor,
    roughness: 0.8,
    metalness: 0.0,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 2, outlineWidth: 0.0026 },
  });
  mascot.add(skirt);

  // 胴体ブラウス（H.loft）
  const torso = H.loft({
    name: 'MascotTorso',
    position: [0, 0.31, 0],
    radialSegments: 20,
    verticalSubdivs: 2,
    sections: [
      { y: 0.0, rx: 0.076, rz: 0.064 },
      { y: 0.09, rx: 0.088, rz: 0.072 },
      { y: 0.175, rx: 0.066, rz: 0.056 },
      { y: 0.205, rx: 0.036, rz: 0.034 },
    ],
    color: params.dressColor,
    roughness: 0.78,
    metalness: 0.0,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 2, outlineWidth: 0.0024 },
  });
  mascot.add(torso);

  // 腕（+X側 + mirrorX）
  const armL = H.cylinder({
    name: 'MascotArm_L',
    radiusTop: 0.028,
    radiusBottom: 0.021,
    height: 0.175,
    position: [0.115, 0.315, 0.01],
    rotation: [0.05, 0, 0.36],
    color: params.dressColor,
    roughness: 0.76,
    metalness: 0.0,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.0022 },
  });
  mascot.add(armL, H.mirrorX(armL, { replaceFrom: '_L', replaceTo: '_R' }));

  const handL = H.sphere({
    name: 'MascotHand_L',
    radius: 0.024,
    anchor: 'center',
    position: [0.145, 0.315, 0.016],
    color: 0xffe3d2,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.002 },
  });
  mascot.add(handL, H.mirrorX(handL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 首
  const neck = H.cylinder({
    name: 'MascotNeck',
    radiusTop: 0.03,
    radiusBottom: 0.034,
    height: 0.05,
    position: [0, 0.495, 0],
    color: 0xffe3d2,
    roughness: 0.72,
    blender: { style: 'anime_toon', category: 'organic', material: 'skin', subdiv: 1, outlineWidth: 0.002 },
  });
  mascot.add(neck);

  // プリセット頭部（CanvasTextureによるアニメ顔）
  const head = createSimpleHead(H, {
    name: 'MascotHead',
    position: [0, 0.525, 0],
    radius: 0.122,
    height: 0.23,
    eyeColor: params.eyeColor,
  });
  mascot.add(head);

  // 髪ベースキャップ（後頭部〜頭頂部のみ覆い、正面の顔を遮らない配置）
  const hairCap = H.sphere({
    name: 'MascotHairCap',
    radius: 0.118,
    anchor: 'center',
    position: [0, 0.672, -0.042],
    scale: [1.04, 0.92, 0.94],
    color: params.hairColor,
    roughness: 0.55,
    blender: { style: 'anime_toon', category: 'organic', material: 'hair', subdiv: 2, outlineWidth: 0.0026 },
  });
  mascot.add(hairCap);

  // 頭頂部の丸みカバー（おでこより上）
  const hairCrown = H.sphere({
    name: 'MascotHairCrown',
    radius: 0.108,
    anchor: 'center',
    position: [0, 0.708, -0.01],
    scale: [1.08, 0.62, 0.98],
    color: params.hairColor,
    roughness: 0.55,
    blender: { style: 'anime_toon', category: 'organic', material: 'hair', subdiv: 2, outlineWidth: 0.0024 },
  });
  mascot.add(hairCrown);

  // 前髪（H.hairStrand クリーンQuad・おでこ上〜眉上へ自然に流す）
  const bangCenter = H.hairStrand({
    name: 'HairBangCenter',
    points: [
      [0, 0.748, 0.045],
      [0.004, 0.71, 0.108],
      [-0.004, 0.678, 0.118],
    ],
    widths: [0.064, 0.052, 0.012],
    thicknesses: [0.026, 0.018, 0.006],
    color: params.hairColor,
    roughness: 0.52,
  });
  mascot.add(bangCenter);

  const bangSideL = H.hairStrand({
    name: 'HairBangSide_L',
    points: [
      [0.052, 0.735, 0.04],
      [0.078, 0.692, 0.098],
      [0.082, 0.635, 0.104],
    ],
    widths: [0.054, 0.044, 0.01],
    thicknesses: [0.024, 0.018, 0.005],
    color: params.hairColor,
    roughness: 0.52,
  });
  mascot.add(bangSideL, H.mirrorX(bangSideL, { replaceFrom: '_L', replaceTo: '_R' }));

  // サイドテール（+X側 + H.mirrorX）
  const sideHairL = H.hairStrand({
    name: 'HairSide_L',
    points: [
      [0.095, 0.69, 0.01],
      [0.148, 0.615, 0.015],
      [0.165, 0.525, 0.005],
      [0.145, 0.445, -0.008],
    ],
    widths: [0.072, 0.068, 0.046, 0.014],
    thicknesses: [0.042, 0.034, 0.022, 0.007],
    segments: 20,
    color: params.hairColor,
    roughness: 0.52,
  });
  mascot.add(sideHairL, H.mirrorX(sideHairL, { replaceFrom: '_L', replaceTo: '_R' }));

  // 後ろ髪（3束）
  const backHairCenter = H.hairStrand({
    name: 'HairBackCenter',
    points: [
      [0, 0.71, -0.09],
      [0, 0.61, -0.148],
      [0, 0.49, -0.145],
      [0, 0.39, -0.125],
    ],
    widths: [0.11, 0.125, 0.095, 0.026],
    thicknesses: [0.048, 0.04, 0.028, 0.008],
    segments: 18,
    color: params.hairColor,
    roughness: 0.52,
  });
  mascot.add(backHairCenter);

  const backHairL = H.hairStrand({
    name: 'HairBack_L',
    points: [
      [0.065, 0.7, -0.08],
      [0.095, 0.6, -0.132],
      [0.105, 0.49, -0.128],
      [0.085, 0.41, -0.108],
    ],
    widths: [0.085, 0.09, 0.062, 0.018],
    thicknesses: [0.042, 0.034, 0.022, 0.007],
    segments: 18,
    color: params.hairColor,
    roughness: 0.52,
  });
  mascot.add(backHairL, H.mirrorX(backHairL, { replaceFrom: '_L', replaceTo: '_R' }));

  // リボン（H.sweepRibbon）
  const ribbonLoopL = H.sweepRibbon({
    name: 'ChestRibbonLoop_L',
    profile: 'flat',
    points: [
      [0.0, 0.455, 0.072],
      [0.048, 0.478, 0.09],
      [0.062, 0.448, 0.088],
      [0.012, 0.445, 0.074],
    ],
    widths: [0.016, 0.032, 0.03, 0.016],
    thicknesses: [0.01, 0.012, 0.01, 0.008],
    segments: 16,
    color: params.ribbonColor,
    roughness: 0.65,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.002 },
  });
  mascot.add(ribbonLoopL, H.mirrorX(ribbonLoopL, { replaceFrom: '_L', replaceTo: '_R' }));

  const ribbonTailL = H.sweepRibbon({
    name: 'ChestRibbonTail_L',
    profile: 'flat',
    points: [
      [0.008, 0.448, 0.076],
      [0.032, 0.405, 0.086],
      [0.045, 0.365, 0.088],
    ],
    widths: [0.018, 0.024, 0.014],
    thicknesses: [0.008, 0.008, 0.005],
    segments: 12,
    color: params.ribbonColor,
    roughness: 0.65,
    blender: { style: 'anime_toon', category: 'organic', material: 'fabric', subdiv: 1, outlineWidth: 0.002 },
  });
  mascot.add(ribbonTailL, H.mirrorX(ribbonTailL, { replaceFrom: '_L', replaceTo: '_R' }));

  root.add(chair, mascot);
  return root;
}
