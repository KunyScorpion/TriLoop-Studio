# TriLoop Studio

**Three.js × Antigravity 2.0 × Blender（4.2〜5.x）統合3Dモデリング・赤ペン添削・自動仕上げパイプライン**

家具・建築・メカ・小物から2次元アニメ調キャラクターまで、**「コード修正 → 視覚＆数値検証 → 赤ペン添削 → Blender自動仕上げ → ノウハウのSKILL還元」**の3軸循環ループを高速かつ継続的に進化させるための開発環境＆ワークフロー基盤です。

---

## スクリーンショット

### 1. Webモデラー（9面ターンテーブル・Anime Toon・空間診断HUD・GLB直接保存）
![TriLoop Studio Webモデラー 9面ターンテーブル画面](docs/images/web-sheet-toon.png)

### 2. Blender 5.2.6 LTS 自動仕上げ＆CLIレンダリング結果
![TriLoop Studio Blender CLIレンダリング結果](docs/images/blender-render.png)

> 左：PBR モダンウッドチェア（木目 CanvasTexture・`category: 'raw'`）／ 右：Anime Toon デフォルメ・マスコット（CanvasTexture 顔維持・シーム平滑化・前髪落ち影回避・反転法線 Solidify 輪郭線）。Web 側で **0.0mm 接地・干渉 0 件** を達成し、`POST /api/save-glb` で出力した `exports/model.glb` を Blender EEVEE で自動仕上げ・レンダリング（約 4.7 秒）。

---

## システム構成

```mermaid
flowchart LR
  A["宣言的モデル定義 (web/src/model.js)"] -->|HMR 状態保持| B["Three.js Webモデラー (single / quad / sheet)"]
  B -->|視覚検証・数値診断| C["Antigravity 2.0 (window.__MODELER__)"]
  B -->|赤ペン添削 PNG| C
  C -->|ピンポイント修正| A
  B -->|POST /api/save-glb| D["exports/model.glb (PBR/テクスチャ復元)"]
  D -->|Live Watch / CLI| E["Blender 4.2〜5.x (ai_modeler_bridge.py / cli_render.py)"]
  E -->|自動仕上げ・Auto-Fit照明| F["exports/render.png"]
  C -->|/evolve-workflow| G["教訓・helpers.js・presets/・SKILL.md"]
  G --> A
```

---

## ディレクトリ構成

| パス | 役割 |
| --- | --- |
| `AGENTS.md` | Antigravity 常時読込ルール（座標系・メタデータ・検証基準） |
| `.agents/skills/model-3d-loop/SKILL.md` | 標準3D制作ループ手順（`/model-3d-loop`） |
| `.agents/skills/model-3d-loop/references/lessons-learned.md` | 失敗・改善ログ蓄積ファイル |
| `.agents/skills/evolve-workflow/SKILL.md` | 制作後の振り返り＆自己改善スキル（`/evolve-workflow`） |
| `docs/images/` | README 用スクリーンショット（`web-sheet-toon.png`, `blender-render.png`） |
| `web/` | Three.js + Vite 軽量3Dモデラー＆赤ペン添削アプリ |
| `web/vite.config.js` | 開発サーバー設定＆ `POST /api/save-glb` ローカル直接保存ミドルウェア |
| `web/src/helpers.js` | ハードサーフェス・有機物・キャラ・Canvas テクスチャ生成ヘルパー群 |
| `web/src/viewport.js` | `single` / `quad` / `sheet` マルチビュー＆ Auto-Fit カメラ制御 |
| `web/src/debug.js` | `WeakMap` 退避による PBR / Toon 切替、背面法輪郭線、空間診断レポート |
| `web/src/overlay.js` | 参照画像オニオンスキン＆赤ペン添削オーバーレイ・合成 PNG 保存／コピー |
| `web/src/exporter.js` | 元 PBR・テクスチャ復元付き `.GLB` エクスポート（直接保存＋DLフォールバック） |
| `web/src/presets/` | 再利用可能なプリセット（`simple_head.js`, `modern_chair.js`） |
| `web/src/model.js` | 現在制作中のモデル定義ファイル（状態保持 HMR 対象） |
| `blender_addon/ai_modeler_bridge.py` | Blender 4.2〜5.x 用単一ファイルアドオン（Live Watch・自動仕上げ） |
| `blender_addon/cli_render.py` | Blender バックグラウンド CLI 自動仕上げ＆レンダラー |
| `exports/` | `.glb` / レンダリング画像出力先（`.gitkeep` 以外は Git 管理外） |

