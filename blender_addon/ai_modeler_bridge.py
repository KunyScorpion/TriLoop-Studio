bl_info = {
    "name": "AI Modeler Bridge",
    "author": "Antigravity 3D Pipeline",
    "version": (1, 0, 0),
    "blender": (4, 2, 0),
    "location": "View3D > Sidebar > AI Modeler",
    "description": "Webモデラー出力のGLBを自動インポートし、メタデータ駆動でPBR/Anime Toon仕上げとAuto-Fitスタジオ照明を行う",
    "category": "Import-Export",
}

import os
import math
import json
import bpy
from mathutils import Vector

IMPORT_COLLECTION_NAME = "AI_Model_Import"
STUDIO_COLLECTION_NAME = "AI_Studio_Setup"

# オブジェクト名からのフォールバック判定（最長一致優先）
MATERIAL_KEYWORDS = [
    ("dark_metal", "dark_metal"),
    ("darkmetal", "dark_metal"),
    ("steel", "dark_metal"),
    ("iron", "dark_metal"),
    ("frame", "dark_metal"),
    ("metal", "metal"),
    ("chrome", "metal"),
    ("brass", "metal"),
    ("gold", "metal"),
    ("silver", "metal"),
    ("wood", "wood"),
    ("oak", "wood"),
    ("walnut", "wood"),
    ("chair", "wood"),
    ("table", "wood"),
    ("desk", "wood"),
    ("fabric", "fabric"),
    ("cloth", "fabric"),
    ("cushion", "fabric"),
    ("skirt", "fabric"),
    ("dress", "fabric"),
    ("ribbon", "fabric"),
    ("skin", "skin"),
    ("face", "skin"),
    ("hand", "skin"),
    ("neck", "skin"),
    ("leg", "skin"),
    ("hair", "hair"),
    ("bang", "hair"),
    ("eye", "eye"),
    ("ground", "ground"),
    ("floor", "ground"),
    ("terrain", "ground"),
    ("glass", "glass"),
    ("lens", "glass"),
    ("window", "glass"),
    ("plastic", "plastic"),
    ("boot", "plastic"),
]

# PBR Principled BSDF プリセット
PBR_PRESETS = {
    "wood": {"color": (0.45, 0.27, 0.14, 1.0), "roughness": 0.48, "metallic": 0.0, "coat": 0.12},
    "metal": {"color": (0.76, 0.78, 0.82, 1.0), "roughness": 0.25, "metallic": 0.96, "coat": 0.0},
    "dark_metal": {"color": (0.12, 0.13, 0.16, 1.0), "roughness": 0.34, "metallic": 0.92, "coat": 0.0},
    "fabric": {"color": (0.28, 0.42, 0.56, 1.0), "roughness": 0.88, "metallic": 0.0, "sheen": 0.45},
    "skin": {"color": (0.95, 0.76, 0.66, 1.0), "roughness": 0.58, "metallic": 0.0, "sss": 0.22},
    "hair": {"color": (0.26, 0.44, 0.86, 1.0), "roughness": 0.42, "metallic": 0.05, "coat": 0.25},
    "eye": {"color": (0.15, 0.35, 0.8, 1.0), "roughness": 0.08, "metallic": 0.0, "coat": 0.9},
    "ground": {"color": (0.34, 0.35, 0.38, 1.0), "roughness": 0.92, "metallic": 0.0, "coat": 0.0},
    "glass": {"color": (0.88, 0.95, 1.0, 1.0), "roughness": 0.06, "metallic": 0.0, "transmission": 0.92},
    "plastic": {"color": (0.78, 0.8, 0.84, 1.0), "roughness": 0.38, "metallic": 0.0, "coat": 0.18},
}

_watch_state = {
    "last_path": "",
    "last_mtime": 0.0,
}


# ============================================================
# Blender 4.2〜5.x 互換ユーティリティ
# ============================================================
def ensure_node_tree(datablock):
    """Blender 5.2+ の Material.use_nodes 非推奨警告を避けつつノードツリーを返す"""
    nt = getattr(datablock, "node_tree", None)
    if nt is None and hasattr(datablock, "use_nodes"):
        if bpy.app.version < (5, 0, 0) or nt is None:
            try:
                datablock.use_nodes = True
            except Exception:
                pass
        nt = getattr(datablock, "node_tree", None)
    return nt


