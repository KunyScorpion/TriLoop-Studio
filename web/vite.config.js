import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';

const EXPORTS_DIR = fileURLToPath(new URL('../exports', import.meta.url));

/**
 * ファイル名を安全にサニタイズし、必ず .glb 拡張子を付与する
 */
function sanitizeGlbName(rawName) {
  const fallback = 'model.glb';
  if (!rawName || typeof rawName !== 'string') return fallback;
  const base = path.basename(rawName.trim()).replace(/[^a-zA-Z0-9._-]/g, '_');
  if (!base || base === '.' || base === '..') return fallback;
  return base.toLowerCase().endsWith('.glb') ? base : `${base}.glb`;
}

/**
 * Blender Live Watch 直結のバイナリ .GLB ローカル保存ミドルウェア
 * POST /api/save-glb?name=model.glb
 */
function saveGlbPlugin() {
  return {
    name: 'ai-modeler-save-glb',
    configureServer(server) {
      server.middlewares.use('/api/save-glb', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: 'Method Not Allowed' }));
          return;
        }

        const reqUrl = new URL(req.url || '/', 'http://127.0.0.1');
        const filename = sanitizeGlbName(reqUrl.searchParams.get('name'));
        const targetPath = path.join(EXPORTS_DIR, filename);
        const tmpPath = `${targetPath}.${process.pid}.${Date.now()}.tmp`;

        const chunks = [];
        req.on('data', (chunk) => chunks.push(chunk));
        req.on('error', (err) => {
          res.statusCode = 500;
          res.setHeader('Content-Type', 'application/json; charset=utf-8');
          res.end(JSON.stringify({ ok: false, error: err.message }));
        });
        req.on('end', () => {
          try {
            const buffer = Buffer.concat(chunks);
            if (buffer.length === 0) {
              res.statusCode = 400;
              res.setHeader('Content-Type', 'application/json; charset=utf-8');
              res.end(JSON.stringify({ ok: false, error: 'リクエストボディが空です' }));
              return;
            }

            fs.mkdirSync(EXPORTS_DIR, { recursive: true });
            // Live Watch が書き込み途中のファイルを読まないようアトミックに置換
            fs.writeFileSync(tmpPath, buffer);
            fs.renameSync(tmpPath, targetPath);

            res.statusCode = 200;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(
              JSON.stringify({
                ok: true,
                filename,
                relativePath: `exports/${filename}`,
                path: targetPath,
                bytes: buffer.length,
              })
            );
          } catch (err) {
            try {
              if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
            } catch {
              // 一時ファイル削除失敗は無視
            }
            res.statusCode = 500;
            res.setHeader('Content-Type', 'application/json; charset=utf-8');
            res.end(JSON.stringify({ ok: false, error: err.message }));
          }
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveGlbPlugin()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: false,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
  },
});
