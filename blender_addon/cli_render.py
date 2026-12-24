"""
Blender バックグラウンドCLI 自動仕上げ＆レンダリングスクリプト

使用例:
  blender --background --python blender_addon/cli_render.py -- \
    --input exports/model.glb --output exports/render.png --style auto --samples 64

室内夜景プリセット例:
  blender --background --python blender_addon/cli_render.py -- \
    --input exports/western_salon/model.glb --output exports/western_salon/render_main_night.png \
    --style pbr --engine cycles --samples 128 --width 1600 --height 900 \
    --layout web/src/scenes/western_salon/layout.json --camera-preset main --interior-night
"""

import os
import sys
import json
import math
import argparse
import bpy
from mathutils import Vector

# 同ディレクトリの ai_modeler_bridge をインポート可能にする
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

import ai_modeler_bridge as bridge  # noqa: E402


def parse_args():
    argv = sys.argv
    if "--" in argv:
        argv = argv[argv.index("--") + 1 :]
    else:
        argv = []

    parser = argparse.ArgumentParser(description="AI Modeler Blender CLI Renderer")
    parser.add_argument("--input", required=True, help="入力 .glb ファイルパス")
    parser.add_argument("--output", required=True, help="出力 .png ファイルパス")
    parser.add_argument("--style", choices=["auto", "pbr", "toon"], default="auto", help="スタイル上書き")
    parser.add_argument("--engine", choices=["auto", "eevee", "cycles"], default="auto", help="レンダーエンジン")
    parser.add_argument("--samples", type=int, default=64, help="サンプル数")
    parser.add_argument("--width", type=int, default=1280, help="出力画像幅(px)")
    parser.add_argument("--height", type=int, default=720, help="出力画像高(px)")
    parser.add_argument("--apply-modifiers", action="store_true", help="モディファイアを自動適用")
    parser.add_argument("--layout", default="", help="シーン layout.json のパス")
    parser.add_argument("--camera-preset", default="", help="layout.json 内の cameraPresets 名")
    parser.add_argument("--interior-night", action="store_true", help="室内夜景ライティング＆AgX設定を有効化")
    parser.add_argument("--exposure", type=float, default=None, help="カラーマネジメント露出（既定: 夜景0.25 / 通常0.0）")
    return parser.parse_args(argv)


def clear_default_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def three_to_blender(pos):
    """Three.js Y-up [x, y, z] -> Blender Z-up [x, -z, y]"""
    return Vector((float(pos[0]), -float(pos[2]), float(pos[1])))


def apply_camera_preset(scene, layout, preset_name):
    presets = layout.get("cameraPresets", {})
    if preset_name not in presets:
        raise ValueError(f"layout.json にカメラプリセット '{preset_name}' が見つかりません: {list(presets.keys())}")
    p = presets[preset_name]
    studio_col = bridge.get_or_create_collection(bridge.STUDIO_COLLECTION_NAME)

    # 既存スタジオカメラを再利用または新規作成
    cam_obj = scene.camera
    if cam_obj is None or cam_obj.type != "CAMERA":
        cam_data = bpy.data.cameras.new(name=f"Camera_{preset_name}")
        cam_obj = bpy.data.objects.new(name=f"Camera_{preset_name}", object_data=cam_data)
        studio_col.objects.link(cam_obj)
        scene.camera = cam_obj

    cam_obj.location = three_to_blender(p["pos"])
    target = three_to_blender(p["target"])
    bridge._point_at(cam_obj, target)

    # Three.js PerspectiveCamera の fov は垂直視野角
    cam_obj.data.sensor_fit = "VERTICAL"
    cam_obj.data.angle = math.radians(float(p.get("fov", 50.0)))
    cam_obj.data.clip_start = 0.05
    cam_obj.data.clip_end = 100.0
    print(f"[CLI Render] カメラ適用: preset={preset_name} pos={tuple(cam_obj.location)} target={tuple(target)} fov={p.get('fov')}")


def _add_point_light(col, name, location, color, energy, soft_size):
    ldata = bpy.data.lights.new(name=name, type="POINT")
    ldata.color = color
    ldata.energy = energy
    ldata.shadow_soft_size = soft_size
    lobj = bpy.data.objects.new(name=name, object_data=ldata)
    lobj.location = location
    col.objects.link(lobj)
    return lobj