def set_eevee_engine(scene):
    """Blender 5.0+ ('BLENDER_EEVEE') / 4.2〜4.5 ('BLENDER_EEVEE_NEXT') の両対応"""
    items = {i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items}
    for cand in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        if cand in items:
            scene.render.engine = cand
            return cand
    try:
        scene.render.engine = "BLENDER_EEVEE"
        return "BLENDER_EEVEE"
    except Exception:
        scene.render.engine = "BLENDER_EEVEE_NEXT"
        return "BLENDER_EEVEE_NEXT"


def set_input_safe(node, input_name, value):
    """ソケットが存在する場合のみ安全に値を代入する"""
    if input_name in node.inputs:
        node.inputs[input_name].default_value = value


def set_smooth_shading(mesh_data, smooth=True):
    """Blender 4.2〜5.x 互換のスムーズシェード適用"""
    count = len(mesh_data.polygons)
    if count > 0:
        mesh_data.polygons.foreach_set("use_smooth", [smooth] * count)
        mesh_data.update()


def get_or_create_collection(name, parent=None):
    """指定名のコレクションを取得または作成してシーンへリンク"""
    col = bpy.data.collections.get(name)
    if col is None:
        col = bpy.data.collections.new(name)
    root = parent if parent is not None else bpy.context.scene.collection
    if col.name not in root.children:
        root.children.link(col)
    return col


def clear_collection_objects(col):
    """指定コレクション内のオブジェクトと孤立データのみを安全に削除"""
    for obj in list(col.objects):
        data = obj.data
        bpy.data.objects.remove(obj, do_unlink=True)
        if data is not None and data.users == 0:
            if isinstance(data, bpy.types.Mesh):
                bpy.data.meshes.remove(data)
            elif isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)
            elif isinstance(data, bpy.types.Camera):
                bpy.data.cameras.remove(data)


def move_object_to_collection(obj, target_col):
    for c in list(obj.users_collection):
        c.objects.unlink(obj)
    target_col.objects.link(obj)


# ============================================================
# メタデータ解析
# ============================================================
def _to_plain_dict(val):
    if val is None:
        return {}
    if isinstance(val, dict):
        return {k: v for k, v in val.items()}
    if hasattr(val, "to_dict"):
        try:
            return val.to_dict()
        except Exception:
            pass
    if isinstance(val, str):
        try:
            parsed = json.loads(val)
            return parsed if isinstance(parsed, dict) else {}
        except Exception:
            return {}
    try:
        return dict(val.items())
    except Exception:
        return {}


def infer_material_from_name(name):
    """オブジェクト名の最長一致キーワードでマテリアル種別を推定"""
    lower = (name or "").lower()
    best_len = 0
    best_mat = None
    for kw, mat_key in MATERIAL_KEYWORDS:
        if kw in lower and len(kw) > best_len:
            best_len = len(kw)
            best_mat = mat_key
    return best_mat or "plastic"


def read_blender_metadata(obj):
    """glTF extras 由来のカスタムプロパティ 'blender' を読み取る"""
    raw = None
    for src in (obj, obj.data, obj.parent):
        if src is None:
            continue
        if "blender" in src:
            raw = src["blender"]
            break

    meta = _to_plain_dict(raw)
    inferred_mat = infer_material_from_name(obj.name)

    return {
        "style": str(meta.get("style", "pbr")).lower(),
        "category": str(meta.get("category", "hard_surface")).lower(),
        "material": str(meta.get("material", inferred_mat)).lower(),
        "bevelWidth": float(meta.get("bevelWidth", 0.005)),
        "subdiv": int(meta.get("subdiv", 2)),
        "outlineWidth": float(meta.get("outlineWidth", 0.0)),
    }


def apply_rotation_scale_safe(obj):
    """マルチユーザーメッシュを単一化し、対象オブジェクトだけ回転・スケール適用"""
    if obj.type != "MESH" or obj.data is None:
        return
    if obj.data.users > 1:
        obj.data = obj.data.copy()

    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    try:
        bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)
    except Exception as exc:
        print(f"[AI Modeler] transform_apply スキップ ({obj.name}): {exc}")