---

## 座標系＆メタデータ規約（厳守）

- **単位**: `1.0 = 1m`
- **軸向き**: **Y-up**、床面 **`Y = 0`**、正面 **`+Z`**（右手系）
- **左右対称**: 片側構築＋`H.mirrorX()`（負スケール回避・法線＆巻き順反転・平滑法線保持）
- **接地基準**: 全体 `minY` および各トップレベルグループの `groupGroundOffsets` が **`±0.001m`** 以内、意図しない干渉 **`0 件`**

### `mesh.userData.blender` メタデータ仕様

すべてのメッシュに JSON シリアライズ可能なメタデータを付与します（glTF `extras` として Blender へ自動受け渡し）。

| キー | 型 / 値 | 説明 |
| --- | --- | --- |
| `style` | `'pbr'` \| `'anime_toon'` | 仕上げスタイル（既定 `'pbr'`） |
| `category` | `'hard_surface'` \| `'organic'` \| `'terrain'` \| `'raw'` | モディファイア付与カテゴリ |
| `material` | `'wood'` \| `'metal'` \| `'dark_metal'` \| `'fabric'` \| `'skin'` \| `'hair'` \| `'eye'` \| `'ground'` \| `'glass'` \| `'plastic'` \| `'custom'` | 材質プリセット（`'custom'` は画像テクスチャ保持） |
| `bevelWidth` | `number` (m) | `hard_surface` の `BEVEL` 幅 |
| `subdiv` | `number` (整数) | `organic` の `SUBSURF` レベル |
| `outlineWidth` | `number` (m) | トゥーン輪郭線（背面法 / 反転法線 `SOLIDIFY`）の太さ |

> **制約**: `GLTFExporter` は `userData` を JSON として出力するため、`THREE.Material`・`THREE.Texture`・DOM 要素・関数などの非 JSON オブジェクトを `userData` へ入れてはいけません。一時退避は `WeakMap` を使用します。

---

## 仕様詳細

### Part A: Webモデラーアプリ（`web/`）

#### 1. 3種類のビューモード＆Auto-Fit
`renderer.setScissor` / `setViewport` による 1 画面マルチビュー表示と HTML ラベルオーバーレイを実装しています。`Quad` / `Sheet` へ切り替えると `Inspector`（`lil-gui`）が自動で折りたたまれます。

- **`single`**: 自由視点（`PerspectiveCamera` + `OrbitControls`）
- **`quad`**: 2×2 同時表示（左上 `PERSP` / 右上 `TOP (+Y)` / 左下 `FRONT (+Z)` / 右下 `RIGHT (+X)`）
- **`sheet`**: 3×3 ターンテーブルシート（`FRONT (0°)` / `FRONT-R (45°)` / `RIGHT (90°)` / `BACK-R (135°)` / `BACK (180°)` / `LEFT (-90°)` / `HIGH ANGLE (俯瞰)` / `LOW ANGLE (煽り)` / `FOCUS ZOOM`）

#### 2. シェーディング二刀流（`pbr` / `toon`）＆ AI視覚・数値デバッグ
- **`pbr`**: `RoomEnvironment`（PMREM）＋ 3 点ライト＋ `ACESFilmicToneMapping`
- **`toon`**: 元色・Canvas テクスチャを保持した 3 段階 `MeshToonMaterial` ＋ 独立 `outlineGroup` の背面法アウトライン
- **AI 視覚デバッグ**: 床グリッド（1m 主線＋10cm 補助線）＆XYZ軸 / バウンディングボックス＆寸法 HUD / 黄金角 HSL カラー ID 表示 / シアンワイヤーフレーム重ね描き
- **空間診断 HUD**: 寸法（m / cm）・全体接地ズレ `minY`・トップレベル別 `groupGroundOffsets`・メッシュ数・干渉ペア一覧（`userData.spatial.ignoreInternalOverlap` による意図的接合除外に対応）

