# 3Dモデリング統合パイプライン（Three.js + Antigravity 2.0 + Blender）

家具・建築・メカ・小物から2次元アニメ調キャラクターまでを、**「コード修正 → 視覚＆数値検証 → 赤ペン添削 → Blender自動仕上げ → ノウハウのSKILL還元」**の高速ループで制作するための統合ワークスペースです。

## ディレクトリ構成

| パス | 役割 |
| --- | --- |
| `AGENTS.md` | Antigravity常時読込ルール（座標系・命名・メタデータ・検証基準） |
| `.agents/skills/model-3d-loop/SKILL.md` | 標準3D制作ループ手順（`/model-3d-loop`） |
| `.agents/skills/model-3d-loop/references/lessons-learned.md` | 失敗・改善ログ蓄積ファイル |
| `.agents/skills/evolve-workflow/SKILL.md` | 制作後の振り返り＆自己改善スキル（`/evolve-workflow`） |
| `web/` | Three.js + Vite の軽量3Dモデラー＆赤ペン添削アプリ |
| `web/src/helpers.js` | ハードサーフェス＆有機物・キャラ・Canvasテクスチャ生成ヘルパー群 |
| `web/src/presets/` | 再利用可能なベース素体・パーツの保存フォルダ（`simple_head.js` 同梱） |
| `web/src/model.js` | 現在制作中のモデル定義ファイル（状態保持HMR対象） |
| `blender_addon/ai_modeler_bridge.py` | Blender 4.2〜5.x 用アドオン（メタデータ駆動自動仕上げ・Live Watch） |
| `blender_addon/cli_render.py` | Blender バックグラウンドCLI自動仕上げ＆レンダラー |
| `exports/` | `.glb` およびレンダリング画像の出力先 |

## 座標系規約（厳守）

- 単位: `1.0 = 1m`
- 軸: **Y-up**、床面 **`Y = 0`**、正面 **`+Z`**

## Webモデラーの起動

```powershell
cd web
npm install
npm run dev
```

起動後、`http://127.0.0.1:5173/` にアクセスします。`web/src/model.js` を保存すると HMR によりカメラ・UI・参照画像・赤ペン状態を維持したままモデルだけ差し替わります。

### 主なURLクエリ

- `?view=single` / `?view=quad` / `?view=sheet`（ビューモード）
- `?shading=pbr` / `?shading=toon`（PBR / Anime Toon 切替）
- `?colorId=1&wireframe=0&grid=1&bbox=1`（AI視覚デバッグ表示）
- `?focus=PartName`（`sheet` モードの `FOCUS ZOOM` 対象指定）

例:
- `http://127.0.0.1:5173/?view=quad&colorId=1&bbox=1`
- `http://127.0.0.1:5173/?view=sheet&shading=toon&grid=0`

### グローバル検証API（`window.__MODELER__`）

- `setView('single' | 'quad' | 'sheet')`
- `setShading('pbr' | 'toon')`
- `setDebug({ colorId, wireframe, grid, bbox })`
- `fitCamera()` / `focusOn(partNameOrNull)`
- `getSpatialReport()` : 寸法・接地ズレ（`groundOffset`）・パーツ一覧・干渉ペアを JSON で取得
- `exportGLB()` : 元の PBR マテリアル＆Canvas テクスチャを復元して `.glb` を出力

### 参照画像オニオンスキン＆赤ペン添削

1. 画面上部の **「参照画像」** ボタン、またはウィンドウへのドラッグ＆ドロップで三面図・立ち絵を読み込み、`lil-gui` から不透明度・倍率・位置・前面/背面を調整できます。
2. **「赤ペンモード」** を ON にするとカメラ操作がロックされ、赤ペン（修正）・青ペン（補足）・テキストスタンプでキャンバス上に直接描き込めます。
3. **「PNG保存」** または **「コピー」** で、3Dモデル＋参照画像＋ビュー枠ラベル＋赤ペン描画を1枚に合成し、そのまま Antigravity のチャットへ貼り付けて修正を指示できます。

## Blender連携

### アドオン導入（Blender 4.2〜5.x）
1. Blender の「編集 → プリファレンス → アドオン → ディスクからインストール...」で `blender_addon/ai_modeler_bridge.py` を選択して有効化します。
2. 3Dビューポート右側の Nパネル → **「AI Modeler」** タブを開き、GLBファイルパスを指定して **「Import & Auto-Finish」** をクリックします。
3. **「Live Watch」** を有効にすると1秒間隔でGLB更新を自動検知し、`AI_Model_Import` コレクションのみを安全に差し替えます。

### CLIレンダリング

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/model.glb --output exports/render.png --style auto --samples 64
```

対応オプション: `--input`, `--output`, `--style (auto|pbr|toon)`, `--engine (auto|eevee|cycles)`, `--samples`, `--width`, `--height`, `--apply-modifiers`。

## Antigravity 2.0 スキル活用

- **`/model-3d-loop`**: 教訓確認 → 素体確認 → 構築 → 視覚＆数値検証 → 赤ペン反映 → Blender出力の標準手順を実行します。
- **`/evolve-workflow`**: 制作完了後に手戻り原因を振り返り、`lessons-learned.md`・`helpers.js`・`presets/`・`SKILL.md` を自己改善します。
