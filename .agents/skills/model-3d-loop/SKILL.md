---
name: model-3d-loop
description: WebモデラーとBlender連携を使って3Dモデルを制作・検証・赤ペン修正する標準ループ手順を実行する
---

# 標準3D制作ループ（`/model-3d-loop`）

家具・建築・メカ・小物から2次元アニメ調キャラクターまで、一貫した品質基準で高速に制作・検証・仕上げを行うための標準ワークフローです。

## 実行ステップ

### 1. 事前確認（教訓・既存素体・シーン分離フォルダ準備）
- `.agents/skills/model-3d-loop/references/lessons-learned.md` を読み、過去の失敗・改善ポイントを頭に入れる。
- `web/src/presets/` を確認し、ベース素体や再利用可能なパーツ（`simple_head.js`, `sculpted_anime_head.js`, `modern_chair.js` など）があれば積極的に流用する。
- 新規制作時は作品ID `<sceneId>`（英数字・`_`・`-`）を決め、他作品と混在しないよう以下の **3 フォルダ** を必ず作成する：
  - `web/src/scenes/<sceneId>/`（`index.js` および部位別 `parts/*.js`）
  - `web/public/refs/<sceneId>/`（参照画像）
  - `exports/<sceneId>/`（`.glb`・レンダリング画像・進捗ログ）
- 目標サイズ（m単位）、スタイル（`pbr` / `anime_toon` / 複合）、主要パーツ構成を整理する。

### 2. 参照画像の準備と活用（オニオンスキン / 並列比較）
- ユーザーに三面図・立ち絵・コンセプトアート等の参照画像がある場合は、Webモデラー上部の **「参照画像」ボタン** または **ドラッグ＆ドロップ** での読み込みを案内する。
- `web/public/refs/<sceneId>/`（`front.jpg`, `side.jpg`, `back.jpg`, `detail.jpg` 等）へ配置しておけば、`?scene=<sceneId>&view=compare&ref=<name>` の URL クエリから直接 **左右並列比較（`compare` モード）** が利用できる（`/api/refs` と `/api/resolve-ref` は `scene=<sceneId>` で対象シーンを優先探索し、0件時のみ直下へフォールバック）。
- `quad` ビューでは `FRONT` / `RIGHT` ペインに合わせて `targetPane`・`opacity`・`scale`・`offsetX/Y` を `lil-gui` で微調整できることを伝える。

### 3. 段階的モデリング（`web/src/scenes/<sceneId>/index.js`）
- 各シーンのエントリーポイント `web/src/scenes/<sceneId>/index.js` からは `sceneMeta`（`{ id, name, category, description }`）・`defaultParams`・`buildModel(params, H)` を `export` する（`web/src/scenes/registry.js` が `import.meta.glob` で自動登録し、ツールバーのシーン切替ドロップダウンと `?scene=<sceneId>`・`window.__MODELER__.setScene(sceneId)` で切り替え可能）。
- キャラクター等の複雑モデルでは、`web/src/scenes/<sceneId>/index.js` を統合エントリーポイントに保ち、部位別モジュール（例: `web/src/scenes/<sceneId>/parts/head.js`, `torso.js`, `hair.js`, `wings.js`, `tail.js`, `textures.js`）へ分割設計する。
1. **ブロックアウト（大づかみの比率）**: 主要シルエット・寸法・接地（`Y = 0`）を先に確立する。
2. **ディテール構築**:
   - ハードサーフェスは `H.roundedBox`, `H.extrude`, `H.lathe`, `H.cylinder`, `H.placeOn`, `H.groundTo` を活用し、面取り・接合・回転後パーツの接地精度を確保する。
   - キャラクター・有機物は `H.loft`（胴体・スカート）または `presets/sculpted_anime_head.js`（彫刻頭部・ベースドーム・エルフ耳）、髪束は頭皮法線追従の `H.scalpHairStrand` + `H.hairGradientTexture`、角・尻尾・腕など背腹方向と節が重要な部位は `H.orientedTube` を使い、左右対称パーツは `H.mirrorX` で生成する（`+X` 側パーツを `-Z` 後方へ振る場合は `rotation.y > 0` を指定）。アニメ調の頭部・髪・ベースドーム・耳・角には `receiveShadow: false` を設定して落ち影ノイズを防ぐ。
   - 瞳・眉・チーク・木目・柄・デカールは `H.canvasTexture` で高解像度 Canvas 2D 描画する。円周 UV の頭部へ顔を描く場合は円周・高さの比率差歪みを防ぐため `ctx.scale(headH / (2 * Math.PI * r), 1.0)`（目安 `UX ≈ 0.39`）で正円座標系に補正し、`2048×2048` で描画する。
   - 拡大比較で構造的な違和感がある部位は小手先の数値微調整で粘らず、該当部位モジュール単位で構造リビルドする。