# ============================================================
# モディファイア自動付与
# ============================================================
def enable_cycles_gpu(scene):
    """OPTIX → CUDA → HIP → ONEAPI の順で Cycles GPU デバイスを有効化する"""
    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    try:
        prefs = bpy.context.preferences.addons["cycles"].preferences
        for dev_type in ("OPTIX", "CUDA", "HIP", "ONEAPI"):
            try:
                prefs.compute_device_type = dev_type
                prefs.get_devices()
                gpu_devs = [d for d in prefs.devices if d.type == dev_type]
                if not gpu_devs:
                    continue
                for d in prefs.devices:
                    d.use = d.type == dev_type
                scene.cycles.device = "GPU"
                print(f"[AI Modeler] Cycles GPU 有効化: {dev_type} ({[d.name for d in gpu_devs]})")
                return dev_type
            except Exception:
                continue
    except Exception as exc:
        print(f"[AI Modeler] Cycles GPU 初期化スキップ (CPUフォールバック): {exc}")
    return "CPU"


def apply_category_modifiers(obj, meta, auto_apply=False):
    category = meta["category"]
    mesh = obj.data

    if category == "raw":
        return

    if category == "hard_surface":
        set_smooth_shading(mesh, True)
        bevel = obj.modifiers.new(name="AI_Bevel", type="BEVEL")
        bevel.width = max(0.0005, meta["bevelWidth"])
        bevel.segments = 3
        bevel.limit_method = "ANGLE"
        bevel.angle_limit = math.radians(30.0)
        bevel.harden_normals = False

        wn = obj.modifiers.new(name="AI_WeightedNormal", type="WEIGHTED_NORMAL")
        wn.keep_sharp = True

    elif category == "organic":
        set_smooth_shading(mesh, True)
        if meta["subdiv"] > 0:
            levels = max(1, min(3, meta["subdiv"]))
            sub = obj.modifiers.new(name="AI_Subsurf", type="SUBSURF")
            sub.subdivision_type = "CATMULL_CLARK"
            sub.levels = levels
            sub.render_levels = levels

    elif category == "terrain":
        set_smooth_shading(mesh, True)
        sub = obj.modifiers.new(name="AI_Subsurf_Simple", type="SUBSURF")
        sub.subdivision_type = "SIMPLE"
        sub.levels = 4
        sub.render_levels = 4

        tex_name = "AI_TerrainNoise"
        tex = bpy.data.textures.get(tex_name) or bpy.data.textures.new(tex_name, type="CLOUDS")
        tex.noise_scale = 0.35
        tex.noise_depth = 3
        disp = obj.modifiers.new(name="AI_Displace", type="DISPLACE")
        disp.texture = tex
        disp.strength = 0.04
        disp.mid_level = 0.5

    if auto_apply:
        bpy.ops.object.select_all(action="DESELECT")
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        for mod in list(obj.modifiers):
            try:
                bpy.ops.object.modifier_apply(modifier=mod.name)
            except Exception as exc:
                print(f"[AI Modeler] モディファイア適用スキップ ({obj.name}/{mod.name}): {exc}")


# ============================================================
# マテリアル仕上げ＆テクスチャ保護
# ============================================================
def find_base_color_image_node(mat):
    """既存マテリアルから TEX_IMAGE ノードとベースカラー情報を抽出する（絶対に削除しない）"""
    if mat is None:
        return None, (0.8, 0.8, 0.8, 1.0)
    nt = ensure_node_tree(mat)
    if nt is None:
        return None, tuple(getattr(mat, "diffuse_color", (0.8, 0.8, 0.8, 1.0)))

    img_node = None
    base_color = (0.8, 0.8, 0.8, 1.0)

    for node in nt.nodes:
        if node.type == "BSDF_PRINCIPLED":
            inp = node.inputs.get("Base Color")
            if inp is not None:
                if inp.is_linked:
                    src = inp.links[0].from_node
                    if src.type == "TEX_IMAGE" and src.image is not None:
                        img_node = src
                else:
                    base_color = tuple(inp.default_value)
            break

    if img_node is None:
        for node in nt.nodes:
            if node.type == "TEX_IMAGE" and node.image is not None:
                img_node = node
                break

    return img_node, base_color


def _is_default_three_gray(color):
    """Three.js createMaterial の既定色 (#cbd5e1 のリニア相当) かどうか判定"""
    # sRGB #cbd5e1 ≈ (0.796, 0.835, 0.882) → linear ≈ (0.597, 0.665, 0.753)
    r, g, b = color[0], color[1], color[2]
    return abs(r - 0.597) < 0.03 and abs(g - 0.665) < 0.03 and abs(b - 0.753) < 0.03


