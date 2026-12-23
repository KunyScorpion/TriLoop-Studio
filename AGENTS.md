# AGENTS.md — 3Dモデリング統合パイプライン規約

本リポジトリは、Three.js（Webプレビュー＆赤ペン添削）、Antigravity 2.0（コード修正・視覚＆数値検証）、Blender（自動仕上げ＆レンダリング）を連携させた3D制作ワークスペースです。すべての作業において以下のルールを常時遵守してください。

## 1. リポジトリ構成

- `AGENTS.md` : 本ファイル（常時適用ルール）
- `.agents/skills/model-3d-loop/SKILL.md` : 標準3D制作ループ手順（`/model-3d-loop`）
- `.agents/skills/model-3d-loop/references/lessons-learned.md` : 失敗・改善ログ蓄積ファイル
- `.agents/skills/evolve-workflow/SKILL.md` : 制作後の自己改善スキル（`/evolve-workflow`）
- `web/` : Three.js + Vite 軽量3Dモデラー＆赤ペン添削アプリ
  - `web/src/helpers.js` : ハードサーフェス＆有機物・キャラ・Canvasテクスチャ生成ヘルパー群
  - `web/src/presets/` : 再利用可能なベース素体・パーツの保存フォルダ
  - `web/src/scenes/registry.js` : 全シーンを自動検出・登録するレジストリ（`import.meta.glob`）
  - `web/src/scenes/<sceneId>/` : 作品ごとの分離フォルダ（`index.js` と `parts/*.js`、カスタム HMR 対象）
  - `web/public/refs/<sceneId>/` : シーン別の参照画像フォルダ（`?scene=<sceneId>&view=compare&ref=<name>` 用）
- `references/<sceneId>/` : 外部参照画像のシーン別保存先（`/refs/` 配信フォールバック対象）
- `blender_addon/` : Blender 4.2〜5.x アドオン（`ai_modeler_bridge.py`）＆CLIレンダラー（`cli_render.py`）
- `exports/` : 出力先ルート（`.gitkeep` 以外は Git 管理外）
  - `exports/<sceneId>/` : シーン別の `.glb`・レンダリング画像・進捗ログ（`*_progress.md`）
  - `exports/latest.glb` : Blender Live Watch 用の最新 `.glb` ミラー出力

## 2. 座標系規約（厳守）

- 単位: `1.0 = 1m`（例: 椅子の座面高は `0.42〜0.46`、身長は `1.6` 前後またはデフォルメ `0.6〜0.9`）
- 軸向き: **Y-up**、床面 **`Y = 0`**、正面 **`+Z`**、右手系
- 左右対称: 可能な限り `+X` 側（または片側）で構築し、`H.mirrorX()` で負スケールを使わず反転複製する。
- 接地: 完成モデルの全体バウンディングボックス `minY` は `0.000`（許容誤差 `±0.001m`）に一致させること。

## 3. コーディング＆メタデータ規約

- 新規3D作品の制作時は必ず作品ID `<sceneId>`（英数字・`_`・`-`）を決め、以下の 3 フォルダを作成して他作品と混在させずに作業する：
  - `web/src/scenes/<sceneId>/`（`index.js` と必要に応じて `parts/*.js`）
  - `web/public/refs/<sceneId>/`（参照画像）
  - `exports/<sceneId>/`（`.glb`・レンダリング画像・進捗ログ）
- 各シーンのエントリーポイント **`web/src/scenes/<sceneId>/index.js`** からは `sceneMeta`（`{ id, name, category, description }`）・`defaultParams`・`buildModel(params, H)` を `export` する（`web/src/scenes/registry.js` が自動登録）。
- パーツ生成には原則 **`web/src/helpers.js`**（`H.box`, `H.roundedBox`, `H.cylinder`, `H.sphere`, `H.extrude`, `H.lathe`, `H.placeOn`, `H.groundTo`, `H.mirrorX`, `H.sweepRibbon` / `H.hairStrand`, `H.loft`, `H.canvasTexture`）を使用する。
- すべてのメッシュに **`mesh.userData.blender`** を適切に設定する（既定値マージあり）。
  - `style`: `'pbr'` | `'anime_toon'`
  - `category`: `'hard_surface'` | `'organic'` | `'terrain'` | `'raw'`
  - `material`: `'wood'` | `'metal'` | `'dark_metal'` | `'fabric'` | `'skin'` | `'hair'` | `'eye'` | `'ground'` | `'glass'` | `'plastic'` | `'custom'`
  - `bevelWidth`: 数値（m）
  - `subdiv`: 整数
  - `outlineWidth`: 数値（m、トゥーン輪郭線の太さ）
- **重要（シリアライズ制約）**: `GLTFExporter` は `userData` を JSON として `extras` に出力する。**`userData` の中には `THREE.Material`・`THREE.Texture`・DOM要素・関数などの非JSONシリアライズオブジェクトを絶対に入れないこと。** 一時状態の退避にはモジュール内の `WeakMap` を使うこと。
- 意図的に重ねて配置する親子・接合グループには `userData.spatial = { ignoreInternalOverlap: true }` や `allowOverlapWith: ['PartName']` を明示し、不要な干渉ノイズと本当の干渉を区別する。

## 4. 品質チェック＆自律検証基準（必須）

モデリングや形状修正を行った際は、必ず以下の手順で **視覚検証＋数値検証** の両方を実施する。

1. **`/browser` による目視確認**:
   - `?scene=<sceneId>&view=quad&colorId=1&bbox=1`（4面図・カラーID・バウンディングボックス・寸法HUD）
   - `?scene=<sceneId>&view=sheet&shading=toon&grid=0`（9面ターンテーブル・トゥーン輪郭線・テクスチャ確認）
   - `?scene=<sceneId>&view=compare&ref=front&focus=Head`（参照画像がある場合、左右並列比較で主要部位を拡大確認）
   - コンソールエラー・ネットワークエラーが **0件** であること。
2. **`window.__MODELER__.getSpatialReport()` による数値照合**:
   - `Math.abs(report.groundOffset) <= 0.001`（接地ズレなし）
   - `report.groupGroundOffsets` の各トップレベルグループが接地許容範囲内であること
   - `report.interferences.length === 0`（意図しない干渉ペアなし）
   - 全体寸法（`dimensions.width / height / depth`）が意図した実寸レンジに収まっていること。
3. ユーザーから赤ペン添削画像が渡された場合は、描かれた線・テキスト指示を数値・座標・パーツ名へ翻訳してピンポイント修正する。

## 5. スキル活用

- 新規モデル制作や大幅改修の開始時: `/model-3d-loop`（`.agents/skills/model-3d-loop/SKILL.md`）を参照。
- 制作完了後・手戻り発生後・ワークフロー改善時: `/evolve-workflow`（`.agents/skills/evolve-workflow/SKILL.md`）を参照して教訓・ヘルパー・素体・スキルを更新する。