def setup_interior_night_lighting(scene, layout, exposure_override=None):
    """外部スタジオ床・照明とglTF生ライトを撤去し、Cycles物理夜景ライティングを構築"""
    import_col = bridge.get_or_create_collection(bridge.IMPORT_COLLECTION_NAME)
    studio_col = bridge.get_or_create_collection(bridge.STUDIO_COLLECTION_NAME)

    # 外部スタジオ照明・床の削除（カメラは保持）
    for obj in list(studio_col.objects):
        if obj.type == "LIGHT" or obj.name == "AI_Studio_Floor":
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if data is not None and data.users == 0:
                if isinstance(data, bpy.types.Light):
                    bpy.data.lights.remove(data)
                elif isinstance(data, bpy.types.Mesh):
                    bpy.data.meshes.remove(data)

    # glTF インポート由来の生ライトを削除
    for obj in list(import_col.objects):
        if obj.type == "LIGHT":
            data = obj.data
            bpy.data.objects.remove(obj, do_unlink=True)
            if data is not None and data.users == 0 and isinstance(data, bpy.types.Light):
                bpy.data.lights.remove(data)

    # layout.json ベースの物理暖色 POINT ライト群
    sources = (layout or {}).get("lighting", {}).get("sources", [])
    placements = (layout or {}).get("placements", [])

    added_from_layout = False
    for src in sources:
        stype = src.get("type")
        sid = src.get("id", "light")
        if stype == "point":
            pos_b = three_to_blender(src["pos"])
            if "chandelier" in sid:
                _add_point_light(studio_col, sid, pos_b, (1.0, 0.72, 0.36), 195.0, 0.30)
                _add_point_light(studio_col, "light_chandelier_ceiling_bounce", Vector((0.0, 0.0, 4.95)), (1.0, 0.68, 0.32), 45.0, 0.50)
            elif "fireplace" in sid:
                _add_point_light(studio_col, sid, pos_b, (1.0, 0.44, 0.12), 58.0, 0.16)
            elif "lamp" in sid:
                # シェード内高さ (Y=1.06 -> Z=1.06) に合わせて暖色光輪を生成
                lamp_loc = Vector((pos_b.x, pos_b.y, 1.06))
                _add_point_light(studio_col, sid, lamp_loc, (1.0, 0.76, 0.40), 38.0, 0.14)
            added_from_layout = True
        elif stype == "point_group":
            sconces = [pl for pl in placements if pl.get("type") == "wall_sconce"]
            for sc in sconces:
                rot_y = float(sc.get("rotY", 0.0))
                nx = math.sin(rot_y) * 0.22
                nz = math.cos(rot_y) * 0.22
                sp = sc["pos"]
                loc_b = three_to_blender([sp[0] + nx, sp[1] + 0.16, sp[2] + nz])
                _add_point_light(studio_col, f"light_{sc['id']}", loc_b, (1.0, 0.66, 0.28), 26.0, 0.09)
            added_from_layout = True

    if not added_from_layout:
        _add_point_light(studio_col, "light_fallback_main", Vector((0.0, 0.0, 3.85)), (1.0, 0.74, 0.40), 280.0, 0.28)

    # 深い夜空ブルーグレーのワールド背景
    if scene.world is None:
        scene.world = bpy.data.worlds.new("AI_Night_World")
    w_nt = bridge.ensure_node_tree(scene.world)
    if w_nt is not None:
        bg = next((n for n in w_nt.nodes if n.type == "BACKGROUND"), None)
        if bg is not None:
            bg.inputs[0].default_value = (0.015, 0.022, 0.042, 1.0)
            bg.inputs[1].default_value = 0.14

    # カラーマネジメント（AgX + Medium High Contrast）
    try:
        scene.view_settings.view_transform = "AgX"
    except Exception:
        pass
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    scene.view_settings.exposure = -0.35 if exposure_override is None else float(exposure_override)

    # Cycles 透過・反射バウンス設定
    if scene.render.engine == "CYCLES":
        scene.cycles.max_bounces = 8
        scene.cycles.diffuse_bounces = 4
        scene.cycles.glossy_bounces = 4
        scene.cycles.transmission_bounces = 8
        scene.cycles.transparent_max_bounces = 8
        scene.cycles.use_denoising = True
    print(f"[CLI Render] 室内夜景ライティング構築完了 (exposure={scene.view_settings.exposure})")


def main():
    args = parse_args()
    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

    layout = None
    if args.layout:
        layout_path = os.path.abspath(args.layout)
        with open(layout_path, "r", encoding="utf-8") as f:
            layout = json.load(f)

    style_map = {
        "auto": "AUTO",
        "pbr": "FORCE_PBR",
        "toon": "FORCE_TOON",
    }
    style_override = style_map[args.style]

    clear_default_scene()

    toon_engine = "CYCLES" if args.engine == "cycles" else "EEVEE"
    res = bridge.import_and_finish(
        filepath=input_path,
        style_override=style_override,
        toon_engine=toon_engine,
        auto_apply_modifiers=args.apply_modifiers,
        keep_existing_studio=False,
    )

    scene = bpy.context.scene
    if args.engine == "eevee":
        bridge.set_eevee_engine(scene)
    elif args.engine == "cycles":
        bridge.enable_cycles_gpu(scene)

    if args.interior_night:
        setup_interior_night_lighting(scene, layout, exposure_override=args.exposure)
    elif args.exposure is not None:
        scene.view_settings.exposure = float(args.exposure)

    if args.camera_preset:
        if layout is None:
            raise ValueError("--camera-preset を使用する場合は --layout を指定してください。")
        apply_camera_preset(scene, layout, args.camera_preset)

    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output_path

    if scene.render.engine == "CYCLES":
        scene.cycles.samples = args.samples
        scene.cycles.use_denoising = True
    elif hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = max(16, args.samples)

    print(
        f"[CLI Render] インポート完了: {res['imported']} オブジェクト / "
        f"style={res['style']} / engine={scene.render.engine} / device={getattr(scene.cycles, 'device', 'N/A')} / output={output_path}"
    )
    bpy.ops.render.render(write_still=True)
    print(f"[CLI Render] レンダリング完了: {output_path}")


if __name__ == "__main__":
    main()