def apply_pbr_material(mat, mat_key):
    """PBR仕上げ。既存画像テクスチャ・glTF意図カラー・Emissionを保護しつつ質感補助を行う"""
    nt = ensure_node_tree(mat)
    if nt is None:
        return

    img_node, existing_color = find_base_color_image_node(mat)
    has_texture = img_node is not None
    preset = PBR_PRESETS.get(mat_key, PBR_PRESETS["plastic"])

    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    output = next((n for n in nt.nodes if n.type == "OUTPUT_MATERIAL"), None)

    if bsdf is None:
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    if output is None:
        output = nt.nodes.new("ShaderNodeOutputMaterial")

    if not nt.links:
        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])

    if mat_key == "glass":
        # Cycles で美しいクリスタル屈折・透過を出す物理ガラス設定
        set_input_safe(bsdf, "Base Color", (0.94, 0.97, 1.0, 1.0))
        set_input_safe(bsdf, "Metallic", 0.0)
        set_input_safe(bsdf, "Roughness", 0.04)
        set_input_safe(bsdf, "IOR", 1.56)
        set_input_safe(bsdf, "Transmission Weight", 0.95)
        set_input_safe(bsdf, "Alpha", 1.0)
    else:
        # glTF 側の意図的カラー（既定灰色以外）とテクスチャを絶対保護
        if not has_texture and mat_key != "custom" and _is_default_three_gray(existing_color):
            set_input_safe(bsdf, "Base Color", preset["color"])

        if mat_key != "custom":
            if "coat" in preset:
                set_input_safe(bsdf, "Coat Weight", 0.14 if mat_key == "wood" else preset["coat"])
            if "sheen" in preset:
                set_input_safe(bsdf, "Sheen Weight", 0.42 if mat_key == "fabric" else preset["sheen"])
            if "sss" in preset:
                set_input_safe(bsdf, "Subsurface Weight", preset["sss"])
                set_input_safe(bsdf, "Subsurface Scale", 0.015)

    if img_node is not None and "Base Color" in bsdf.inputs and not bsdf.inputs["Base Color"].is_linked:
        nt.links.new(img_node.outputs["Color"], bsdf.inputs["Base Color"])

    if not any(l.to_node == output for l in nt.links):
        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])


def apply_toon_material(mat, use_eevee=True):
    """Anime Toon 仕上げ。既存画像テクスチャノードを絶対に消さず流用する"""
    nt = ensure_node_tree(mat)
    if nt is None:
        return

    img_node, base_color = find_base_color_image_node(mat)
    saved_image = img_node.image if img_node is not None else None

    nt.nodes.clear()
    output = nt.nodes.new("ShaderNodeOutputMaterial")
    output.location = (620, 0)

    # 画像テクスチャを復元（存在すれば必ず維持）
    tex_node = None
    if saved_image is not None:
        tex_node = nt.nodes.new("ShaderNodeTexImage")
        tex_node.image = saved_image
        tex_node.location = (-420, 180)

    if use_eevee:
        diffuse = nt.nodes.new("ShaderNodeBsdfDiffuse")
        diffuse.location = (-420, -120)
        set_input_safe(diffuse, "Color", (1.0, 1.0, 1.0, 1.0))

        s2rgb = nt.nodes.new("ShaderNodeShaderToRGB")
        s2rgb.location = (-200, -120)

        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.location = (0, -120)
        ramp.color_ramp.interpolation = "CONSTANT"
        ramp.color_ramp.elements[0].position = 0.0
        ramp.color_ramp.elements[0].color = (0.58, 0.54, 0.64, 1.0)
        ramp.color_ramp.elements[1].position = 0.36
        ramp.color_ramp.elements[1].color = (1.0, 1.0, 1.0, 1.0)

        mix = nt.nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.blend_type = "MULTIPLY"
        mix.inputs["Factor"].default_value = 1.0
        mix.location = (240, 80)

        if tex_node is not None:
            nt.links.new(tex_node.outputs["Color"], mix.inputs[6])  # A
        else:
            mix.inputs[6].default_value = base_color

        nt.links.new(diffuse.outputs["BSDF"], s2rgb.inputs["Shader"])
        nt.links.new(s2rgb.outputs["Color"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], mix.inputs[7])  # B

        emit = nt.nodes.new("ShaderNodeEmission")
        emit.location = (430, 80)
        emit.inputs["Strength"].default_value = 1.0
        nt.links.new(mix.outputs[2], emit.inputs["Color"])
        nt.links.new(emit.outputs["Emission"], output.inputs["Surface"])
    else:
        # Cycles 互換: フラット寄り Principled + ほのかな自己発光ハイブリッド
        bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
        bsdf.location = (180, 60)
        set_input_safe(bsdf, "Roughness", 0.92)
        set_input_safe(bsdf, "Specular IOR Level", 0.05)
        set_input_safe(bsdf, "Emission Strength", 0.28)
        if tex_node is not None:
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Base Color"])
            nt.links.new(tex_node.outputs["Color"], bsdf.inputs["Emission Color"])
        else:
            set_input_safe(bsdf, "Base Color", base_color)
            set_input_safe(bsdf, "Emission Color", base_color)
        nt.links.new(bsdf.outputs["BSDF"], output.inputs["Surface"])


