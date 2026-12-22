---
name: model-3d-loop
description: WebモデラーとBlender連携を使って3Dモデルを制作・検証・赤ペン修正する標準ループ手順を実行する
---

# 標準3D制作ループ（`/model-3d-loop`）

家具・建築・メカ・小物から2次元アニメ調キャラクターまで、一貫した品質基準で高速に制作・検証・仕上げを行うための標準ワークフローです。

## 実行ステップ

### 1. 事前確認（教訓と既存素体の再利用チェック）
- `.agents/skills/model-3d-loop/references/lessons-learned.md` を読み、過去の失敗・改善ポイントを頭に入れる。
- `web/src/presets/` を確認し、ベース素体や再利用可能なパーツ（`simple_head.js`, `modern_chair.js` など）があれば積極的に流用する。
- 目標サイズ（m単位）、スタイル（`pbr` / `anime_toon` / 複合）、主要パーツ構成を整理する。

### 2. 参照画像オニオンスキンの案内
- ユーザーに三面図・立ち絵・コンセプトアート等の参照画像がある場合は、Webモデラー上部の **「参照画像」ボタン** または **ドラッグ＆ドロップ** での読み込みを案内する。
- `quad` ビューでは `FRONT` / `RIGHT` ペインに合わせて `targetPane`・`opacity`・`scale`・`offsetX/Y` を `lil-gui` で微調整できることを伝える。

### 3. 段階的モデリング（`web/src/model.js`）
1. **ブロックアウト（大づかみの比率）**: 主要シルエット・寸法・接地（`Y = 0`）を先に確立する。
2. **ディテール構築**:
   - ハードサーフェスは `H.roundedBox`, `H.extrude`, `H.lathe`, `H.cylinder`, `H.placeOn`, `H.groundTo` を活用し、面取り・接合・回転後パーツの接地精度を確保する。
   - キャラクター・有機物は `H.loft`（胴体・頭・スカート）と `H.sweepRibbon` / `H.hairStrand`（髪束・リボン）でクリーンな Quad トポロジを構築し、左右対称パーツは `H.mirrorX` で生成する。アニメ調の頭部メッシュには `receiveShadow: false` を設定して前髪の落ち影による暗化を防ぐ。
   - 瞳・眉・チーク・木目・柄・デカールは `H.canvasTexture` で高解像度 Canvas 2D 描画する。
3. **メタデータ設定**: 全パーツに `userData.blender`（`style`, `category`, `material`, `bevelWidth`, `subdiv`, `outlineWidth`）を設定する。`RoundedBoxGeometry` など既に角丸分割済みの形状には `category: 'organic'`（`SUBSURF`）を避け、`category: 'raw'`（または低ベベル `hard_surface`）を指定する。

### 4. 自律検証（視覚＋数値）
- 開発サーバー（既定 `http://127.0.0.1:5173/`）が起動している状態で `/browser` を用い、以下を確認する：
  1. `?view=quad&colorId=1&bbox=1` のスクリーンショット撮影（比率・接地・パーツ分割・寸法確認）
  2. `?view=sheet&shading=toon&grid=0` または `?view=sheet&shading=pbr` のスクリーンショット撮影（全方向・背面・俯瞰・煽り・フォーカスズーム確認）
  3. コンソールエラー・ネットワークエラーが **0件** であることを確認
- `window.__MODELER__.getSpatialReport()` を実行し、以下を数値検証する：
  - `Math.abs(groundOffset) <= 0.001`
  - `groupGroundOffsets` の全トップレベルグループが接地許容範囲内であること
  - `interferences.length === 0`（意図的な接合は `userData.spatial` で明示）
- 浮き・めり込み・比率破綻・面の裏返しを見つけたら、ユーザーに見せる前に自律修正する。

### 5. 赤ペン添削の反映
- ユーザーから赤ペン添削PNG画像（Webモデラーの保存／コピー機能で作成）を受け取ったら、以下を行う：
  1. どの視点ペインに対する指摘かを特定する（例: `FRONT (+Z)`, `RIGHT (+X)`, `BACK (180°)`）。
  2. 赤ペン線・青ペン補足・テキストスタンプを座標・寸法・角度・カーブ制御点の修正値に翻訳する。
  3. `web/src/model.js` をピンポイント修正し（HMRでカメラ・赤ペン状態を維持したまま反映）、再度 `/browser` と `getSpatialReport()` で改善を確認する。

### 6. 最終出力・Blender自動仕上げ
- Webモデラーの **`Export .GLB`** ボタンで開発サーバー経由（`POST /api/save-glb`）に `exports/model.glb` を直接保存する（Blender Live Watch 連携。失敗時はダウンロードへフォールバック）。
- Blender GUI アドオン（`AI Modeler` タブの `Import & Auto-Finish` / `Live Watch`）で自動仕上げ・調整するか、以下の CLI コマンドで最終静止画を確認する：
  ```powershell
  & "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/model.glb --output exports/render.png --style auto --samples 64
  ```
- 制作が完了したら `/evolve-workflow` を提案・実行して知見を資産化する。
