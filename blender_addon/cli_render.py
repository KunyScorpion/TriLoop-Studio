"""
Blender バックグラウンドCLI 自動仕上げ＆レンダリングスクリプト

使用例:
  blender --background --python blender_addon/cli_render.py -- \
    --input exports/model.glb --output exports/render.png --style auto --samples 64
"""

import os
import sys
import argparse
import bpy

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
    return parser.parse_args(argv)


def clear_default_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def main():
    args = parse_args()
    input_path = os.path.abspath(args.input)
    output_path = os.path.abspath(args.output)
    os.makedirs(os.path.dirname(output_path) or ".", exist_ok=True)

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
        scene.render.engine = "CYCLES"

    scene.render.resolution_x = args.width
    scene.render.resolution_y = args.height
    scene.render.resolution_percentage = 100
    scene.render.image_settings.file_format = "PNG"
    scene.render.filepath = output_path

    if scene.render.engine == "CYCLES":
        scene.cycles.samples = args.samples
    elif hasattr(scene, "eevee") and hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = max(16, args.samples)

    print(
        f"[CLI Render] インポート完了: {res['imported']} オブジェクト / "
        f"style={res['style']} / engine={scene.render.engine} / output={output_path}"
    )
    bpy.ops.render.render(write_still=True)
    print(f"[CLI Render] レンダリング完了: {output_path}")


if __name__ == "__main__":
    main()