def get_or_create_outline_material(color=(0.06, 0.04, 0.05, 1.0)):
    """背面カリング＋Cycles互換 Backfacing 透過付きアウトラインマテリアル"""
    mat_name = "AI_Toon_Outline"
    mat = bpy.data.materials.get(mat_name)
    if mat is not None:
        return mat

    mat = bpy.data.materials.new(mat_name)
    if hasattr(mat, "use_backface_culling"):
        mat.use_backface_culling = True
    if hasattr(mat, "use_backface_culling_shadow"):
        mat.use_backface_culling_shadow = True

    nt = ensure_node_tree(mat)
    nt.nodes.clear()

    geom = nt.nodes.new("ShaderNodeNewGeometry")
    geom.location = (-280, 120)

    emit = nt.nodes.new("ShaderNodeEmission")
    emit.location = (-80, -40)
    emit.inputs["Color"].default_value = color
    emit.inputs["Strength"].default_value = 1.0

    transp = nt.nodes.new("ShaderNodeBsdfTransparent")
    transp.location = (-80, 120)

    mix_sh = nt.nodes.new("ShaderNodeMixShader")
    mix_sh.location = (180, 60)

    out = nt.nodes.new("ShaderNodeOutputMaterial")
    out.location = (400, 60)

    # Backfacing == 1 のとき透過、0 のとき線色（反転法線 Solidify 用）
    nt.links.new(geom.outputs["Backfacing"], mix_sh.inputs["Fac"])
    nt.links.new(emit.outputs["Emission"], mix_sh.inputs[1])
    nt.links.new(transp.outputs["BSDF"], mix_sh.inputs[2])
    nt.links.new(mix_sh.outputs["Shader"], out.inputs["Surface"])
    return mat


def attach_toon_outline(obj, width):
    """法線反転 SOLIDIFY モディファイアでアニメ輪郭線を付与"""
    if width <= 0.0 or obj.type != "MESH":
        return
    outline_mat = get_or_create_outline_material()
    slot_idx = None
    for idx, slot in enumerate(obj.material_slots):
        if slot.material == outline_mat:
            slot_idx = idx
            break
    if slot_idx is None:
        obj.data.materials.append(outline_mat)
        slot_idx = len(obj.data.materials) - 1

    solid = obj.modifiers.new(name="AI_Toon_Outline", type="SOLIDIFY")
    solid.thickness = width
    solid.offset = 1.0
    solid.use_flip_normals = True
    solid.use_rim = False
    solid.material_offset = slot_idx


# ============================================================
# Auto-Fit スタジオ照明＆カメラ（AI_Studio_Setup）
# ============================================================
def compute_world_bounds(objects):
    min_v = Vector((float("inf"), float("inf"), float("inf")))
    max_v = Vector((float("-inf"), float("-inf"), float("-inf")))
    has_mesh = False
    for obj in objects:
        if obj.type != "MESH":
            continue
        has_mesh = True
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            min_v.x = min(min_v.x, wc.x)
            min_v.y = min(min_v.y, wc.y)
            min_v.z = min(min_v.z, wc.z)
            max_v.x = max(max_v.x, wc.x)
            max_v.y = max(max_v.y, wc.y)
            max_v.z = max(max_v.z, wc.z)
    if not has_mesh:
        return Vector((0, 0, 0.5)), 0.8, 0.0
    center = (min_v + max_v) * 0.5
    radius = max(0.5, (max_v - min_v).length * 0.5)
    return center, radius, min_v.z


