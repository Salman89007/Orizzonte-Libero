"""
Blender 4.2 LTS Post-Processing, Auto-Alignment, Wheel-Well Carving, Rigging & Draco Export
for GPU-Reconstructed Photorealistic SUV Meshes (Hunyuan3D-2 -> Orizzonte Libero Three.js Rig).

Takes a high-poly textured GPU-generated SUV GLB and:
  1. Auto-aligns the longest axis along +Y (Three.js -Z forward), detects front vs rear nose taper,
     normalizes exact real-world length/width/height, centers X=0 and grounds bottom at Z=0.
  2. Enhances the GPU-painted body material with realistic automotive Clear-Coat PBR (`CarPaint_AI`).
  3. Cleanly carves out the 4 static wheel blobs via manifold Boolean cylinders & installs dark inner wheel wells.
  4. Mounts 4 high-detail rotating/steering 3D alloy wheels + grooved tires + rotors + red/silver brake calipers
     + forged suspension arms (`Wheel_FL..RR`, `Hub_FL..RR`, `SuspArm_FL..RR`) at exact VehicleSpecs anchors!
  5. Overlays flush emissive headlights, DRLs, taillights, brake, reverse & amber turn indicator strips.
  6. Hollows the driver cabin pocket and fits the interactive Cockpit Interior (Escalade 55" OLED / LX 600 Tazuna
     dual-screen + rotating steering wheel) so Cockpit View (`C`) looks over the real sculpted GPU hood!
  7. Exports Draco + WebP game-ready LOD0 (~48k tris) & LOD1 (~16k tris) GLBs + 4-angle Cycles CUDA previews!
"""

import os
import sys
import math
import bpy
import bmesh
from mathutils import Vector, Matrix

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from blender_auto_lib import (
    reset_scene,
    create_common_materials,
    make_pbr_mat,
    create_mesh_obj,
    make_beveled_box,
    make_lofted_shell,
    build_luxury_wheel_and_brakes,
    build_steering_wheel,
    apply_modifiers_now,
    render_studio_turntable,
)


SPECS = {
    "lx600": {
        "name": "Lexus_LX600_J310",
        "length": 5.100,
        "width": 1.990,
        "height": 1.895,
        "wheel_radius": 0.405,
        "wheel_width": 0.268,
        "spoke_count": 6,
        "spoke_style": "split_v",
        "caliper": "caliper_silver",
        "wheels": [
            ("FL", (-0.845, 1.43, 0.405), True),
            ("FR", (0.845, 1.43, 0.405), False),
            ("RL", (-0.845, -1.42, 0.405), True),
            ("RR", (0.845, -1.42, 0.405), False),
        ],
        "cockpit_eye": (-0.43, -0.06, 1.44),
    },
    "escalade": {
        "name": "Cadillac_Escalade_2025",
        "length": 5.382,
        "width": 2.059,
        "height": 1.948,
        "wheel_radius": 0.425,
        "wheel_width": 0.285,
        "spoke_count": 12,
        "spoke_style": "turbine",
        "caliper": "caliper_red",
        "wheels": [
            ("FL", (-0.88, 1.56, 0.425), True),
            ("FR", (0.88, 1.56, 0.425), False),
            ("RL", (-0.88, -1.51, 0.425), True),
            ("RR", (0.88, -1.51, 0.425), False),
        ],
        "cockpit_eye": (-0.46, -0.05, 1.48),
    },
}


def get_world_bbox(objs):
    mins = Vector((1e9, 1e9, 1e9))
    maxs = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        if obj.type != 'MESH':
            continue
        for corner in obj.bound_box:
            wc = obj.matrix_world @ Vector(corner)
            mins.x = min(mins.x, wc.x); mins.y = min(mins.y, wc.y); mins.z = min(mins.z, wc.z)
            maxs.x = max(maxs.x, wc.x); maxs.y = max(maxs.y, wc.y); maxs.z = max(maxs.z, wc.z)
    return mins, maxs


