import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { restoreOriginalMaterials } from './debug.js';

/**
 * ブラウザダウンロードへのフォールバック
 */
function downloadGlbBuffer(arrayBuffer, filename) {
  const blob = new Blob([arrayBuffer], { type: 'model/gltf-binary' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * 元の PBR マテリアル＆Canvas テクスチャを復元した状態で安全なバイナリ .GLB を出力する
 * （デバッグ要素・トゥーン変換・カラーIDを混入させない）
 * 既定では開発サーバーの POST /api/save-glb へ直接保存し、失敗時のみダウンロードへフォールバックする
 */
export async function exportModelToGLB(
  modelRoot,
  debugManager,
  filename = 'model.glb',
  options = {}
) {
  if (!modelRoot) {
    throw new Error('エクスポート対象のモデルが存在しません。');
  }

  const prevShading = debugManager.shading;
  const prevFlags = { ...debugManager.flags };
  const preferLocal = options.preferLocal !== false;

  try {
    // 元の PBR マテリアル＆テクスチャへ一時復元
    restoreOriginalMaterials(modelRoot);
    modelRoot.updateMatrixWorld(true);

    const exporter = new GLTFExporter();
    const arrayBuffer = await exporter.parseAsync(modelRoot, {
      binary: true,
      onlyVisible: true,
      embedImages: true,
      includeCustomExtensions: true,
    });

    if (preferLocal) {
      try {
        const query = new URLSearchParams({ name: filename });
        if (options.scene) {
          query.set('scene', String(options.scene));
        }
        const res = await fetch(`/api/save-glb?${query.toString()}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/octet-stream' },
          body: arrayBuffer,
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.ok) {
            return {
              ok: true,
              mode: 'local',
              scene: data.scene || options.scene || null,
              filename: data.filename || filename,
              relativePath: data.relativePath || `exports/${filename}`,
              latestRelativePath: data.latestRelativePath || null,
              path: data.path,
              bytes: data.bytes ?? arrayBuffer.byteLength,
            };
          }
        }
      } catch (err) {
        console.warn('ローカル直接保存に失敗したためダウンロードへフォールバックします:', err);
      }
    }

    downloadGlbBuffer(arrayBuffer, filename);
    return {
      ok: true,
      mode: 'download',
      filename,
      bytes: arrayBuffer.byteLength,
    };
  } finally {
    // 元の表示状態（Toon / ColorID / Wireframe など）へ復元
    debugManager.shading = prevShading;
    debugManager.flags = prevFlags;
    debugManager.applyAppearance(modelRoot);
  }
}