def _point_at(obj, target):
    direction = target - obj.location
    rot_quat = direction.to_track_quat("-Z", "Y")
    obj.rotation_euler = rot_quat.to_euler()


def setup_studio(
    style_mode="auto",
    toon_engine="EEVEE",
    keep_existing=False,
):
    """AI_Model_Import 内のメッシュ群にフィットした床・3点エリアライト・カメラを配置"""
    scene = bpy.context.scene
    import_col = get_or_create_collection(IMPORT_COLLECTION_NAME)
    studio_col = get_or_create_collection(STUDIO_COLLECTION_NAME)

    if keep_existing and any(o.type in ("LIGHT", "CAMERA") for o in studio_col.objects):
        return {"status": "kept"}

    clear_collection_objects(studio_col)
    center, radius, min_z = compute_world_bounds(import_col.objects)

    # レンダーエンジン自動選択
    if style_mode == "toon" and toon_engine.upper() == "EEVEE":
        set_eevee_engine(scene)
    else:
        enable_cycles_gpu(scene)
        scene.cycles.use_denoising = True

    # 背景ワールド
    if scene.world is None:
        scene.world = bpy.data.worlds.new("AI_Studio_World")
    w_nt = ensure_node_tree(scene.world)
    if w_nt is not None:
        bg = next((n for n in w_nt.nodes if n.type == "BACKGROUND"), None)
        if bg:
            bg.inputs[0].default_value = (0.08, 0.1, 0.14, 1.0)
            bg.inputs[1].default_value = 0.65

    # スタジオ床
    floor_mesh = bpy.data.meshes.new("AI_Studio_FloorMesh")
    s = radius * 8.0
    floor_mesh.from_pydata(
        [(-s, -s, min_z), (s, -s, min_z), (s, s, min_z), (-s, s, min_z)],
        [],
        [(0, 1, 2, 3)],
    )
    floor_mesh.update()
    floor_obj = bpy.data.objects.new("AI_Studio_Floor", floor_mesh)
    studio_col.objects.link(floor_obj)

    floor_mat = bpy.data.materials.new("AI_Studio_FloorMat")
    f_nt = ensure_node_tree(floor_mat)
    if f_nt:
        f_bsdf = next((n for n in f_nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
        if f_bsdf:
            set_input_safe(f_bsdf, "Base Color", (0.14, 0.16, 0.2, 1.0))
            set_input_safe(f_bsdf, "Roughness", 0.88)
    floor_obj.data.materials.append(floor_mat)

    # 3点エリアライト（radius^2 に比例したエネルギー）
    dist = radius * 2.8
    base_energy = 28.0 * (radius ** 2)

    light_specs = [
        ("AI_KeyLight", (dist * 0.85, -dist * 0.9, dist * 1.15), base_energy * 2.2, (1.0, 0.97, 0.92), radius * 1.3),
        ("AI_FillLight", (-dist * 1.05, -dist * 0.65, dist * 0.7), base_energy * 0.9, (0.82, 0.9, 1.0), radius * 1.6),
        ("AI_RimLight", (-dist * 0.35, dist * 1.1, dist * 0.95), base_energy * 1.4, (0.95, 0.97, 1.0), radius * 1.1),
    ]
    for name, offset, energy, color, size in light_specs:
        ldata = bpy.data.lights.new(name=name, type="AREA")
        ldata.energy = energy
        ldata.color = color
        ldata.size = size
        lobj = bpy.data.objects.new(name=name, object_data=ldata)
        lobj.location = center + Vector(offset)
        _point_at(lobj, center)
        studio_col.objects.link(lobj)

    # 斜め前カメラ（Blender Z-up では正面は -Y）
    cam_data = bpy.data.cameras.new(name="AI_Studio_Camera")
    cam_data.lens = 50.0
    cam_obj = bpy.data.objects.new(name="AI_Studio_Camera", object_data=cam_data)
    cam_dist = radius * 3.8
    cam_obj.location = center + Vector((cam_dist * 0.42, -cam_dist * 0.92, radius * 0.52))
    _point_at(cam_obj, center)
    studio_col.objects.link(cam_obj)
    scene.camera = cam_obj

    return {"center": tuple(center), "radius": radius}


# ============================================================
# メイン処理: インポート＆メタデータ駆動自動仕上げ
# ============================================================
def import_and_finish(
    filepath,
    style_override="AUTO",
    toon_engine="EEVEE",
    auto_apply_modifiers=False,
    keep_existing_studio=True,
):
    abs_path = os.path.abspath(bpy.path.abspath(filepath))
    if not os.path.isfile(abs_path):
        raise FileNotFoundError(f"GLBファイルが見つかりません: {abs_path}")

    import_col = get_or_create_collection(IMPORT_COLLECTION_NAME)
    clear_collection_objects(import_col)

    before_objs = set(bpy.data.objects)
    # 非インデックス形状（RoundedBoxGeometry等）の重複頂点を結合して品質を安定化
    bpy.ops.import_scene.gltf(filepath=abs_path, merge_vertices=True)
    new_objs = [o for o in bpy.data.objects if o not in before_objs]

    for obj in new_objs:
        move_object_to_collection(obj, import_col)

    use_eevee_for_toon = toon_engine.upper() == "EEVEE"
    has_any_toon = False

    for obj in new_objs:
        if obj.type != "MESH":
            continue

        apply_rotation_scale_safe(obj)
        meta = read_blender_metadata(obj)

        effective_style = meta["style"]
        if style_override == "FORCE_PBR":
            effective_style = "pbr"
        elif style_override == "FORCE_TOON":
            effective_style = "anime_toon"

        apply_category_modifiers(obj, meta, auto_apply=auto_apply_modifiers)

        for slot in obj.material_slots:
            if slot.material is None:
                continue
            if effective_style == "anime_toon":
                has_any_toon = True
                apply_toon_material(slot.material, use_eevee=use_eevee_for_toon)
            else:
                apply_pbr_material(slot.material, meta["material"])

        if effective_style == "anime_toon" and meta["outlineWidth"] > 0.0:
            attach_toon_outline(obj, meta["outlineWidth"])

    # スタジオ未構築または再配置要求時にAuto-Fit
    effective_mode = "toon" if (style_override == "FORCE_TOON" or (style_override == "AUTO" and has_any_toon)) else "pbr"
    setup_studio(
        style_mode=effective_mode,
        toon_engine=toon_engine,
        keep_existing=keep_existing_studio,
    )

    _watch_state["last_path"] = abs_path
    _watch_state["last_mtime"] = os.path.getmtime(abs_path)
    return {
        "imported": len(new_objs),
        "style": effective_mode,
        "path": abs_path,
    }


# ============================================================
# Live Watch タイマー（1秒間隔自動同期）
# ============================================================
def _live_watch_tick():
    scene = bpy.context.scene
    props = getattr(scene, "ai_modeler_props", None)
    if props is None or not props.live_watch:
        return None  # タイマー停止

    path = bpy.path.abspath(props.glb_path)
    if path and os.path.isfile(path):
        mtime = os.path.getmtime(path)
        if path != _watch_state["last_path"] or mtime > _watch_state["last_mtime"]:
            try:
                import_and_finish(
                    path,
                    style_override=props.style_override,
                    toon_engine=props.toon_engine,
                    auto_apply_modifiers=props.auto_apply_modifiers,
                    keep_existing_studio=props.keep_existing_studio,
                )
            except Exception as exc:
                print(f"[AI Modeler Live Watch] 更新失敗: {exc}")
    return 1.0


def _on_live_watch_toggle(self, context):
    if self.live_watch:
        if not bpy.app.timers.is_registered(_live_watch_tick):
            bpy.app.timers.register(_live_watch_tick, first_interval=1.0)
    else:
        if bpy.app.timers.is_registered(_live_watch_tick):
            bpy.app.timers.unregister(_live_watch_tick)


# ============================================================
# プロパティ・オペレーター・NパネルUI
# ============================================================
class AIModelerProps(bpy.types.PropertyGroup):
    glb_path: bpy.props.StringProperty(
        name="GLBファイル",
        subtype="FILE_PATH",
        default="//exports/latest.glb",
    )
    style_override: bpy.props.EnumProperty(
        name="スタイル上書き",
        items=[
            ("AUTO", "Auto (From Metadata)", "GLBメタデータに従って自動判定"),
            ("FORCE_PBR", "Force PBR", "全パーツをPBR仕上げに強制"),
            ("FORCE_TOON", "Force Anime Toon", "全パーツをアニメ調トゥーン仕上げに強制"),
        ],
        default="AUTO",
    )
    toon_engine: bpy.props.EnumProperty(
        name="トゥーン時エンジン",
        items=[
            ("EEVEE", "EEVEE (Shader to RGB)", "EEVEEのShader to RGBセルルックを使用"),
            ("CYCLES", "CYCLES (Hybrid)", "Cycles互換のフラットハイブリッドを使用"),
        ],
        default="EEVEE",
    )
    keep_existing_studio: bpy.props.BoolProperty(
        name="Keep Existing Lights/Camera",
        default=True,
        description="再インポート時に手動調整したライト・カメラを保持する",
    )
    auto_apply_modifiers: bpy.props.BoolProperty(
        name="Auto-Apply Modifiers",
        default=False,
        description="付与したモディファイアを自動で適用する",
    )
    live_watch: bpy.props.BoolProperty(
        name="Live Watch（1秒間隔自動同期）",
        default=False,
        update=_on_live_watch_toggle,
    )


class AIMODELER_OT_import_finish(bpy.types.Operator):
    bl_idname = "ai_modeler.import_finish"
    bl_label = "Import & Auto-Finish"
    bl_description = "GLBを読み込み、メタデータ駆動の自動仕上げを実行"

    def execute(self, context):
        props = context.scene.ai_modeler_props
        try:
            res = import_and_finish(
                props.glb_path,
                style_override=props.style_override,
                toon_engine=props.toon_engine,
                auto_apply_modifiers=props.auto_apply_modifiers,
                keep_existing_studio=props.keep_existing_studio,
            )
            self.report({"INFO"}, f"インポート完了: {res['imported']} オブジェクト ({res['style']})")
            return {"FINISHED"}
        except Exception as exc:
            self.report({"ERROR"}, str(exc))
            return {"CANCELLED"}


class AIMODELER_OT_setup_studio(bpy.types.Operator):
    bl_idname = "ai_modeler.setup_studio"
    bl_label = "Setup Studio & Auto-Fit Camera"
    bl_description = "AI_Model_Import のBBoxに合わせて床・3点照明・カメラを再構築"

    def execute(self, context):
        props = context.scene.ai_modeler_props
        mode = "toon" if props.style_override == "FORCE_TOON" else "pbr"
        res = setup_studio(
            style_mode=mode,
            toon_engine=props.toon_engine,
            keep_existing=False,
        )
        self.report({"INFO"}, f"スタジオ構築完了 (radius={res.get('radius', 0):.2f}m)")
        return {"FINISHED"}


class AIMODELER_PT_main_panel(bpy.types.Panel):
    bl_label = "AI Modeler Bridge"
    bl_idname = "AIMODELER_PT_main_panel"
    bl_space_type = "VIEW_3D"
    bl_region_type = "UI"
    bl_category = "AI Modeler"

    def draw(self, context):
        layout = self.layout
        props = context.scene.ai_modeler_props

        layout.prop(props, "glb_path", text="GLB")
        row = layout.row()
        row.scale_y = 1.3
        row.operator("ai_modeler.import_finish", icon="IMPORT")

        layout.separator()
        layout.prop(props, "live_watch", icon="FILE_REFRESH")
        layout.operator("ai_modeler.setup_studio", icon="CAMERA_DATA")

        layout.separator()
        layout.prop(props, "style_override")
        layout.prop(props, "toon_engine")
        layout.prop(props, "keep_existing_studio")
        layout.prop(props, "auto_apply_modifiers")


CLASSES = (
    AIModelerProps,
    AIMODELER_OT_import_finish,
    AIMODELER_OT_setup_studio,
    AIMODELER_PT_main_panel,
)


def register():
    for cls in CLASSES:
        bpy.utils.register_class(cls)
    bpy.types.Scene.ai_modeler_props = bpy.props.PointerProperty(type=AIModelerProps)


def unregister():
    if bpy.app.timers.is_registered(_live_watch_tick):
        bpy.app.timers.unregister(_live_watch_tick)
    if hasattr(bpy.types.Scene, "ai_modeler_props"):
        del bpy.types.Scene.ai_modeler_props
    for cls in reversed(CLASSES):
        bpy.utils.unregister_class(cls)


if __name__ == "__main__":
    register()