3. **メタデータ設定**: 全パーツに `userData.blender`（`style`, `category`, `material`, `bevelWidth`, `subdiv`, `outlineWidth`）を設定する。`RoundedBoxGeometry` など既に角丸分割済みの形状には `category: 'organic'`（`SUBSURF`）を避け、`category: 'raw'`（または低ベベル `hard_surface`）を指定する。

### 4. 自律検証（視覚＋数値）
- 開発サーバー（既定 `http://127.0.0.1:5173/`）が起動している状態で `/browser` を用い、以下を確認する：
  1. `?scene=<sceneId>&view=quad&colorId=1&bbox=1` のスクリーンショット撮影（比率・接地・パーツ分割・寸法確認）
  2. `?scene=<sceneId>&view=sheet&shading=toon&grid=0` または `?scene=<sceneId>&view=sheet&shading=pbr` のスクリーンショット撮影（全方向・背面・俯瞰・煽り・フォーカスズーム確認）
  3. **部位別の並列拡大比較チェック（`view=compare`・参照画像がある場合必須）**:
     - `?scene=<sceneId>&view=compare&ref=<front|side|back|detail>&angle=<front|side|back|3/4>&focus=<GroupOrPart>` で、参照画像と 3D モデルを左右に並べて主要部位を自動拡大確認する（例: `?scene=dragon_santa&view=compare&ref=front&angle=front&focus=Head`、`?scene=dragon_santa&view=compare&ref=detail&angle=3/4&focus=Head`、`?scene=dragon_santa&view=compare&ref=side&angle=side`、`?scene=dragon_santa&view=compare&ref=back&angle=back&focus=Tail`）。
     - `/browser` や検証スクリプトからは `await window.__MODELER__.setScene('<sceneId>')` や `await window.__MODELER__.setCompare({ ref, angle, focus })`（必要に応じて `projection: 'auto' | 'ortho' | 'tele'`）で連続切替して主要部位を漏れなくチェックする。
     - **引きの4面図だけで合格判定せず**、部位別の拡大比較で細部のシルエット・比率・接合を確認する。構造的な破綻がある部位は数値微調整で粘らず、部位モジュール単位で構造リビルドする。
     - 部位別の自律改善ループを行う場合は、厳格採点で下位2項目を構造改修し、`exports/<sceneId>/<part>_progress.md` に採点推移・差分・診断値を逐次記録する。ブラウザツールで `page.evaluate` が非対応の場合は、`Compare` UI 切替＋空間診断 HUD 読み取り＋ネットワークエラー確認で代替検証する。
  4. コンソールエラー・ネットワークエラーが **0件** であることを確認
- `window.__MODELER__.getSpatialReport()` を実行し、以下を数値検証する：
  - `Math.abs(groundOffset) <= 0.001`
  - `groupGroundOffsets` の全トップレベルグループが接地許容範囲内であること
  - `interferences.length === 0`（意図的な接合は `userData.spatial` で明示）
- 浮き・めり込み・比率破綻・面の裏返しを見つけたら、ユーザーに見せる前に自律修正する。

### 5. 赤ペン添削の反映
- ユーザーから赤ペン添削PNG画像（Webモデラーの保存／コピー機能で作成）を受け取ったら、以下を行う：
  1. どの視点ペインに対する指摘かを特定する（例: `FRONT (+Z)`, `RIGHT (+X)`, `BACK (180°)`）。
  2. 赤ペン線・青ペン補足・テキストスタンプを座標・寸法・角度・カーブ制御点の修正値に翻訳する。
  3. `web/src/scenes/<sceneId>/index.js` または配下の `parts/*.js` をピンポイント修正し（カスタム HMR でカメラ・赤ペン状態を維持したまま反映）、再度 `/browser` と `getSpatialReport()` で改善を確認する。

### 6. 最終出力・Blender自動仕上げ
- Webモデラーの **`Export .GLB`** ボタンで開発サーバー経由（`POST /api/save-glb?scene=<sceneId>&name=model.glb`）に `exports/<sceneId>/model.glb` を直接保存する。同時に Blender Live Watch 用の **`exports/latest.glb`** にも自動コピー出力される（失敗時はダウンロードへフォールバック）。
- Blender GUI アドオン（`AI Modeler` タブの `Import & Auto-Finish` / `Live Watch`）は既定で `//exports/latest.glb` を参照して自動仕上げ・調整する。CLI コマンドでシーン別に静止画確認する場合は以下を実行する：
  ```powershell
  & "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/<sceneId>/model.glb --output exports/<sceneId>/render.png --style auto --samples 64
  ```
- 制作が完了したら `/evolve-workflow` を提案・実行して知見を資産化する。
