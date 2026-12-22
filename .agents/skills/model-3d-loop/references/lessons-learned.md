# Lessons Learned（失敗・改善ログ蓄積ファイル）

制作セッション中に発生した失敗、赤ペン修正された点、数値診断で見つかった問題と解決策を簡潔に蓄積します。次回の `/model-3d-loop` 開始時に必ず参照してください。

---

## 記入テンプレート

```markdown
### [YYYY-MM-DD] <対象モデル名> — <要約>
- **カテゴリ**: 座標・接地 / 干渉・比率 / トポロジ・UV / テクスチャ / Blender連携
- **現象**: 何が起きたか（具体的な数値や見え方）
- **原因**: なぜ起きたか
- **再発防止策**: 次回から守るルール・ヘルパーの使い方
```

---

## 座標・接地

### [初期規約] 床面接地とアンカー設定
- **カテゴリ**: 座標・接地
- **現象**: `position.y` を中心基準で置くとモデル全体が床面 `Y = 0` から浮く・沈む。
- **原因**: Three.js 標準ジオメトリの原点が中心にあるため。
- **再発防止策**: `helpers.js` の既定値 `anchor: 'bottom'` を活用し、上に積むパーツは `H.placeOn(mesh, target, offsetY)` を使う。

### [2026-12-22] StudioShowcaseModel — 回転パーツの床面沈み込みとグループ別接地検証
- **カテゴリ**: 座標・接地
- **現象**: 斜めに傾けた椅子脚などの回転パーツで底面エッジが床下（`Y < 0`）へ数mm沈み、自動スナップ補正があると誤魔化されてしまう。
- **原因**: 回転適用前の `anchor: 'bottom'` だけでは回転後の最下点 `minY` が下がるため。
- **再発防止策**: 回転を掛けた接地パーツは `H.mirrorX()` の前に `H.groundTo(obj, 0)` を呼び、全体自動補正は使わず `getSpatialReport().groupGroundOffsets` で各トップレベルグループの `minY` を個別検証する。

## 干渉・比率

### [初期規約] 意図的な接合と意図しない干渉の切り分け
- **カテゴリ**: 干渉・比率
- **現象**: キャラの髪と頭・首と胴体など意図的に差し込む部位が `getSpatialReport()` の干渉ペアに大量出現する。
- **原因**: ワールド `Box3` 交差判定は全メッシュをフラットに比較するため。
- **再発防止策**: キャラ頭髪グループなど内部重なりが仕様の集合には `userData.spatial = { ignoreInternalOverlap: true }` を付ける。別オブジェクト同士（椅子と床・椅子とキャラなど）は必ず干渉 0 件を維持する。

## トポロジ・UV・髪・衣装

### [初期規約] `H.mirrorX` の法線・巻き順保護
- **カテゴリ**: トポロジ・UV
- **現象**: `scale.x = -1` を使うと背面カリングや Blender トゥーン輪郭線（Solidify）で法線が破綻する。
- **原因**: 負スケールはワールド変換の行列式を負にし、面の表裏が反転するため。
- **再発防止策**: 左右反転は必ず `H.mirrorX()` を使い、ジオメトリ頂点X・法線Xと三角形インデックス巻き順 `[a, b, c] → [a, c, b]` を反転させる。

### [初期規約] 髪束・リボンのねじれ防止
- **カテゴリ**: トポロジ・UV
- **現象**: `computeFrenetFrames` を使うとS字カーブの変曲点で髪束やリボンが180°反転する。
- **原因**: Frenet フレームは曲率方向が反転する点で法線が急変するため。
- **再発防止策**: `H.sweepRibbon` / `H.hairStrand` では Parallel Transport（平行移動フレーム）を使用して滑らかな断面姿勢を維持する。

