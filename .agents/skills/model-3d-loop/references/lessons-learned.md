# Lessons Learned（失敗・改善ログ蓄積ファイル）

制作セッション中に発生した失敗、赤ペン修正された点、数値診断で見つかった問題と解決策を簡潔に蓄積します。次回の `/model-3d-loop` 開始時に必ず参照してください。

---

## 記入テンプレート

```markdown
### [YYYY-MM-DD] <対象モデル名> — <要約>
- **カテゴリ**: 座標・接地 / 干渉・比率 / トポロジ・UV / テクスチャ / Blender連携 / 検証・設計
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

### [2026-12-23] WesternSalon — 回転パーツへの既定 `anchor: 'bottom'` による大幅オフセットズレ
- **カテゴリ**: 座標・接地
- **現象**: `H.extrude`（楕円テーブル天板・幕板）や `H.cylinder`（ソファ肘掛けロール・暖炉薪・時計文字盤）へ `rotation: [±Math.PI/2, 0, 0]` を指定したところ、天板が `+Z` へ `+0.48m` ずれて花瓶が宙に浮き、肘掛けロールが前方へ飛び出した。
- **原因**: `finalizeMesh()` がローカル空間で `anchor: 'bottom'`（`minY → 0` 移動）を適用した後に `mesh.rotation` を掛けるため、ローカル `+Y` の半分（`h/2` や `rz`）がそのままワールド `±Z` / `±X` ズレへ変換されるため。
- **再発防止策**: X/Z 軸回転を伴う `H.cylinder` / `H.box` / `H.extrude` / `H.roundedBox` には必ず `anchor: 'center'` を明示し、水平に寝かせる押し出し形状は `H.flatExtrude()` を使用する。

### [2026-12-24] WesternSalon (Lighting/Decor) — 非ゼロ Y 座標直指定の `H.lathe` / `H.extrude` への `anchor: 'raw'` 必須
- **カテゴリ**: 座標・接地
- **現象**: 天井メダリオン（ローカル `Y = 1.985..2.05`）に `anchor` を省略した結果、既定 `anchor: 'bottom'` でローカル `Y = 0`（シャンデリア最下端）へ落下し `Toon` で黒潰れ円盤が発生した。
- **原因**: 頂点座標を直接高い位置に書いても、`finalizeMesh()` が既定で `minY → 0` へ平行移動するため。
- **再発防止策**: グループ内の非ゼロ高さへ頂点座標を直接記述する `H.lathe` / `H.extrude` には必ず `anchor: 'raw'` を明示する。

## 干渉・比率

### [初期規約] 意図的な接合と意図しない干渉の切り分け
- **カテゴリ**: 干渉・比率
- **現象**: キャラの髪と頭・首と胴体など意図的に差し込む部位が `getSpatialReport()` の干渉ペアに大量出現する。
- **原因**: ワールド `Box3` 交差判定は全メッシュをフラットに比較するため。
- **再発防止策**: キャラ頭髪グループなど内部重なりが仕様の集合には `userData.spatial = { ignoreInternalOverlap: true }` を付ける。別オブジェクト同士（椅子と床・椅子とキャラなど）は必ず干渉 0 件を維持する。

### [2026-12-23] WesternSalon — 丸型家具の `rotY` による `Box3` 膨張と壁・鏡密着小物のめり込み
- **カテゴリ**: 干渉・比率
- **現象**: ①直径 `0.56m` の丸型サイドテーブル2台（中心距離 `0.71m`）に `rotY = 45°/15°` を付けただけで AABB が膨張し `109mm` 干渉として検出された。②壁際コンソール・暖炉・チェスト上の植物や花束が背面の壁・鏡へ `1.8〜54.3mm` めり込み 19 件の干渉が発生した。
- **原因**: `getSpatialReport()` はワールド `Box3` (AABB) 交差判定であり、軸対称家具の斜め回転で外接箱が最大 `√2` 倍になること、および背面鏡（厚約 `0.08m`）を考慮せず `localZ = 0` に小物を置いたため。
- **再発防止策**: 円形・軸対称家具は `rotY = 0` を基本とし、壁・鏡密着家具の上載小物は天板前方（`localZ = +0.08〜+0.10m`）へ寄せる。また建築シーンでは床（厚 `0.002m`, `minY = 0`）・ラグ・薄肉壁モールディングへ `userData.spatial = { allowOverlap: true }` を付与し、全トップレベルグループへ接地要素を含めて `groupGroundOffsets = 0.0mm` と家具間干渉 0 件を両立する。

### [2026-12-24] WesternSalon (Lighting/Decor) — `allowOverlap` のメッシュ直付け仕様と植物の水平専用クランプ
- **カテゴリ**: 干渉・比率
- **現象**: ①`allowOverlap: true` をグループに付けても `debug.js` の干渉判定で無視された。②鉢植えの壁・鏡回避クランプに均等スケール（`scale.multiplyScalar`）を使うと高さ Y まで縮み葉が鉢内へ沈んだ。
- **原因**: `shouldSkipOverlap()` はメッシュ自身の `userData.spatial.allowOverlap` のみを参照すること、および水平半径超過の補正を Y 軸にも掛けていたため。
- **再発防止策**: `allowOverlap: true` は天井メダリオンや壁背面プレートなど該当メッシュ自身へ直接付与する。植物の外径クランプは水平方向（`scale.x/z`, `position.x/z`）のみ行い、`scale.y`・`position.y` を維持する。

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

### [2026-12-23] DragonSantaGirl (Head) — 右手系 `rotation.y` 符号逆転と頭皮法線追従髪リボン
- **カテゴリ**: トポロジ・UV
- **現象**: `+X` 側のエルフ耳に `rotation.y = -0.28` を指定すると前方（`+Z`）へ回り込み、右側面からエッジ越しに細い縦片に見える。また側頭部の髪束が Parallel Transport でねじれやすい。
- **原因**: Three.js 右手系では `+X` 軸を後方（`-Z`）へ振る回転は `rotation.y > 0` であり、符号を逆に指定していたため。
- **再発防止策**: `+X` 側パーツを後方へ振る時は `rotation.y` に正の値（目安 `+0.44〜+0.50`）を指定し、髪束は頭皮中心基準の `H.scalpHairStrand` を使用する。

### [2026-12-23] DragonSantaGirl (Head) — 彫刻頭部の顎先 V 字ピンチ過多と横顔プロファイル
- **カテゴリ**: トポロジ・UV
- **現象**: 7断面楕円 `H.loft` では横顔が平たい壁になり、逆に顎先を強く V 字ピンチ（`x *= 1 - 0.24`）すると正面の口下に暗い三角くさび影が生じる。
- **原因**: 楕円断面には鼻〜人中〜顎の立体起伏がなく、過度な絞り込みが下顎に急峻な折れ面を作るため。
- **再発防止策**: アニメ調キャラでは `web/src/presets/sculpted_anime_head.js`（`28×48` 彫刻頭部・穏やかな小顎U字＋`+0.011m` 上向き鼻）を再利用し、過度な V 字絞りを避ける。

### [2026-12-23] WesternSalon (Furniture) — `ExtrudeGeometry` の実寸メートル UV 歪みと PBR `loft` / `orientedTube` の `style` 既定値
- **カテゴリ**: トポロジ・UV
- **現象**: `H.extrude` で作った波型背もたれや暖炉前枠へ `1024×1024` テクスチャを貼ると、既定 UV がメートル実座標（例: `-1.0..+1.0`）のままになり柄がタイルズレ・拡大破綻する。また `H.loft` / `H.orientedTube` は既定 `blender.style = 'anime_toon'` のため PBR 家具で混在しやすい。
- **原因**: Three.js `ExtrudeGeometry` が BBox 基準 `[0, 1]` UV を生成しないこと、および有機物ヘルパーの既定メタデータがアニメ調であること。
- **再発防止策**: テクスチャを貼る `H.extrude` メッシュへ必ず `H.normalizeShapeUV(mesh, { camberZ })` を適用して `[0, 1]×[0, 1]` へ正規化する（前面膨らみも同時付与可能）。PBR 家具へ `H.loft` / `H.orientedTube` を使う際は `blender.style = 'pbr'` を明示する。

### [2026-12-24] WesternSalon (Lighting/Decor) — 繰り返し細部の結合軽量化・丸弁バラ造形・正立文字盤
- **カテゴリ**: トポロジ・UV
- **現象**: ビーズ鎖・花弁・葉を個別メッシュ化すると総メッシュ数が膨張する。細尖り花弁エンベロープはバラが星形／ユリ状に見え、回転 `H.cylinder` の文字盤は正面 UV が白飛び・ズレを起こしやすい。
- **原因**: 繰り返しパーツの非結合、先端を細く絞り過ぎた花弁式、および円柱キャップ UV への依存。
- **再発防止策**: 繰り返し細部は `H.mergeGeometries` / `H.bakeGeometry` でマテリアル単位結合し総メッシュ数を `< 2,500` に抑える。花束・観葉は `presets/botanical_parts.js`（4層丸弁バラ＋3D閉曲面リーフ）を活用し、時計文字盤等の正立円形面は `+Z` 向き `THREE.CircleGeometry` を本体前面 `+4mm` へ配置する。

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

### [2026-12-23] DragonSantaGirl (Head) — 顔テクスチャの円周・高さ UV アスペクト比歪み（約 2.5:1）
- **カテゴリ**: テクスチャ
- **現象**: Canvas 上で縦長に描いた猫目・縦長瞳孔・`Gao!` の口が、3D頭部では横に押し潰されて扁平に見える。
- **原因**: `H.loft`/彫刻頭部の円周方向 `u`（`~0.62m`）と高さ方向 `v`（`~0.242m`）に約 `2.56:1` の実寸比率差があるため。
- **再発防止策**: 目・瞳孔・口を描画する際は `ctx.translate(cx, cy); ctx.scale(headH / (2 * Math.PI * r), 1.0)`（目安 `UX ≈ 0.39`）の正円座標系で描画し、`2048×2048` で鮮鋭さを確保する。

### [2026-12-23] DragonSantaGirl (Head) — アニメ調の髪・ベースドーム・耳・角への落ち影ノイズ防止
- **カテゴリ**: テクスチャ
- **現象**: `Toon` シェーディングで背面ベースドームに毛束根元の影ブツや、側面の髪に角からの斜め黒筋が浮かぶ。
- **原因**: 頭部本体以外（髪束・ベースドーム・耳・角）の `receiveShadow` が既定 `true` のままだったため。
- **再発防止策**: アニメ調キャラの頭部まわり一式に `receiveShadow: false` を設定し、立体感は `H.hairGradientTexture` と細め輪郭線（`outlineWidth: 0.0014`）で表現する。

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

### [2026-12-23] WesternSalon (Furniture) — 室内 `Toon` 検証時の外壁 `BackSide` アウトライン遮蔽と `CanvasTexture` 保護
- **カテゴリ**: Blender連携
- **現象**: ①室内家具を `compare` の `focus=<家具>&angle=3/4&shading=toon` で拡大確認したところ、カメラが外壁の外（`6〜10m`）へ出て外壁の `BackSide` 黒アウトラインが画面全体を真っ黒に覆った。②壁密着家具の装飾パーツ（`Fireplace_PilasterBaseCap`）が背面壁へ `7.5mm` めり込み干渉2件が出た。
- **原因**: PBR では背面カリングで透過する外壁が、`Toon` 輪郭線（`THREE.BackSide`）では不透明な黒板として描画されるため。また `CanvasTexture` メッシュに `material: 'wood'` 等を残すと Blender 側自動仕上げでテクスチャが上書きされる。
- **再発防止策**: `CanvasTexture` の `map` を貼る全メッシュに `blender.material = 'custom'` を設定する。室内家具の `Toon` 黒潰れ確認は外壁内側の室内カメラプリセット（`diagonal` / `farside` / `main` 等）で行い、壁密着家具の全サブパーツ背面は壁内面から `15〜20mm` 内側へ収める。

### [2026-12-24] WesternSalon (NightMode & Cycles) — Web夜景調光と Blender 5.2 Cycles 室内夜景パイプライン
- **カテゴリ**: Blender連携
- **現象**: ①Web 固定スタジオライト＋`RoomEnvironment` 環境光が室内夜景を白飛びさせた。②Blender 自動仕上げで `PBR_PRESETS` が glTF 意図カラー（金・木・布）を上書きし、`subdiv: 0` の結合花弁へ `SUBSURF` が強制適用され、さらに外部スタジオカメラが閉じた室内壁外へ出た。
- **原因**: スタジオ照明が `nightMode` 非連動だったこと、`apply_pbr_material` が既定色以外の `Base Color` も上書きしていたこと、および `subdiv` 下限チェック漏れ。
- **再発防止策**: Web 夜景は `main.js` の `syncSceneLighting()` と `debug.js` の `setNightMode()`（`environmentIntensity: 0.08`, `exposure: 0.72`、`Toon`/`ColorID` 時は自動復元）で制御する。Blender は `ai_modeler_bridge.py` の `enable_cycles_gpu()`・glTF カラー保護・`subdiv <= 0` 尊重・物理ガラス（`IOR 1.56, Transmission 0.95`）を前提に、`cli_render.py` の `--layout`, `--camera-preset`, `--interior-night`, `--exposure` を使用する。

## 検証・設計・ワークフロー

### [2026-12-23] DragonSantaGirl (Sandra) — 引きの4面図のみでの検証による細部修正の停滞
- **カテゴリ**: 検証・設計
- **現象**: Sandra 制作（sandra01 → sandra02）で引きの4面図（`quad`）・9面シート（`sheet`）中心の確認を続けたところ、顔立ち・髪束の流れ・角の湾曲・翼や尻尾の付け根など細部の差異を見落とし、手直しループが停滞した。
- **原因**: 全身引き表示では細部のシルエット・比率差が潰れて判別しづらく、参照画像と 3D モデルを等倍近くで並べて比較できなかったため。
- **再発防止策**: 参照画像（`web/public/refs/`）がある場合は、必ず `?view=compare&ref=<name>&angle=<front|side|back|3/4>&focus=<PartOrGroup>` または `window.__MODELER__.setCompare({ ref, angle, focus })` で部位別の並列拡大比較を行い、1部位ずつ造形を確定してから次へ進む。

### [2026-12-23] DragonSantaGirl (Head) — 厳格採点付き自律改善ループと UI 検証フォールバック
- **カテゴリ**: 検証・設計
- **現象**: `webview_browser` が `page.evaluate` 非対応のため、`window.__MODELER__` の直接呼び出しやオフスクリーン 2×2 コンタクトシート合成ができなかった。
- **原因**: サンドボックス化されたブラウザ実行環境の制約。
- **再発防止策**: `page.evaluate` 非対応時は `Compare` UI 操作（`front/3/4/side/back` 個別撮影）＋空間診断 HUD 読み取り＋ネットワークリクエスト確認で代替検証する。品質改善は4視点比較で下位2項目を構造リビルドし、`exports/<part>_progress.md` に採点推移を逐次追記する。

### [2026-12-23] DragonSantaGirl (Sandra) — 全身一括ファイルでの微調整限界と部位別分割・構造リビルド
- **カテゴリ**: 検証・設計
- **現象**: `web/src/model.js` 単一ファイル（2,000行超）に全身・全テクスチャ・全ビルダーを集約して数値微調整を重ねた結果（sandra01 → sandra02）、既存トポロジの制約を引きずって抜本改善が進まず、修正箇所の特定・差し替えコストが増大した。
- **原因**: 全身一括ファイルでは特定部位だけを独立して作り直す心理的・技術的コストが高く、構造を直すべき箇所でも小手先の座標・半径調整に留まりやすいため。
- **再発防止策**: キャラクター等の複雑モデルでは、`web/src/model.js` はエントリーポイント（`defaultParams` と `buildModel(params, H)` のみ `export`）に保ちつつ、部位別モジュール（例: `web/src/parts/head.js`, `torso.js`, `hair.js`, `wings.js`, `tail.js`, `textures.js`）へ分割する。拡大比較で構造的な違和感がある部位は数値微調整で粘らず、該当部位モジュール単位で構造リビルドする。

### [2026-12-23] WesternSalon — 背景シーンの `layout.json` 先行設計・`cameraPresets` 配信確認・室内露出＆階段視認性
- **カテゴリ**: 検証・設計
- **現象**: ①複数参照画像（平面・俯瞰・逆アングル・深度図・アイテム表）から `layout.json` を先行確定し 3D 投影＆AABB 事前検証したことで一発で整合した。②起動しっぱなしの Vite 開発サーバーが古い `src/main.js` をキャッシュ配信し、`cameraPresets` ボタンが出ず `FRONT (+Z)` へフォールバックした。③室内比較用 `PointLight` が強すぎて白飛びし、単色階段が `TOP (+Y)` で平坦に見えた。
- **原因**: コアファイル更新後に既存 Vite プロセスを再起動していなかったこと、およびスタジオ環境光＋室内ライトの合算過多。
- **再発防止策**: 建築・背景シーンは `layout.json` 先行設計 → `cameraPresets` 公開 → 4視点 `compare` 検証の順で進める。`cameraPresets` 未表示時は配信中 `src/main.js` を確認して Vite を再起動する。室内比較確認ライトは控えめ（主灯 `5〜6`、補助 `2` 程度）にし、階段踏板には交互濃淡＋段鼻を付けて俯瞰視認性を確保する。

### [2026-12-23] WesternSalon (Furniture) — グリッド参照画像の個別切り出しと Yes/No 厳格チェック駆動リビルド
- **カテゴリ**: 検証・設計
- **現象**: 3×3 グリッド一覧（`item.jpg`）のまま `Compare` 表示すると1アイテムが小さく細部比較精度が落ち、甘い点数評価ではクレストの丸玉突出やロールアーム前後端の段差を見落としやすかった。
- **原因**: 縮小画像比較による解像度不足と定性評価の甘さ。
- **再発防止策**: グリッド参照画像は最初に Pillow 等でキャプション抜き個別画像（`item_<name>.jpg`）へ切り出して目視確認する。自律改善ループでは全完了条件を **Yes / No 厳格判定** し、1回につき下位 1〜2 アイテムを構造リビルドして `exports/<sceneId>/<part>_progress.md` へ逐次記録する。