#### 3. 参照画像オニオンスキン＆赤ペン添削オーバーレイ
- UI の **「参照画像」** ボタンまたはドラッグ＆ドロップで三面図・立ち絵を読み込み、`lil-gui` で表示・配置層（前面/背面）・対象ペイン・不透明度・拡大率・XY オフセットを調整可能
- **「赤ペン」** モードでカメラ操作をロックし、赤ペン（修正）・青ペン（補足）・テキストスタンプ・太さ切替・Undo・全消去を描画可能
- **「PNG」 / 「コピー」**: 背景＋参照画像＋3D キャンバス＋ペイン枠ラベル＋赤ペン描画を 1 枚に合成してダウンロードまたはクリップボードへコピー

#### 4. URLクエリ＆グローバル検証 API（`window.__MODELER__`）

| URLクエリ | 値 | 説明 |
| --- | --- | --- |
| `view` | `single` \| `quad` \| `sheet` | 初期ビューモード |
| `shading` | `pbr` \| `toon` | 初期シェーディング |
| `grid` / `bbox` / `colorId` / `wireframe` | `0` \| `1` | AI 視覚デバッグトグル |
| `focus` | パーツ名 | `FOCUS ZOOM` 対象オブジェクト |

```js
window.__MODELER__.setView('single' | 'quad' | 'sheet');
window.__MODELER__.setShading('pbr' | 'toon');
window.__MODELER__.setDebug({ colorId, wireframe, grid, bbox });
window.__MODELER__.fitCamera();
window.__MODELER__.focusOn('MascotHead');
window.__MODELER__.getSpatialReport(); // 寸法・groundOffset・groupGroundOffsets・パーツ一覧・干渉ペアJSON
window.__MODELER__.exportGLB('model.glb');
```

#### 5. ヘルパー群（`web/src/helpers.js`）
- **ハードサーフェス**: `H.group`, `H.box`, `H.roundedBox`, `H.cylinder`, `H.sphere`, `H.extrude`, `H.lathe`, `H.placeOn`, `H.groundTo`
- **有機物・キャラ・クリーン Quad トポロジ**:
  - `H.mirrorX(obj, options)` : 負スケールを使わず頂点 X・法線 X・巻き順を反転（平滑法線保持）
  - `H.sweepRibbon(opts)` / `H.hairStrand(opts)` : Parallel Transport フレームでねじれの無い髪束・リボンを生成（シーム法線平滑化済み）
  - `H.loft(opts)` : 断面ループを滑らかに補間（`u = 0.5` が正面 `+Z`、シーム法線平滑化済み）
- **テクスチャ生成**: `H.canvasTexture(drawFn, { width, height, name })`（`SRGBColorSpace` 設定済み）

#### 6. ローカル直接保存 `.GLB`（Blender Live Watch 直結）
- **「Export .GLB」** クリック時は元 PBR マテリアル＆Canvas テクスチャを復元し、Vite 開発サーバーの **`POST /api/save-glb?name=model.glb`** を経由して一時ファイル経由のアトミック置換で `exports/model.glb` を直接更新します（静的ビルド等で失敗した場合のみブラウザダウンロードへフォールバック）。
- `model.js` 保存時は `import.meta.hot.accept('./model.js', ...)` によりカメラ・UI・参照画像・赤ペン状態を維持したまま旧リソースを `dispose()` して差し替えます。

---

### Part B: Blender 連携アドオン（`blender_addon/ai_modeler_bridge.py`）

Blender 4.2〜5.x 対応の単一ファイルアドオンです（`BLENDER_EEVEE` / `BLENDER_EEVEE_NEXT` 自動切替、`Material.use_nodes` 非推奨回避済み）。