### [2026-12-22] StudioShowcaseModel — 円周シームの縦線と法線巻き順の即時検知
- **カテゴリ**: トポロジ・UV
- **現象**: `H.loft` / `H.sweepRibbon` の円周シーム（`j=0` と `j=radialSegments`）にシェーディングの縦線が出る。また巻き順が逆だと Toon アウトラインで黒潰れする。
- **原因**: UVシーム両端の頂点が分離しており法線が平均化されないため。また `BackSide` 押し出しが前面を覆ってしまうため。
- **再発防止策**: `computeVertexNormals()` 直後に `smoothSeamNormals()` を適用し、`H.mirrorX()` は既存の平滑法線を保持する。新規ジオメトリは必ず `?view=sheet&shading=toon` で表裏・黒潰れを確認する。

### [2026-12-22] AnimeMascot — 後頭部キャップによる顔面の遮蔽
- **カテゴリ**: トポロジ・UV
- **現象**: 正面（`+Z`）から `CanvasTexture` で描いた瞳・眉・口がまったく見えず無地の色になる。
- **原因**: 後頭部用 `hairCap` の半径・位置が大きく、前面が `MascotHead` の顔面を覆い隠していたため。
- **再発防止策**: 後頭部キャップは `-Z` 寄りに配置し、頭頂部カバーと役割を分けて顔面（`+Z`）を遮らないことを `FRONT (0°)` と `FOCUS (MascotHead)` で確認する。

## テクスチャ・マテリアル

### [初期規約] `H.loft` の正面UV合わせ
- **カテゴリ**: テクスチャ
- **現象**: `CanvasTexture` で描いた顔テクスチャが横や後ろを向く。
- **原因**: 円周パラメトリック角度 `theta = 0` が `+X` や `-Z` を向く実装になりやすいため。
- **再発防止策**: `H.loft` では `u = 0.5` が正面 **`+Z`** に来るように角度オフセット `angle = (u - 0.5) * Math.PI * 2`、`x = sin(angle) * rx`, `z = cos(angle) * rz` で統一する。

### [2026-12-22] AnimeMascot — 前髪の落ち影による顔の暗化防止
- **カテゴリ**: テクスチャ
- **現象**: アニメ調キャラの右頬〜目元に前髪やサイド髪の暗い落ち影がかかり表情が濁る。
- **原因**: 頭部メッシュの `receiveShadow` が既定 `true` のままだったため。
- **再発防止策**: アニメ調の頭部メッシュ（`presets/simple_head.js`）には `receiveShadow: false` を設定し、明るく均一なセルルックの顔を維持する。

## Blender連携・トゥーン

### [初期規約] glTF `extras` と一時状態の分離
- **カテゴリ**: Blender連携
- **現象**: `mesh.userData` に元マテリアルを退避したまま `GLTFExporter` を呼ぶとシリアライズエラーや巨大JSON破損が発生する。
- **原因**: `GLTFExporter` は `userData` を JSON として出力するため。
- **再発防止策**: 一時マテリアル・元マテリアル退避には必ずモジュール内 `WeakMap` を使い、`userData` には純粋なJSON値のみ保持する。

### [初期規約] Blender 4.2〜5.x 互換API
- **カテゴリ**: Blender連携
- **現象**: Blender 5.0+ で `'BLENDER_EEVEE_NEXT'` が無効、`Material.use_nodes` が非推奨警告を出す。
- **原因**: Blender 5.x 系でのエンジン識別子・ノードツリーAPI整理。
- **再発防止策**: `ai_modeler_bridge.py` の `set_eevee_engine()`（`'BLENDER_EEVEE'` / `'BLENDER_EEVEE_NEXT'` フォールバック）および `ensure_node_tree()` を必ず使用する。

### [2026-12-22] ModernChair — `RoundedBoxGeometry` への `SUBSURF` による縞・しわ
- **カテゴリ**: Blender連携
- **現象**: Blender 5.2 CLI レンダリングで `ChairCushion`（`RoundedBoxGeometry`）の上面・側面に縞やしわが発生する。
- **原因**: 既に角丸分割済みの非インデックス形状に `category: 'organic'`（`SUBSURF`）を掛け、分離頂点のまま細分化されたため。
- **再発防止策**: `RoundedBoxGeometry` には `category: 'raw'`（または低ベベル `hard_surface`）を指定し、`ai_modeler_bridge.py` の `import_scene.gltf` では `merge_vertices=True` を有効化する。
