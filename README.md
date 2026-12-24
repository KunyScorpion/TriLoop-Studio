# TriLoop Studio

**Three.js × Antigravity 2.0 × Blender（4.2〜5.x）統合3Dモデリング・赤ペン添削・自動仕上げパイプライン**

家具・建築・メカ・小物から2次元アニメ調キャラクターまで、**「コード修正 → 視覚＆数値検証 → 赤ペン添削 → Blender自動仕上げ → ノウハウのSKILL還元」**の3軸循環ループを高速かつ継続的に進化させるための開発環境＆ワークフロー基盤です。

---

## スクリーンショット

### 1. Webモデラー（`western_salon` 夜景 `nightMode`・並列比較 `compare`・空間診断HUD）
![TriLoop Studio Webモデラー western_salon 並列比較夜景](docs/images/web-western-salon-compare.png)

### 2. Blender 5.2.6 LTS Cycles（OptiX GPU）自動仕上げ＆室内夜景レンダリング（`main`）
![TriLoop Studio Blender Cycles 夜景レンダリング main](docs/images/blender-western-salon-main.png)

### 3. Blender 5.2.6 LTS Cycles（OptiX GPU）自動仕上げ＆室内夜景レンダリング（`diagonal`）
![TriLoop Studio Blender Cycles 夜景レンダリング diagonal](docs/images/blender-western-salon-diagonal.png)

> デフォルトシーン **`western_salon`（洋館の夜の応接サロン）**: Web 側で **接地ズレ `0.0mm`・干渉 `0 件`・総メッシュ数 `1,117`・`nightMode` 調光（環境光 & スタジオライト自動制御）** を達成し、`POST /api/save-glb` で出力した `exports/western_salon/model.glb` を Blender 5.2.6 LTS Cycles（OptiX GPU・`1600×900`・`128 samples`・`AgX - Medium High Contrast`・物理ガラス屈折 `IOR 1.56`）で自動仕上げ・レンダリングしました。

---

## システム構成

