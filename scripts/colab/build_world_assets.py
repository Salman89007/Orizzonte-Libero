"""
Colab Blender 4.0 Open-World Environment Asset Generator for Orizzonte Libero.
Generates optimized, multi-material, Draco-compressed GLBs for:
  - Alpine Pine Tree (layered sculpted conifer branches + bark trunk)
  - Mediterranean Cypress Tree (organic undulating tapered spire + trunk)
  - Italian Hillside Villa (terracotta pitched roof, stucco walls, recessed windows, porch & chimney)
  - Urban Townhouse (stone plinth, cornice, balconies, recessed glass, mansard roof)
"""

import os
import sys
import math
import random
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_auto_lib import (
    reset_scene,
    make_pbr_mat,
    create_mesh_obj,
    make_beveled_box,
    smooth_shade,
)


def export_glb(filepath):
    bpy.ops.export_scene.gltf(
        filepath=filepath,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )


def build_pine_tree(out_path):
    reset_scene()
    trunk_mat = make_pbr_mat("Pine_Bark", (0.20, 0.14, 0.09, 1.0), roughness=0.95)
    needle_mat = make_pbr_mat("Pine_Needles", (0.11, 0.21, 0.11, 1.0), roughness=0.88)

    bm_t = bmesh.new()
    bmesh.ops.create_cone(
        bm_t,
        cap_ends=True,
        segments=8,
        radius1=0.34,
        radius2=0.08,
        depth=8.8,
        matrix=Matrix.Translation((0, 0, 4.4)),
    )
    create_mesh_obj("Pine_Trunk", bm_t, trunk_mat)

    # 5 organic scalloped conifer bough tiers
    bm_f = bmesh.new()
    rng = random.Random(42)
    tiers = [
        (3.2, 2.85, 3.2),
        (5.0, 2.40, 3.0),
        (6.8, 1.90, 2.8),
        (8.4, 1.38, 2.5),
        (9.8, 0.85, 2.2),
    ]
    for tz, rad, h in tiers:
        segs = 11
        ring_bot = []
        ring_mid = []
        apex = bm_f.verts.new(Vector((0, 0, tz + h)))
        center_bot = bm_f.verts.new(Vector((0, 0, tz + 0.35)))
        for s in range(segs):
            a = (s / segs) * math.tau
            jitter = 0.82 + rng.random() * 0.36
            droop = -0.18 + rng.random() * 0.22
            r_eff = rad * jitter
            ring_bot.append(bm_f.verts.new(Vector((math.cos(a) * r_eff, math.sin(a) * r_eff, tz + droop))))
            ring_mid.append(bm_f.verts.new(Vector((math.cos(a) * r_eff * 0.56, math.sin(a) * r_eff * 0.56, tz + h * 0.52))))
        for s in range(segs):
            sn = (s + 1) % segs
            bm_f.faces.new((ring_bot[s], ring_bot[sn], ring_mid[sn], ring_mid[s]))
            bm_f.faces.new((ring_mid[s], ring_mid[sn], apex))
            bm_f.faces.new((ring_bot[sn], ring_bot[s], center_bot))

    bmesh.ops.recalc_face_normals(bm_f, faces=bm_f.faces)
    create_mesh_obj("Pine_Foliage", bm_f, needle_mat)
    export_glb(out_path)


def build_cypress_tree(out_path):
    reset_scene()
    trunk_mat = make_pbr_mat("Cypress_Bark", (0.22, 0.16, 0.12, 1.0), roughness=0.94)
    leaf_mat = make_pbr_mat("Cypress_Foliage", (0.10, 0.19, 0.10, 1.0), roughness=0.86)

    bm_t = bmesh.new()
    bmesh.ops.create_cone(bm_t, cap_ends=True, segments=6, radius1=0.20, radius2=0.06, depth=4.0, matrix=Matrix.Translation((0, 0, 2.0)))
    create_mesh_obj("Cypress_Trunk", bm_t, trunk_mat)

    # Tall tapered Italian cypress flame silhouette
    bm = bmesh.new()
    rng = random.Random(108)
    segs = 9
    heights = [1.6, 3.0, 5.2, 7.6, 9.8, 11.4, 12.6]
    radii = [0.45, 0.96, 1.08, 0.90, 0.62, 0.30, 0.04]
    rings = []
    for hz, rad in zip(heights, radii):
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            r = rad * (0.86 + rng.random() * 0.28)
            ring.append(bm.verts.new(Vector((math.cos(a) * r, math.sin(a) * r, hz))))
        rings.append(ring)
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for s in range(segs):
            sn = (s + 1) % segs
            bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    create_mesh_obj("Cypress_Crown", bm, leaf_mat)
    export_glb(out_path)


