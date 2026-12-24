"""
Google Colab CUDA GPU Photorealistic 3D SUV Reconstruction Pipeline (Hunyuan3D-2)
Runs on Colab NVIDIA L4 (24GB) / A100 (80GB) GPU!

Generates high-density, smooth-surfaced, curved, photorealistic textured 3D meshes of:
  1. Lexus LX 600 (from user's studio reference photo `refs/lx600_front34.png`)
  2. 2025 Cadillac Escalade Sport Platinum (from studio reference photo `refs/escalade_front34.jpg`)

Outputs raw GPU-generated textured GLBs into /content/gpu_raw/ for Blender 4.2 LTS rigging
(wheel cutout + spinning 3D wheels/calipers/suspension + glowing lights + cockpit interior + Draco export).
"""

import os
import sys
import time
import torch
from PIL import Image


def run_hunyuan3d(ref_image_path: str, out_raw_glb: str, out_textured_glb: str):
    from hy3dgen.rembg import BackgroundRemover
    from hy3dgen.shapegen import Hunyuan3DDiTFlowMatchingPipeline

    device = "cuda" if torch.cuda.is_available() else "cpu"
    print(f"[GPU 3D] Running on device: {device} ({torch.cuda.get_device_name(0) if device == 'cuda' else 'CPU'})")
    assert device == "cuda", "CUDA GPU is required for Hunyuan3D-2!"

    img = Image.open(ref_image_path).convert("RGBA")
    rembg = BackgroundRemover()
    img = rembg(img)

    # 1. High-resolution DiT Flow-Matching 3D Shape Generation on CUDA GPU
    t0 = time.time()
    print(f"[GPU 3D] Loading Hunyuan3D-2 shape pipeline for {os.path.basename(ref_image_path)}...")
    shape_pipe = Hunyuan3DDiTFlowMatchingPipeline.from_pretrained(
        "tencent/Hunyuan3D-2",
        subfolder="hunyuan3d-dit-v2-0",
        variant="fp16",
    )
    shape_pipe.to(device)

    mesh = shape_pipe(
        image=img,
        num_inference_steps=50,
        guidance_scale=5.5,
        octree_resolution=380,
        num_chunks=20000,
        generator=torch.manual_seed(42),
        output_type="trimesh",
    )[0]
    mesh.export(out_raw_glb)
    print(f"[GPU 3D] Shape generated in {time.time() - t0:.1f}s -> {out_raw_glb} ({len(mesh.faces):,} tris)")

    del shape_pipe
    torch.cuda.empty_cache()

    # 2. Multi-view Diffusion PBR Texture Painting on CUDA GPU
    try:
        from hy3dgen.texgen import Hunyuan3DPaintPipeline
        t1 = time.time()
        print("[GPU 3D] Running Hunyuan3DPaintPipeline (2K UV multi-view texture synthesis on CUDA)...")
        paint_pipe = Hunyuan3DPaintPipeline.from_pretrained("tencent/Hunyuan3D-2")
        textured_mesh = paint_pipe(mesh, image=img)
        textured_mesh.export(out_textured_glb)
        print(f"[GPU 3D] Photorealistic textured mesh exported in {time.time() - t1:.1f}s -> {out_textured_glb}")
        del paint_pipe
        torch.cuda.empty_cache()
    except Exception as e:
        print(f"[GPU 3D] Paint pipeline unavailable ({e}); exporting high-res shape mesh as fallback.")
        mesh.export(out_textured_glb)


if __name__ == "__main__":
    repo_dir = sys.argv[1] if len(sys.argv) > 1 else "/content/orizzonte_repo"
    out_dir = sys.argv[2] if len(sys.argv) > 2 else "/content/gpu_raw"
    os.makedirs(out_dir, exist_ok=True)

    refs_dir = os.path.join(repo_dir, "scripts", "colab", "refs")
    jobs = [
        ("lx600", os.path.join(refs_dir, "lx600_front34.png")),
        ("escalade", os.path.join(refs_dir, "escalade_front34.jpg")),
    ]
    for name, ref_path in jobs:
        run_hunyuan3d(
            ref_path,
            os.path.join(out_dir, f"{name}_shape.glb"),
            os.path.join(out_dir, f"{name}_textured.glb"),
        )
    print("GPU_3D_RECONSTRUCTION_COMPLETE")