- **Nパネル（3Dビューポート → `AI Modeler` タブ）**:
  - GLB ファイルパス指定 / **Import & Auto-Finish** / **Live Watch（1秒間隔自動同期）** / **Setup Studio & Auto-Fit Camera**
  - スタイル上書き（`Auto` / `Force PBR` / `Force Anime Toon`）、トゥーン時エンジン（`EEVEE` / `CYCLES`）、`Keep Existing Lights/Camera`、`Auto-Apply Modifiers`
- **コレクション分離**: 読込モデルは `AI_Model_Import`、床・3点エリアライト・カメラは `AI_Studio_Setup` へ格納し、再インポート時は `AI_Model_Import` のみクリーンアップ。
- **メタデータ駆動の自動仕上げ**:
  - `merge_vertices=True` で glTF インポート後に回転・スケールを安全適用
  - カテゴリ別モディファイア: `hard_surface`（`BEVEL` + `WEIGHTED_NORMAL`）、`organic`（`SUBSURF`）、`terrain`（`SUBSURF` + `DISPLACE`）、`raw`（無加工）
  - **テクスチャ保護ルール**: 既存 `TEX_IMAGE` ノードまたは `material == 'custom'` の場合は画像テクスチャノードを削除せず流用
  - **Anime Toon 輪郭線**: 背面カリング＋Cycles 互換 `Geometry(Backfacing)` 透過付き濃茶黒マテリアル＋反転法線 `SOLIDIFY` モディファイアを自動付与

---

### Part C: CLI 自動仕上げ＆レンダラー（`blender_addon/cli_render.py`）

```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/model.glb --output exports/render.png --style auto --samples 64
```

| オプション | 既定値 | 説明 |
| --- | --- | --- |
| `--input` | 必須 | 入力 `.glb` ファイルパス |
| `--output` | 必須 | 出力 `.png` ファイルパス |
| `--style` | `auto` | `auto` \| `pbr` \| `toon` |
| `--engine` | `auto` | `auto` \| `eevee` \| `cycles` |
| `--samples` | `64` | レンダーサンプル数 |
| `--width` / `--height` | `1280` / `720` | 出力解像度（px） |
| `--apply-modifiers` | `False` | モディファイアを自動適用 |

---

### Part D: 育つワークフロー基盤（`.agents/skills/`）

- **`/model-3d-loop`**: 教訓・プリセット確認 → 参照画像案内 → ブロックアウト＆ディテール構築 → `/browser` 目視＆ `getSpatialReport()` 数値検証 → 赤ペン反映 → `Export .GLB` & Blender 最終確認
- **`/evolve-workflow`**: 直近セッションのつまずき・赤ペン指摘を分析し、`lessons-learned.md`・`helpers.js`・`presets/`・`SKILL.md` を継続的に改善

---

## クイックスタート

### 1. Webモデラー起動
```powershell
cd web
npm install
npm run dev
```

ブラウザで以下を開きます：
- 通常表示: `http://127.0.0.1:5173/`
- 4面図・カラーID・BBox: `http://127.0.0.1:5173/?view=quad&colorId=1&bbox=1`
- 9面ターンテーブル・Toon: `http://127.0.0.1:5173/?view=sheet&shading=toon&grid=0`

### 2. Blender アドオン導入（GUI）
1. Blender の「編集 → プリファレンス → アドオン → ディスクからインストール...」で `blender_addon/ai_modeler_bridge.py` を選択して有効化。
2. 3D ビューポート右側の N パネル → **`AI Modeler`** タブを開き、`exports/model.glb` を指定して **「Import & Auto-Finish」**（または **「Live Watch」** ON）。

### 3. CLI で最終レンダリング確認
```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/model.glb --output exports/render.png --style auto --samples 32
```

---

## ライセンス

個人・チーム開発向けのワークスペーステンプレートです。必要に応じて `LICENSE` ファイルを追加してください。