def build_italian_villa(out_path):
    reset_scene()
    stucco = make_pbr_mat("Villa_Stucco", (0.78, 0.72, 0.62, 1.0), roughness=0.86)
    stone = make_pbr_mat("Villa_Stone", (0.50, 0.48, 0.44, 1.0), roughness=0.90)
    terracotta = make_pbr_mat("Villa_Terracotta", (0.52, 0.24, 0.14, 1.0), roughness=0.82)
    shutter = make_pbr_mat("Villa_Shutters", (0.16, 0.24, 0.18, 1.0), roughness=0.72)
    glass = make_pbr_mat("Villa_Glass", (0.09, 0.16, 0.22, 1.0), metallic=0.2, roughness=0.10, coat_weight=0.9)

    make_beveled_box("Villa_Base", (11.2, 9.2, 2.2), (0, 0, 0.1), stone, bevel=0.06)
    make_beveled_box("Villa_Body", (10.8, 8.8, 6.2), (0, 0, 4.1), stucco, bevel=0.06)
    # Recessed terracotta hipped roof with overhanging eaves
    bm_r = bmesh.new()
    bmesh.ops.create_cone(
        bm_r,
        cap_ends=True,
        segments=4,
        radius1=8.6,
        radius2=0.25,
        depth=2.8,
        matrix=Matrix.Translation((0, 0, 8.6)) @ Matrix.Rotation(math.pi * 0.25, 4, 'Z') @ Matrix.Diagonal((1.02, 0.85, 1.0, 1.0)),
    )
    create_mesh_obj("Villa_Roof", bm_r, terracotta)
    # Stone chimney
    make_beveled_box("Villa_Chimney", (0.85, 0.85, 2.4), (3.2, -1.6, 8.8), stone, bevel=0.04)
    # Front portico columns & terrace
    make_beveled_box("Villa_PorchRoof", (4.6, 2.2, 0.28), (0, 5.4, 3.6), terracotta, bevel=0.05)
    for cx in (-1.9, 1.9):
        make_beveled_box(f"Villa_Col_{cx}", (0.34, 0.34, 3.5), (cx, 6.2, 1.75), stone, bevel=0.04)
    # Windows with classic Italian green shutters on front & back
    for fy in (-4.42, 4.42):
        for wx in (-3.2, 0.0, 3.2):
            for wz in (2.5, 5.4):
                if fy > 0 and wx == 0.0 and wz < 3.0:
                    continue
                make_beveled_box(f"Win_{fy}_{wx}_{wz}", (1.35, 0.14, 1.65), (wx, fy, wz), glass, bevel=0.02)
                make_beveled_box(f"ShutL_{fy}_{wx}_{wz}", (0.42, 0.08, 1.68), (wx - 0.88, fy + (0.04 if fy > 0 else -0.04), wz), shutter, bevel=0.015)
                make_beveled_box(f"ShutR_{fy}_{wx}_{wz}", (0.42, 0.08, 1.68), (wx + 0.88, fy + (0.04 if fy > 0 else -0.04), wz), shutter, bevel=0.015)

    export_glb(out_path)


if __name__ == "__main__":
    out_dir = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/content/out_world"
    os.makedirs(out_dir, exist_ok=True)
    build_pine_tree(os.path.join(out_dir, "pine_tree.glb"))
    build_cypress_tree(os.path.join(out_dir, "cypress_tree.glb"))
    build_italian_villa(os.path.join(out_dir, "villa.glb"))
    print("SUCCESS: World GLBs exported to", out_dir)