def detect_front_sign_y(mesh_obj):
    """
    Determines whether the SUV's hood/nose is pointing along +Y or -Y by comparing upper-half volume
    (the front hood drops down below roofline, whereas the rear tailgate/roof stays tall all the way back!).
    """
    bm = bmesh.new()
    bm.from_mesh(mesh_obj.data)
    bm.transform(mesh_obj.matrix_world)
    zs = [v.co.z for v in bm.verts]
    z_min, z_max = min(zs), max(zs)
    z_thresh = z_min + (z_max - z_min) * 0.78  # Upper roofline band
    ys_high = [v.co.y for v in bm.verts if v.co.z > z_thresh]
    bm.free()
    if not ys_high:
        return 1.0
    # Mean Y of the tall roof section leans toward the REAR of the SUV!
    mean_high_y = sum(ys_high) / len(ys_high)
    # If tall roof is on -Y side -> front hood is ALREADY on +Y! Otherwise flip 180 deg!
    return 1.0 if mean_high_y <= 0.0 else -1.0


def rig_gpu_suv(vehicle_id: str, input_glb: str, out_dir: str):
    spec = SPECS[vehicle_id]
    reset_scene()
    mats = create_common_materials()

    # 1. Import GPU-reconstructed photorealistic GLB
    bpy.ops.import_scene.gltf(filepath=input_glb)
    imported_meshes = [o for o in bpy.data.objects if o.type == 'MESH']
    assert imported_meshes, f"No meshes found in {input_glb}"

    # Join all imported meshes into one unified GPU body mesh
    bpy.ops.object.select_all(action='DESELECT')
    for m in imported_meshes:
        m.select_set(True)
    bpy.context.view_layer.objects.active = imported_meshes[0]
    if len(imported_meshes) > 1:
        bpy.ops.object.join()
    body = bpy.context.view_layer.objects.active
    body.name = "GPU_Sculpted_Body"

    # Unparent & apply existing transforms cleanly
    body.parent = None
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    # 2. Auto-orient longest horizontal dimension along Y axis (Blender +Y = Three.js -Z forward)
    mins, maxs = get_world_bbox([body])
    dims = maxs - mins
    if dims.x > dims.y:
        body.rotation_euler = (0, 0, math.pi * 0.5)
        bpy.ops.object.transform_apply(rotation=True)

    # Center at origin to evaluate front vs rear roofline distribution
    mins, maxs = get_world_bbox([body])
    center = (mins + maxs) * 0.5
    body.location = (-center.x, -center.y, -mins.z)
    bpy.ops.object.transform_apply(location=True)

    front_sign = detect_front_sign_y(body)
    if front_sign < 0:
        body.rotation_euler = (0, 0, math.pi)
        bpy.ops.object.transform_apply(rotation=True)
        mins, maxs = get_world_bbox([body])
        center = (mins + maxs) * 0.5
        body.location = (-center.x, -center.y, -mins.z)
        bpy.ops.object.transform_apply(location=True)

    # 3. Scale accurately to exact real-world SUV dimensions (length, width, height)
    mins, maxs = get_world_bbox([body])
    dims = maxs - mins
    sx = spec["width"] / max(0.01, dims.x)
    sy = spec["length"] / max(0.01, dims.y)
    sz = spec["height"] / max(0.01, dims.z)
    body.scale = (sx, sy, sz)
    bpy.ops.object.transform_apply(scale=True)

    # Re-center X=0, Y=0, ground bottom at Z=0.0
    mins, maxs = get_world_bbox([body])
    center = (mins + maxs) * 0.5
    body.location = (-center.x, -center.y, -mins.z)
    bpy.ops.object.transform_apply(location=True)

    # Decimate lightly if GPU marching cubes > 65k tris so runtime stays locked 60 FPS!
    poly_count = len(body.data.polygons)
    print(f"[Rig {vehicle_id}] Raw GPU mesh polygons: {poly_count:,}")
    if poly_count > 36000:
        dec = body.modifiers.new("SmartDecimate", 'DECIMATE')
        dec.ratio = 32000.0 / poly_count
        apply_modifiers_now(body)

    # Upgrade GPU body material to glossy automotive clear-coat PBR while preserving GPU-painted UV texture!
    for mat in body.data.materials:
        if mat and mat.use_nodes:
            mat.name = "CarPaint_GPU_Main"
            bsdf = mat.node_tree.nodes.get("Principled BSDF")
            if bsdf:
                bsdf.inputs["Metallic"].default_value = 0.38
                bsdf.inputs["Roughness"].default_value = 0.20
                if "Coat Weight" in bsdf.inputs:
                    bsdf.inputs["Coat Weight"].default_value = 1.0
                    bsdf.inputs["Coat Roughness"].default_value = 0.04

    if len(body.data.polygons) > 0:
        body.data.polygons.foreach_set("use_smooth", [True] * len(body.data.polygons))

    root = bpy.data.objects.new(spec["name"], None)
    bpy.context.collection.objects.link(root)
    body.parent = root

    # 4. Carve clean wheel-well cutouts from the manifold GPU mesh & install dark inner wheel-well liners + 3D wheels!
    wr = spec["wheel_radius"]
    ww = spec["wheel_width"]
    for prefix, (wx, wy, wz), is_left in spec["wheels"]:
        sign = -1.0 if is_left else 1.0
        # Boolean-cut the static AI wheel blob cleanly out of the GPU mesh
        bm_c = bmesh.new()
        bmesh.ops.create_cone(
            bm_c, cap_ends=True, segments=32,
            radius1=wr + 0.055, radius2=wr + 0.055, depth=ww + 0.34,
            matrix=Matrix.Translation((wx + sign * 0.04, wy, wz + 0.015)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
        )
        # Also trim any lower ground skirt directly under wheel
        bmesh.ops.create_cube(
            bm_c, size=1.0,
            matrix=Matrix.Translation((wx + sign * 0.04, wy, wz * 0.45)) @ Matrix.Diagonal((ww + 0.36, (wr + 0.055) * 2.0, wz * 1.15, 1.0))
        )
        cmesh = bpy.data.meshes.new(f"_Cut_{prefix}")
        bm_c.to_mesh(cmesh); bm_c.free()
        cobj = bpy.data.objects.new(f"_CutObj_{prefix}", cmesh)
        bpy.context.collection.objects.link(cobj)

        bmod = body.modifiers.new(f"CutWheel_{prefix}", 'BOOLEAN')
        bmod.operation = 'DIFFERENCE'
        bmod.solver = 'FLOAT' if hasattr(bmod, 'solver') else 'FAST'
        try:
            bmod.solver = 'FAST'
        except Exception:
            pass
        bmod.object = cobj
        apply_modifiers_now(body)
        bpy.data.objects.remove(cobj, do_unlink=True)
        bpy.data.meshes.remove(cmesh)

        # Dark recessed inner wheel well tub
        bm_well = bmesh.new()
        bmesh.ops.create_cone(
            bm_well, cap_ends=True, segments=24,
            radius1=wr + 0.045, radius2=wr + 0.045, depth=0.38,
            matrix=Matrix.Translation((wx - sign * 0.16, wy, wz + 0.01)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
        )
        create_mesh_obj(f"WheelWell_{prefix}", bm_well, mats["black_matte"], parent=root)

        # Mount crisp rotating, steering 3D alloy wheel + grooved tire + rotor + caliper + suspension arm!
        build_luxury_wheel_and_brakes(
            prefix=prefix,
            pos_bl=(wx, wy, wz),
            radius=wr,
            width=ww,
            spoke_count=spec["spoke_count"],
            spoke_style=spec["spoke_style"],
            is_left=is_left,
            mats=mats,
            caliper_mat=mats[spec["caliper"]],
            parent=root,
        )

    # 5. Flush Functional Emissive Lights (Headlights, DRLs, Taillights, Brake, Reverse, Indicators)
    half_l = spec["length"] * 0.5
    half_w = spec["width"] * 0.5
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        if vehicle_id == "lx600":
            make_beveled_box(f"Light_Headlight_{side}", (0.34, 0.03, 0.065), (side * 0.68, half_l - 0.03, 1.07), mats["headlight"], bevel=0.008, parent=root)
            make_beveled_box(f"Light_DRL_{side}", (0.38, 0.025, 0.024), (side * 0.68, half_l - 0.02, 1.02), mats["drl"], bevel=0.005, parent=root)
            make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_F", (0.28, 0.025, 0.020), (side * 0.70, half_l - 0.02, 1.12), ind_mat, bevel=0.004, parent=root)
            make_beveled_box(f"Light_Taillight_{side}", (0.44, 0.035, 0.055), (side * 0.65, -half_l + 0.02, 1.15), mats["taillight"], bevel=0.01, parent=root)
            make_beveled_box(f"Light_Brake_{side}", (0.36, 0.035, 0.042), (side * 0.65, -half_l + 0.015, 1.12), mats["brake"], bevel=0.008, parent=root)
            make_beveled_box(f"Light_Reverse_{side}", (0.24, 0.032, 0.028), (side * 0.65, -half_l + 0.018, 1.07), mats["reverse"], bevel=0.005, parent=root)
            make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.16, 0.032, 0.028), (side * 0.80, -half_l + 0.02, 1.07), ind_mat, bevel=0.005, parent=root)
        else:
            make_beveled_box(f"Light_DRL_Brow_{side}", (0.34, 0.03, 0.032), (side * 0.74, half_l - 0.02, 1.16), mats["drl"], bevel=0.006, parent=root)
            make_beveled_box(f"Light_Headlight_{side}", (0.08, 0.035, 0.44), (side * 0.82, half_l - 0.02, 0.78), mats["headlight"], bevel=0.01, parent=root)
            make_beveled_box(f"Light_DRL_Vert_{side}", (0.035, 0.032, 0.48), (side * 0.88, half_l - 0.015, 0.78), mats["drl"], bevel=0.006, parent=root)
            make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_F", (0.28, 0.03, 0.024), (side * 0.75, half_l - 0.02, 1.12), ind_mat, bevel=0.004, parent=root)
            make_beveled_box(f"Light_Taillight_{side}", (0.06, 0.04, 0.94), (side * 0.90, -half_l + 0.02, 1.24), mats["taillight"], bevel=0.01, parent=root)
            make_beveled_box(f"Light_Brake_{side}", (0.048, 0.042, 0.40), (side * 0.86, -half_l + 0.015, 1.06), mats["brake"], bevel=0.008, parent=root)
            make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.042, 0.042, 0.24), (side * 0.86, -half_l + 0.015, 1.48), ind_mat, bevel=0.006, parent=root)
            make_beveled_box(f"Light_Reverse_{side}", (0.044, 0.042, 0.14), (side * 0.86, -half_l + 0.015, 0.74), mats["reverse"], bevel=0.006, parent=root)

    if vehicle_id == "lx600":
        make_beveled_box("Light_Taillight_FullBar", (1.68, 0.032, 0.026), (0, -half_l + 0.015, 1.18), mats["taillight"], bevel=0.006, parent=root)

    # 6. Cockpit Interior & Animated Steering Wheel (carved clean pocket so Cockpit View has real dashboard + clear view!)
    bm_cab = bmesh.new()
    bmesh.ops.create_cube(
        bm_cab, size=1.0,
        matrix=Matrix.Translation((0.0, -0.05, 1.38)) @ Matrix.Diagonal((1.48, 1.65, 0.78, 1.0))
    )
    cab_m = bpy.data.meshes.new("_CabCut")
    bm_cab.to_mesh(cab_m); bm_cab.free()
    cab_o = bpy.data.objects.new("_CabCutObj", cab_m)
    bpy.context.collection.objects.link(cab_o)
    bmod = body.modifiers.new("CutCabin", 'BOOLEAN')
    bmod.operation = 'DIFFERENCE'
    try:
        bmod.solver = 'FAST'
    except Exception:
        pass
    bmod.object = cab_o
    apply_modifiers_now(body)
    bpy.data.objects.remove(cab_o, do_unlink=True)
    bpy.data.meshes.remove(cab_m)

    # Fit luxury interior dashboard, live display & rotating steering wheel inside cabin
    make_beveled_box("Interior_Dash", (1.50, 0.42, 0.22), (0, 0.56, 1.08), mats["leather_dark"], bevel=0.035, parent=root)
    make_beveled_box("Interior_Console", (0.36, 1.15, 0.42), (0, -0.10, 0.76), mats["leather_dark"], bevel=0.035, parent=root)
    screen_rings = [
        [(-0.62, 0.48, 1.15), (-0.62, 0.46, 1.15), (-0.62, 0.46, 1.33), (-0.62, 0.48, 1.33)],
        [(0.52 if vehicle_id == "escalade" else 0.30, 0.46, 1.15), (0.52 if vehicle_id == "escalade" else 0.30, 0.44, 1.15), (0.52 if vehicle_id == "escalade" else 0.30, 0.44, 1.33), (0.52 if vehicle_id == "escalade" else 0.30, 0.46, 1.33)],
    ]
    make_lofted_shell("Interior_Display_Live", screen_rings, mats["screen"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True, crease_ends=False)
    sw_x = -0.43 if vehicle_id == "lx600" else -0.46
    build_steering_wheel((sw_x, 0.28, 1.19), mats["leather_dark"], mats["satin_metal"], mats["chrome"], parent=root, radius=0.184)

    # 7. Export Draco + WebP LOD0 & LOD1 GLBs!
    os.makedirs(out_dir, exist_ok=True)
    lod0_path = os.path.join(out_dir, f"{vehicle_id}_lod0.glb")
    lod1_path = os.path.join(out_dir, f"{vehicle_id}_lod1.glb")

    tri0 = sum(sum(max(1, len(p.vertices) - 2) for p in o.data.polygons) for o in bpy.data.objects if o.type == 'MESH')
    print(f"[Rig {vehicle_id}] Exporting LOD0 ({tri0:,} tris) -> {lod0_path}")
    bpy.ops.export_scene.gltf(
        filepath=lod0_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_image_format='WEBP',
        export_image_quality=82,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

    # LOD1 decimation
    dec = body.modifiers.new("LOD1Dec", 'DECIMATE')
    dec.ratio = 0.35
    apply_modifiers_now(body)
    bpy.ops.export_scene.gltf(
        filepath=lod1_path,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_image_format='WEBP',
        export_image_quality=72,
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
    )

    # Render Cycles CUDA studio verification contact shots
    render_studio_turntable(
        os.path.join(out_dir, f"{vehicle_id}_gpu_preview.png"),
        cam_loc=(4.8, 5.6, 2.02),
        target=(0.0, 0.0, 1.00),
        cockpit_eye=spec["cockpit_eye"],
    )
    print(f"SUCCESS_RIG_{vehicle_id.upper()}")


if __name__ == "__main__":
    raw_dir = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/content/gpu_raw"
    out_dir = sys.argv[sys.argv.index("--") + 2] if "--" in sys.argv and len(sys.argv) > sys.argv.index("--") + 2 else "/content/gpu_out"
    for vid in ("lx600", "escalade"):
        in_glb = os.path.join(raw_dir, f"{vid}_textured.glb")
        if os.path.exists(in_glb):
            rig_gpu_suv(vid, in_glb, out_dir)
