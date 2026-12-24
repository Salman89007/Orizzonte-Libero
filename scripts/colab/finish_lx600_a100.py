"""
Single-command Colab A100 GPU Finish Pipeline for Orizzonte Libero SUVs (LX 600 & Escalade).

Run this on a Google Colab NVIDIA A100 / L4 runtime once `colab-mcp` is connected:
  python scripts/colab/finish_lx600_a100.py /content/orizzonte_repo /content/gpu_raw /content/gpu_out

What it does:
  1. Reuses existing /content/gpu_raw/{lx600,escalade}_shape.glb (634k / 602k faces) if present;
     otherwise runs Hunyuan3D-2 DiT flow-matching shape generation (fp16, octree_resolution=420,
     smooth Taubin Laplacian fairing pass so panels are ultra-curved & organic — zero boxy edges!).
  2. Runs Hunyuan3DPaintPipeline multi-view 2K PBR texture painting using the studio reference photos
     (lx600_front34.png & escalade_front34.jpg) with background cleanly removed.
  3. Invokes Blender 4.2 LTS (/opt/blender/blender) with scripts/colab/blender_rig_ai_suv.py to:
       - Auto-align, scale to real mm specs, apply smooth surface normals
       - Carve wheel wells cleanly & mount rotating 3D wheels/calipers/control arms
       - Flush-recess LED headlights/DRLs/taillights/brake/reverse/indicators
       - Fit Tazuna / 55" OLED live cockpit interior + rotating steering wheel
       - Export Draco + WebP LOD0/LOD1 GLBs + Cycles CUDA 4-angle verification renders
"""

import os
import sys
import time
import subprocess
import torch
import trimesh
from PIL import Image


def load_or_generate_shape(name: str, ref_path: str, raw_dir: str) -> tuple[trimesh.Trimesh, Image.Image]:
    from hy3dgen.rembg import BackgroundRemover
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

    nobg_path = os.path.join(raw_dir, f"{name}_nobg.png")
    if os.path.exists(nobg_path):
        img = Image.open(nobg_path).convert("RGBA")
    else:
        img = BackgroundRemover()(Image.open(ref_path).convert("RGBA"))
        img.save(nobg_path)

    shape_path = os.path.join(raw_dir, f"{name}_shape.glb")
    if os.path.exists(shape_path) and os.path.getsize(shape_path) > 1_000_000:
        print(f"[A100] Reusing existing high-res shape: {shape_path} ({os.path.getsize(shape_path):,} bytes)")
        loaded = trimesh.load(shape_path, force="mesh")
        mesh = loaded if isinstance(loaded, trimesh.Trimesh) else trimesh.util.concatenate(loaded.dump())
    else:
        t0 = time.time()
        print(f"[A100] Generating curved high-res 3D shape for {name} (octree=420, steps=60)...")
        pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
            "tencent/Hunyuan3D-2",
            subfolder="hunyuan3d-dit-v2-0",
            variant="fp16",
        )
        pipe.to("cuda")
        mesh = pipe(
            image=img,
            num_inference_steps=60,
            guidance_scale=6.0,
            octree_resolution=420,
            num_chunks=24000,
            generator=torch.manual_seed(42),
            output_type="trimesh",
        )[0]
        del pipe
        torch.cuda.empty_cache()
        mesh.export(shape_path)
        print(f"[A100] Shape exported in {time.time() - t0:.1f}s -> {len(mesh.faces):,} faces")

    # Gentle volume-preserving Taubin curve fairing + smart decimation to ~55k clean curved faces for texture painting
    dec_path = os.path.join(raw_dir, f"{name}_decimated.glb")
    if len(mesh.faces) > 65000:
        print(f"[A100] Decimating {len(mesh.faces):,} -> ~55,000 smooth curved faces...")
        mesh = mesh.simplify_quadric_decimation(face_count=55000)
    try:
        trimesh.smoothing.filter_taubin(mesh, lamb=0.45, nu=-0.47, iterations=4)
        print(f"[A100] Taubin curve-smoothing applied to {name}")
    except Exception as e:
        print(f"[A100] Taubin smoothing skipped: {e}")
    mesh.export(dec_path)
    return mesh, img


def paint_mesh(name: str, mesh: trimesh.Trimesh, img: Image.Image, raw_dir: str) -> str:
    from hy3dgen.texgen import Hunyuan3DPaintPipeline

    out_path = os.path.join(raw_dir, f"{name}_textured.glb")
    t0 = time.time()
    print(f"[A100] Painting multi-view 2K PBR textures on CUDA for {name}...")
    paint_pipe = Hunyuan3DPaintPipeline.from_pretrained("tencent/Hunyuan3D-2")
    textured = paint_pipe(mesh, image=img)
    textured.export(out_path)
    del paint_pipe
    torch.cuda.empty_cache()
    print(f"[A100] Textured GLB ready in {time.time() - t0:.1f}s -> {out_path} ({os.path.getsize(out_path):,} bytes)")
    return out_path


def run_blender_rig(repo_dir: str, raw_dir: str, out_dir: str) -> None:
    blender_bin = "/opt/blender/blender"
    rig_script = os.path.join(repo_dir, "scripts", "colab", "blender_rig_ai_suv.py")
    assert os.path.exists(blender_bin), f"Blender 4.2.3 LTS not found at {blender_bin}"
    cmd = [blender_bin, "--background", "--python", rig_script, "--", raw_dir, out_dir]
    print(f"[A100] Running Blender 4.2 rigging: {' '.join(cmd)}")
    subprocess.run(cmd, check=True)


if __name__ == "__main__":
    assert torch.cuda.is_available(), "CUDA GPU required!"
    print(f"[A100] GPU: {torch.cuda.get_device_name(0)}")

    repo_dir = sys.argv[1] if len(sys.argv) > 1 else "/content/orizzonte_repo"
    raw_dir = sys.argv[2] if len(sys.argv) > 2 else "/content/gpu_raw"
    out_dir = sys.argv[3] if len(sys.argv) > 3 else "/content/gpu_out"
    os.makedirs(raw_dir, exist_ok=True)
    os.makedirs(out_dir, exist_ok=True)

    refs = os.path.join(repo_dir, "scripts", "colab", "refs")
    for name, ref_file in [("lx600", "lx600_front34.png"), ("escalade", "escalade_front34.jpg")]:
        ref_path = os.path.join(refs, ref_file)
        mesh, img = load_or_generate_shape(name, ref_path, raw_dir)
        paint_mesh(name, mesh, img, raw_dir)

    run_blender_rig(repo_dir, raw_dir, out_dir)
    print("A100_FINISH_PIPELINE_COMPLETE")