```mermaid
flowchart LR
  A["シーン定義 (web/src/scenes/western_salon/)"] -->|状態保持 HMR| B["Three.js Webモデラー (single / quad / sheet / compare)"]
  B -->|視覚検証・数値診断| C["Antigravity 2.0 (window.__MODELER__)"]
  B -->|赤ペン添削 PNG| C
  C -->|ピンポイント修正| A
  B -->|POST /api/save-glb| D["exports/<sceneId>/model.glb (+ latest.glb)"]
  D -->|Live Watch / CLI| E["Blender 4.2〜5.x (ai_modeler_bridge.py / cli_render.py)"]
  E -->|Cycles GPU / EEVEE 自動仕上げ| F["exports/<sceneId>/render_*.png"]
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
| `docs/images/` | README 用スクリーンショット（`web-western-salon-compare.png`, `blender-western-salon-main.png`, `blender-western-salon-diagonal.png`） |
| `web/` | Three.js + Vite 軽量3Dモデラー＆赤ペン添削アプリ |
| `web/vite.config.js` | 開発サーバー設定＆ `POST /api/save-glb` / `/api/refs` / `/api/resolve-ref` ミドルウェア |
| `web/src/helpers.js` | ハードサーフェス・有機物・キャラ・結合軽量化・Canvas テクスチャ生成ヘルパー群 |
| `web/src/viewport.js` | `single` / `quad` / `sheet` / `compare` マルチビュー＆室内カメラプリセット制御 |
| `web/src/debug.js` | `WeakMap` 退避による PBR / Toon 切替、`nightMode` 環境光・露出制御、背面法輪郭線、空間診断 |
| `web/src/overlay.js` | 参照画像オニオンスキン＆赤ペン添削オーバーレイ・合成 PNG 保存／コピー |
| `web/src/exporter.js` | 元 PBR・テクスチャ復元付き `.GLB` エクスポート（直接保存＋DLフォールバック） |
| `web/src/presets/` | 再利用可能なプリセット（`simple_head.js`, `sculpted_anime_head.js`, `modern_chair.js`, `classic_interior_parts.js`, `botanical_parts.js`） |
| `web/src/scenes/registry.js` | シーン自動検出レジストリ（既定シーン: **`western_salon`**） |
| `web/src/scenes/western_salon/` | デフォルトシーン `western_salon`（`layout.json`, `index.js`, `parts/*.js`） |
| `web/public/refs/western_salon/` | `western_salon` 用の参照画像（`?scene=western_salon&view=compare&ref=<name>` 用） |
| `blender_addon/ai_modeler_bridge.py` | Blender 4.2〜5.x 用単一ファイルアドオン（OptiX GPU・Live Watch・自動仕上げ） |
| `blender_addon/cli_render.py` | Blender バックグラウンド CLI 自動仕上げ＆レンダラー（室内夜景プリセット対応） |
| `exports/` | `.glb` / レンダリング画像出力先（`.gitkeep` 以外は Git 管理外） |

> **Git 管理ポリシー（`.gitignore`）**: リポジトリにはデフォルトシーン **`western_salon`**（`web/src/scenes/western_salon/` および `web/public/refs/western_salon/`）と共通ツール基盤のみを収録します。他の制作物（`web/src/scenes/<他作品>/`、`web/public/refs/<他作品>/`、`references/<他作品>/`、`exports/<他作品>/`）はローカルで自由に制作でき、Git / GitHub からは自動除外されます。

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
| `subdiv` | `number` (整数) | `organic` の `SUBSURF` レベル（`0` 指定時は細分化スキップ） |
| `outlineWidth` | `number` (m) | トゥーン輪郭線（背面法 / 反転法線 `SOLIDIFY`）の太さ |

> **制約**: `GLTFExporter` は `userData` を JSON として出力するため、`THREE.Material`・`THREE.Texture`・DOM 要素・関数などの非 JSON オブジェクトを `userData` へ入れてはいけません。一時退避は `WeakMap` を使用します。

---

## 仕様詳細

### Part A: Webモデラーアプリ（`web/`）

#### 1. 4種類のビューモード＆Auto-Fit
`renderer.setScissor` / `setViewport` による 1 画面マルチビュー表示と HTML ラベルオーバーレイを実装しています。`Quad` / `Sheet` / `Compare` へ切り替えると `Inspector`（`lil-gui`）が自動で折りたたまれます。

- **`single`**: 自由視点（`PerspectiveCamera` + `OrbitControls`）
- **`quad`**: 2×2 同時表示（左上 `PERSP` / 右上 `TOP (+Y)` / 左下 `FRONT (+Z)` / 右下 `RIGHT (+X)`）
- **`sheet`**: 3×3 ターンテーブルシート（`FRONT (0°)` / `FRONT-R (45°)` / `RIGHT (90°)` / `BACK-R (135°)` / `BACK (180°)` / `LEFT (-90°)` / `HIGH ANGLE (俯瞰)` / `LOW ANGLE (煽り)` / `FOCUS ZOOM`）
- **`compare`**: 参照画像と 3D モデルの左右並列比較（`front` / `side` / `back` / `top` / `3/4`、シーン固有 `cameraPresets`、フォーカス拡大切替）

#### 2. シェーディング二刀流（`pbr` / `toon`）・`nightMode` 調光・AI視覚＆数値デバッグ
- **`pbr`**: `RoomEnvironment`（PMREM）＋ 3 点ライト＋ `ACESFilmicToneMapping`
- **`nightMode`（`defaultParams.nightMode` 連動）**: `main.js` の `syncSceneLighting()` と `debug.js` の `setNightMode()` が連動し、固定スタジオライトを青灰色低輝度へ落とし、`environmentIntensity = 0.08`・`toneMappingExposure = 0.72` で暖色キャンドル＆ランプの光輪を際立たせます（`toon` / `colorId` 表示時は自動で通常輝度へ復元）
- **`toon`**: 元色・Canvas テクスチャを保持した 3 段階 `MeshToonMaterial` ＋ 独立 `outlineGroup` の背面法アウトライン（`material: 'glass'` や `outlineWidth: 0` は自動除外）
- **AI 視覚デバッグ**: 床グリッド（1m 主線＋10cm 補助線）＆XYZ軸 / バウンディングボックス＆寸法 HUD / 黄金角 HSL カラー ID 表示 / シアンワイヤーフレーム重ね描き
- **空間診断 HUD**: 寸法（m / cm）・全体接地ズレ `minY`・トップレベル別 `groupGroundOffsets`・メッシュ数・干渉ペア一覧（`userData.spatial.ignoreInternalOverlap` / `allowOverlap` による意図的接合除外に対応）

#### 3. 参照画像オニオンスキン＆赤ペン添削オーバーレイ
- UI の **「参照画像」** ボタンまたはドラッグ＆ドロップで三面図・立ち絵を読み込み、`lil-gui` で表示・配置層（前面/背面）・対象ペイン・不透明度・拡大率・XY オフセットを調整可能
- **「赤ペン」** モードでカメラ操作をロックし、赤ペン（修正）・青ペン（補足）・テキストスタンプ・太さ切替・Undo・全消去を描画可能
- **「PNG」 / 「コピー」**: 背景＋参照画像＋3D キャンバス＋ペイン枠ラベル＋赤ペン描画を 1 枚に合成してダウンロードまたはクリップボードへコピー

#### 4. URLクエリ＆グローバル検証 API（`window.__MODELER__`）

| URLクエリ | 値 | 説明 |
| --- | --- | --- |
| `scene` | シーンID（既定: `western_salon`） | 表示するシーンを指定 |
| `view` | `single` \| `quad` \| `sheet` \| `compare` | 初期ビューモード |
| `shading` | `pbr` \| `toon` | 初期シェーディング |
| `ref` / `angle` | 参照画像名 / 角度・プリセット名 | `compare` モードの参照画像・視点指定 |
| `grid` / `bbox` / `colorId` / `wireframe` | `0` \| `1` | AI 視覚デバッグトグル |
| `focus` | パーツ名 / グループ名 | `FOCUS ZOOM`・`compare` 対象オブジェクト |
| `nightMode` / `hideCeiling` / `cutawaySouthWall` | `0` \| `1` | シーンパラメータ（`western_salon`） |

```js
window.__MODELER__.setScene('western_salon');
window.__MODELER__.setView('single' | 'quad' | 'sheet' | 'compare');
window.__MODELER__.setShading('pbr' | 'toon');
window.__MODELER__.setDebug({ colorId, wireframe, grid, bbox });
window.__MODELER__.setCompare({ ref: 'diagonal', angle: 'diagonal', focus: null });
window.__MODELER__.fitCamera();
window.__MODELER__.getSpatialReport(); // 寸法・groundOffset・groupGroundOffsets・パーツ一覧・干渉ペアJSON
window.__MODELER__.exportGLB('model.glb');
```

#### 5. ヘルパー群（`web/src/helpers.js`）＆プリセット（`web/src/presets/`）
- **ハードサーフェス・建築**: `H.group`, `H.box`, `H.roundedBox`, `H.cylinder`, `H.sphere`, `H.extrude`, `H.flatExtrude`, `H.normalizeShapeUV`, `H.lathe`, `H.placeOn`, `H.groundTo`, `H.woodPlankTexture`
- **結合軽量化**: `H.bakeGeometry`（transform 焼き込み＋一時リソース破棄）, `H.mergeGeometries`（属性統一・非インデックス安全結合）
- **有機物・キャラ・クリーン Quad トポロジ**:
  - `H.mirrorX(obj, options)` : 負スケールを使わず頂点 X・法線 X・巻き順を反転（平滑法線保持）
  - `H.sweepRibbon(opts)` / `H.hairStrand(opts)` / `H.scalpHairStrand(opts)` : ねじれの無い髪束・リボン生成
  - `H.orientedTube(opts)` : 明示的 up ベクトル付き S 字カーブチューブ（猫脚・燭台アーム・角・尻尾用）
  - `H.loft(opts)` : 断面ループの滑らかな補間（`u = 0.5` が正面 `+Z`、シーム法線平滑化済み）
- **テクスチャ生成**: `H.canvasTexture(drawFn, { width, height, name })`, `H.hairGradientTexture`
- **再利用プリセット**: `classic_interior_parts.js`（手すり・親柱・猫脚・壁モールディング・貝殻彫刻）、`botanical_parts.js`（閉曲面リーフ・4層丸弁ガーデンローズ・5弁小花・多面体クリスタルドロップ）、`sculpted_anime_head.js`、`simple_head.js`、`modern_chair.js`

#### 6. ローカル直接保存 `.GLB`（Blender Live Watch 直結）
- **「Export .GLB」** クリック時は元 PBR マテリアル＆Canvas テクスチャを復元し、Vite 開発サーバーの **`POST /api/save-glb?scene=<sceneId>&name=model.glb`** を経由して一時ファイル経由のアトミック置換で `exports/<sceneId>/model.glb` と `exports/latest.glb` を直接更新します（静的ビルド等で失敗した場合のみブラウザダウンロードへフォールバック）。
- シーン定義や `parts/*.js` 保存時はカスタム HMR によりカメラ・UI・参照画像・赤ペン状態を維持したまま旧リソースを `dispose()` して差し替えます。

---

### Part B: Blender 連携アドオン（`blender_addon/ai_modeler_bridge.py`）

Blender 4.2〜5.x 対応の単一ファイルアドオンです（`BLENDER_EEVEE` / `BLENDER_EEVEE_NEXT` 自動切替、`Material.use_nodes` 非推奨回避済み）。

- **Nパネル（3Dビューポート → `AI Modeler` タブ）**:
  - GLB ファイルパス指定（既定 `//exports/latest.glb`）/ **Import & Auto-Finish** / **Live Watch（1秒間隔自動同期）** / **Setup Studio & Auto-Fit Camera**
  - スタイル上書き（`Auto` / `Force PBR` / `Force Anime Toon`）、トゥーン時エンジン（`EEVEE` / `CYCLES`）、`Keep Existing Lights/Camera`、`Auto-Apply Modifiers`
- **Cycles GPU 自動有効化**: `OPTIX → CUDA → HIP → ONEAPI` の順で GPU デバイスを自動有効化（失敗時のみ CPU フォールバック）
- **メタデータ駆動の自動仕上げ**:
  - `merge_vertices=True` で glTF インポート後に回転・スケールを安全適用
  - カテゴリ別モディファイア: `hard_surface`（`BEVEL` + `WEIGHTED_NORMAL`）、`organic`（`subdiv > 0` 時のみ `SUBSURF`）、`terrain`（`SUBSURF` + `DISPLACE`）、`raw`（無加工）
  - **テクスチャ＆意図カラー保護**: 既存 `TEX_IMAGE` ノード・`material == 'custom'`・既定灰色以外の glTF `Base Color` を上書き保護し、`material == 'glass'` には Cycles 物理ガラス設定（`IOR 1.56`, `Transmission Weight 0.95`）を適用
  - **Anime Toon 輪郭線**: 背面カリング＋Cycles 互換 `Geometry(Backfacing)` 透過付き濃茶黒マテリアル＋反転法線 `SOLIDIFY` モディファイアを自動付与

---

### Part C: CLI 自動仕上げ＆レンダラー（`blender_addon/cli_render.py`）

```powershell
# 汎用レンダリング例
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/western_salon/model.glb --output exports/western_salon/render.png --style auto --samples 64

# 室内夜景（layout.json カメラプリセット＋Cycles GPU＋AgX）
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/western_salon/model.glb --output exports/western_salon/render_main_night.png --style pbr --engine cycles --samples 128 --width 1600 --height 900 --layout web/src/scenes/western_salon/layout.json --camera-preset main --interior-night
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
| `--layout` | `""` | シーン `layout.json` パス |
| `--camera-preset` | `""` | `layout.json` の `cameraPresets` 名（Three.js Y-up → Blender Z-up 自動変換） |
| `--interior-night` | `False` | 外部スタジオ照明撤去＋`layout.json` ベースの物理暖色夜景ライト＋`AgX` |
| `--exposure` | 夜景 `-0.35` / 通常 `0.0` | カラーマネジメント露出値 |

---

### Part D: 育つワークフロー基盤（`.agents/skills/`）

- **`/model-3d-loop`**: 教訓・プリセット確認 → 参照画像切り出し＆並列比較 → 段階的モデリング → `/browser` 目視＆ `getSpatialReport()` 数値検証 → 赤ペン反映 → `Export .GLB` & Blender 最終確認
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
- 夜景比較（`western_salon`）: `http://127.0.0.1:5173/?scene=western_salon&view=compare&ref=main&angle=main&nightMode=1&hideCeiling=0`
- 4面図・カラーID・BBox: `http://127.0.0.1:5173/?scene=western_salon&view=quad&colorId=1&bbox=1`
- 9面ターンテーブル・Toon: `http://127.0.0.1:5173/?scene=western_salon&view=sheet&shading=toon&grid=0`

### 2. Blender アドオン導入（GUI）
1. Blender の「編集 → プリファレンス → アドオン → ディスクからインストール...」で `blender_addon/ai_modeler_bridge.py` を選択して有効化。
2. 3D ビューポート右側の N パネル → **`AI Modeler`** タブを開き、`exports/latest.glb` を指定して **「Import & Auto-Finish」**（または **「Live Watch」** ON）。

### 3. CLI で最終夜景レンダリング
```powershell
& "C:\Program Files\Blender Foundation\Blender 5.2\blender.exe" --background --python blender_addon/cli_render.py -- --input exports/western_salon/model.glb --output exports/western_salon/render_main_night.png --style pbr --engine cycles --samples 128 --width 1600 --height 900 --layout web/src/scenes/western_salon/layout.json --camera-preset main --interior-night
```

---

## ライセンス

個人・チーム開発向けのワークスペーステンプレートです。必要に応じて `LICENSE` ファイルを追加してください。
