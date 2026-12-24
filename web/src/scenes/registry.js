/**
 * マルチシーン自動登録レジストリ
 * web/src/scenes/<sceneId>/index.js を eager glob で自動検出し、
 * sceneMeta / defaultParams / buildModel(params, H) を公開する。
 *
 * 注意: カスタム HMR を main.js へバブルアップさせるため、
 * 本ファイル自身では import.meta.hot.accept() を呼ばないこと。
 */
const sceneModules = import.meta.glob('./*/index.js', { eager: true });

function extractFolderId(modulePath) {
  const match = modulePath.match(/^\.\/([^/]+)\/index\.js$/);
  return match ? match[1] : modulePath;
}

export const SCENES = Object.entries(sceneModules)
  .map(([modulePath, mod]) => {
    const folderId = extractFolderId(modulePath);
    const rawMeta = mod?.sceneMeta && typeof mod.sceneMeta === 'object' ? mod.sceneMeta : {};
    const id = typeof rawMeta.id === 'string' && rawMeta.id.trim() ? rawMeta.id.trim() : folderId;
    const name = typeof rawMeta.name === 'string' && rawMeta.name.trim() ? rawMeta.name.trim() : id;
    const category =
      typeof rawMeta.category === 'string' && rawMeta.category.trim()
        ? rawMeta.category.trim()
        : 'other';
    const description = typeof rawMeta.description === 'string' ? rawMeta.description : '';

    return {
      id,
      name,
      category,
      description,
      meta: {
        ...rawMeta,
        id,
        name,
        category,
        description,
      },
      module: mod,
    };
  })
  .sort((a, b) => {
    // western_salon を既定の先頭とし、残りは ID 昇順で安定ソート
    if (a.id === 'western_salon' && b.id !== 'western_salon') return -1;
    if (b.id === 'western_salon' && a.id !== 'western_salon') return 1;
    return a.id.localeCompare(b.id, 'en');
  });

export const DEFAULT_SCENE_ID =
  SCENES.find((s) => s.id === 'western_salon')?.id || SCENES[0]?.id || '';

/**
 * 登録済みシーンのメタ情報一覧を返す
 */
export function listScenes() {
  return SCENES.map(({ id, name, category, description }) => ({
    id,
    name,
    category,
    description,
  }));
}

/**
 * シーンIDから登録エントリーを取得する（完全一致 → 大文字小文字無視）
 */
export function getScene(sceneId) {
  if (!sceneId || typeof sceneId !== 'string') return null;
  const trimmed = sceneId.trim();
  if (!trimmed) return null;

  const exact = SCENES.find((s) => s.id === trimmed);
  if (exact) return exact;

  const lower = trimmed.toLowerCase();
  return SCENES.find((s) => s.id.toLowerCase() === lower) || null;
}

/**
 * 指定されたシーンIDが登録済みかどうかを返す
 */
export function hasScene(sceneId) {
  return Boolean(getScene(sceneId));
}
