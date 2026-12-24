"""
Colab Blender 4.2 LTS Showroom V3 Master — 2025 CADILLAC ESCALADE SPORT PLATINUM
5.382m L x 2.059m W x 1.948m H, Wheelbase 3.071m.
100% Watertight Class-A Architecture:
  - Mathematically exact circular arch cutouts built directly into front fender & rear quarter lofts
  - Exact shared beltline-to-roof trapezoidal greenhouse prisms (ZERO poking window or pillar corners!)
  - Authentic 2025 Escalade upright stance, illuminated shield mesh grille, multi-color Cadillac crest,
    vertical stacked LED blades, full-height vertical rear LED blades, quad exhausts & 55" curved OLED cockpit!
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
    create_mesh_obj,
    make_beveled_box,
    make_quad_slab,
    make_lofted_shell,
    make_wheel_arch_flare,
    arch_sill_height,
    build_luxury_wheel_and_brakes,
    build_luxury_seat,
    build_steering_wheel,
    apply_all_modifiers_and_export,
    render_studio_turntable,
)


def build_escalade():
    reset_scene()
    mats = create_common_materials(
        paint_rgba=(0.055, 0.064, 0.080, 1.0),    # Black Raven Metallic
        interior_leather=(0.09, 0.088, 0.096, 1.0),
    )

    root = bpy.data.objects.new("Cadillac_Escalade_2025", None)
    bpy.context.collection.objects.link(root)

    # =========================================================================
    # 1. WATERTIGHT FRONT CLIP & HOOD WITH MATHEMATICAL CIRCULAR WHEEL ARCH CUTOUT
    #    Y from +0.81 (cowl) -> +2.67 (bold upright Escalade nose)
    # =========================================================================
    front_ys = [0.81, 0.96, 1.08, 1.18, 1.32, 1.44, 1.56, 1.68, 1.80, 1.94, 2.05, 2.22, 2.46, 2.58, 2.67]
    hood_rings = []
    for y in front_ys:
        t = (y - 0.81) / (2.67 - 0.81)
        # Taper gently only right at nose
        nose_taper = 1.0 - max(0.0, (t - 0.82) / 0.18) ** 1.6 * 0.12
        wb = 0.97 * nose_taper
        wm = 1.032 * nose_taper
        wt = 0.995 * nose_taper
        zt = 1.275 - t * 0.085
        hood_z = 1.345 - t * 0.115
        crease_h = 0.044 * (1.0 - t * 0.45)

        # Mathematical concentric circular front wheel-arch sill cutout!
        z_outer_bot = arch_sill_height(y, axle_y=1.56, axle_z=0.43, arch_r=0.475, base_z=0.33)
        z_outer_mid = max(z_outer_bot + 0.09, 0.82 - t * 0.03)
        # Keep engine-bay inner center floor solid & high inside wheel wells (x = +-0.58)
        x_bay = 0.58 * nose_taper

        hood_rings.append([
            (-x_bay, y, 0.34),
            (-wb, y, z_outer_bot),
            (-wm, y, z_outer_mid),
            (-wt, y, zt),
            (-wt * 0.78, y, hood_z),
            (-wt * 0.40, y, hood_z + crease_h * 0.82),
            (0.0, y, hood_z + crease_h),
            (wt * 0.40, y, hood_z + crease_h * 0.82),
            (wt * 0.78, y, hood_z),
            (wt, y, zt),
            (wm, y, z_outer_mid),
            (wb, y, z_outer_bot),
            (x_bay, y, 0.34),
            (0.0, y, 0.32),
        ])

    make_lofted_shell(
        "PaintBody_FrontClip", hood_rings, mats["paint"], closed_caps=True, subsurf_levels=1, parent=root, crease_ends=True
    )

    # =========================================================================
    # 2. WATERTIGHT REAR QUARTERS WITH MATHEMATICAL REAR WHEEL ARCH CUTOUT
    #    Y from -0.97 (rear door seam) -> -2.66 (tailgate corner)
    # =========================================================================
    rear_ys = [-0.97, -1.03, -1.14, -1.26, -1.39, -1.51, -1.63, -1.76, -1.88, -1.99, -2.24, -2.52, -2.65]
    for side in (-1, 1):
        stag = "L" if side == -1 else "R"
        q_rings = []
        for y in rear_ys:
            t = (-y - 0.97) / (2.65 - 0.97)
            tail_taper = 1.0 - max(0.0, (t - 0.82) / 0.18) ** 1.5 * 0.07
            wb = 0.97 * tail_taper
            wm = 1.032 * tail_taper
            wt = 0.995 * tail_taper
            zt = 1.280
            z_bot = arch_sill_height(y, axle_y=-1.51, axle_z=0.43, arch_r=0.475, base_z=0.33)
            z_mid = max(z_bot + 0.09, 0.83)
            ix = side * 0.68
            q_rings.append([
                (ix, y, z_bot + 0.02),
                (side * wb, y, z_bot),
                (side * wm, y, z_mid),
                (side * wt, y, zt),
                (ix, y, zt),
                (ix, y, z_mid),
            ])
        make_lofted_shell(
            f"PaintBody_RearQuarter_{stag}", q_rings, mats["paint"], closed_caps=True, subsurf_levels=1, parent=root, crease_ends=True
        )

        # Lower rocker sill + Power running board + Rear Door
        make_beveled_box(f"PaintBody_Rocker_{stag}", (0.18, 2.08, 0.15), (side * 0.93, -0.02, 0.35), mats["paint"], bevel=0.024, parent=root)
        make_beveled_box(f"RunningBoard_{stag}", (0.16, 2.00, 0.052), (side * 0.98, -0.02, 0.26), mats["black_matte"], bevel=0.014, parent=root)
        make_beveled_box(f"RunningBoardChrome_{stag}", (0.022, 1.96, 0.026), (side * 1.055, -0.02, 0.265), mats["chrome"], bevel=0.005, parent=root)

        make_beveled_box(f"PaintBody_RearDoor_{stag}", (0.13, 0.81, 0.89), (side * 0.96, -0.58, 0.835), mats["paint"], bevel=0.024, parent=root)
        make_beveled_box(f"Handle_Rear_{stag}", (0.042, 0.19, 0.036), (side * 1.032, -0.78, 1.14), mats["chrome"], bevel=0.01, parent=root)
        make_beveled_box(f"DoorTrimChrome_R_{stag}", (0.022, 0.78, 0.032), (side * 1.028, -0.58, 0.45), mats["chrome"], bevel=0.006, parent=root)

        # Clean Beveled Wheel Arch Flares + Dark Inner Wheel Wells
        for ax_name, ay in [("F", 1.56), ("R", -1.51)]:
            make_wheel_arch_flare(
                f"PaintBody_Arch_{ax_name}{stag}", side, ay, 0.43, 0.472, 0.538, 0.96, 1.046, mats["paint"], root, flat_top=0.96
            )
            bm_well = bmesh.new()
            bmesh.ops.create_cone(
                bm_well,
                cap_ends=True,
                segments=24,
                radius1=0.470,
                radius2=0.470,
                depth=0.46,
                matrix=Matrix.Translation((side * 0.70, ay, 0.43)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y'),
            )
            create_mesh_obj(f"WheelWell_{ax_name}{stag}", bm_well, mats["black_matte"], parent=root)

    # =========================================================================
    # 3. EXACT SHARED-CORNER GREENHOUSE (BELTLINE -> ROOF RAIL)
    #    ZERO POKING CORNERS ON ANY PILLAR OR WINDOW!
    # =========================================================================
    # Shared greenhouse coordinates (per side):
    # Beltline: X = side * 0.99, Z = 1.275 | Roof rail: X = side * 0.835, Z = 1.885
    xb, zb = 0.985, 1.275
    xr, zr = 0.835, 1.885
    yA_bot, yA_top = 0.81, 0.30
    yB = -0.17
    yC = -0.99
    yD_bot, yD_top = -2.60, -2.52

    # HINGED FRONT DOORS (Door_FL, Door_FR) + EXACT TRAPEZOIDAL FRONT WINDOW + MIRROR!
    for side in (-1, 1):
        tag = "FL" if side == -1 else "FR"
        mtag = "L" if side == -1 else "R"
        door = bpy.data.objects.new(f"Door_{tag}", None)
        bpy.context.collection.objects.link(door)
        door_origin = (side * 0.96, 0.81, 0.835)
        door.location = door_origin
        door.parent = root

        make_beveled_box(f"PaintBody_DoorSkin_{tag}", (0.13, 0.98, 0.89), (0.0, -0.49, 0.0), mats["paint"], bevel=0.024, parent=door)
        make_beveled_box(f"DoorTrimChrome_F_{tag}", (0.022, 0.94, 0.032), (side * 0.068, -0.49, -0.38), mats["chrome"], bevel=0.006, parent=door)
        make_beveled_box(f"DoorCard_{tag}", (0.07, 0.90, 0.74), (-side * 0.075, -0.49, -0.02), mats["leather"], bevel=0.02, parent=door)
        make_beveled_box(f"DoorWood_{tag}", (0.02, 0.82, 0.07), (-side * 0.11, -0.49, 0.24), mats["wood"], bevel=0.006, parent=door)
        make_beveled_box(f"DoorHandle_{tag}", (0.042, 0.19, 0.036), (side * 0.072, -0.74, 0.30), mats["chrome"], bevel=0.01, parent=door)
        make_beveled_box(f"BeltChrome_Door_{tag}", (0.024, 0.97, 0.024), (side * 0.032, -0.49, 0.44), mats["chrome"], bevel=0.004, parent=door)

        # EXACT Trapezoidal Front Door Window following the exact A-pillar slope (attached to Door)!
        make_quad_slab(
            f"Window_Door_{tag}",
            (side * (xb - 0.02), yA_bot - 0.06, zb),
            (side * (xb - 0.02), yB + 0.04, zb),
            (side * (xr - 0.01), yB + 0.04, zr - 0.04),
            (side * (xr - 0.01), yA_top - 0.05, zr - 0.04),
            (-side * 0.018, 0, 0),
            mats["glass_clear"],
            bevel=0.003,
            parent=door,
            local_offset=door_origin,
        )

        # Side Mirror Assembly (Mirror_L / Mirror_R)
        mirror = bpy.data.objects.new(f"Mirror_{mtag}", None)
        bpy.context.collection.objects.link(mirror)
        mirror.location = (side * 0.04, -0.15, 0.44)
        mirror.parent = door
        make_beveled_box(f"MirrorStalk_{mtag}", (0.09, 0.075, 0.048), (side * 0.045, 0, 0.01), mats["black_gloss"], bevel=0.01, parent=mirror)
        make_beveled_box(f"PaintBody_MirrorCap_{mtag}", (0.20, 0.12, 0.14), (side * 0.15, -0.02, 0.06), mats["paint"], bevel=0.03, parent=mirror)
        make_beveled_box(f"MirrorGlass_{mtag}", (0.17, 0.014, 0.115), (side * 0.15, -0.082, 0.06), mats["chrome"], bevel=0.004, parent=mirror)
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Indicator_{mtag}_Mir", (0.15, 0.016, 0.020), (side * 0.15, 0.044, 0.055), ind_mat, bevel=0.004, parent=mirror)

        # EXACT A, B, C, D Pillars built with shared beltline-to-roof corners!
        make_quad_slab(
            f"Pillar_A_{side}",
            (side * xb, yA_bot + 0.02, zb - 0.02),
            (side * xb, yA_bot - 0.09, zb - 0.02),
            (side * xr, yA_top - 0.08, zr),
            (side * xr, yA_top + 0.03, zr),
            (-side * 0.075, 0, 0),
            mats["paint"],
            bevel=0.014,
            parent=root,
        )
        make_quad_slab(
            f"Pillar_B_{side}",
            (side * (xb - 0.005), yB + 0.055, zb),
            (side * (xb - 0.005), yB - 0.055, zb),
            (side * (xr - 0.005), yB - 0.055, zr - 0.02),
            (side * (xr - 0.005), yB + 0.055, zr - 0.02),
            (-side * 0.06, 0, 0),
            mats["black_gloss"],
            bevel=0.008,
            parent=root,
        )
        make_quad_slab(
            f"Pillar_C_{side}",
            (side * (xb - 0.005), yC + 0.055, zb),
            (side * (xb - 0.005), yC - 0.055, zb),
            (side * (xr - 0.005), yC - 0.055, zr - 0.02),
            (side * (xr - 0.005), yC + 0.055, zr - 0.02),
            (-side * 0.06, 0, 0),
            mats["black_gloss"],
            bevel=0.008,
            parent=root,
        )
        make_quad_slab(
            f"Pillar_D_{side}",
            (side * xb, yD_bot + 0.22, zb),
            (side * xb, yD_bot, zb),
            (side * xr, yD_top, zr),
            (side * xr, yD_top + 0.20, zr),
            (-side * 0.08, 0, 0),
            mats["black_gloss"],
            bevel=0.012,
            parent=root,
        )

        # EXACT Rear Door & Rear Quarter Privacy Windows!
        make_quad_slab(
            f"Window_RearDoor_{side}",
            (side * (xb - 0.02), yB - 0.04, zb),
            (side * (xb - 0.02), yC + 0.04, zb),
            (side * (xr - 0.01), yC + 0.04, zr - 0.04),
            (side * (xr - 0.01), yB - 0.04, zr - 0.04),
            (-side * 0.018, 0, 0),
            mats["glass_tint"],
            bevel=0.003,
            parent=root,
        )
        make_quad_slab(
            f"Window_Quarter_{side}",
            (side * (xb - 0.02), yC - 0.04, zb),
            (side * (xb - 0.02), yD_bot + 0.20, zb),
            (side * (xr - 0.01), yD_top + 0.18, zr - 0.04),
            (side * (xr - 0.01), yC - 0.04, zr - 0.04),
            (-side * 0.018, 0, 0),
            mats["glass_tint"],
            bevel=0.003,
            parent=root,
        )
        # Chrome window upper & lower trim bars
        make_beveled_box(f"WindowChromeTop_{side}", (0.024, 2.78, 0.024), (side * (xr + 0.008), -1.10, zr - 0.02), mats["chrome"], bevel=0.004, parent=root)
        make_beveled_box(f"WindowChromeBot_{side}", (0.024, 2.38, 0.024), (side * (xb + 0.004), -1.36, zb), mats["chrome"], bevel=0.004, parent=root)

    # EXACT Flush Windshield connecting left & right A-pillars!
    make_quad_slab(
        "Glass_Windshield",
        (-xb + 0.06, yA_bot - 0.01, zb + 0.02),
        (xb - 0.06, yA_bot - 0.01, zb + 0.02),
        (xr - 0.04, yA_top + 0.01, zr - 0.02),
        (-xr + 0.04, yA_top + 0.01, zr - 0.02),
        (0, -0.022, 0),
        mats["glass_clear"],
        bevel=0.004,
        parent=root,
    )
    make_beveled_box("Wiper_L", (0.58, 0.025, 0.022), (-0.34, 0.86, 1.31), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-8)), parent=root)
    make_beveled_box("Wiper_R", (0.58, 0.025, 0.022), (0.32, 0.86, 1.31), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-6)), parent=root)

    # Long Authoritative Flat Escalade Roof Shell + Panoramic Sunroof + Roof Rails
    roof_rings = [
        [(-xr, yD_top, zr), (-0.42, yD_top, 1.925), (0.0, yD_top, 1.938), (0.42, yD_top, 1.925), (xr, yD_top, zr), (xr - 0.04, yD_top, zr - 0.055), (-xr + 0.04, yD_top, zr - 0.055)],
        [(-xr - 0.01, -1.50, zr + 0.01), (-0.44, -1.50, 1.940), (0.0, -1.50, 1.952), (0.44, -1.50, 1.940), (xr + 0.01, -1.50, zr + 0.01), (xr - 0.03, -1.50, zr - 0.05), (-xr + 0.03, -1.50, zr - 0.05)],
        [(-xr - 0.01, -0.45, zr + 0.012), (-0.44, -0.45, 1.944), (0.0, -0.45, 1.956), (0.44, -0.45, 1.944), (xr + 0.01, -0.45, zr + 0.012), (xr - 0.03, -0.45, zr - 0.05), (-xr + 0.03, -0.45, zr - 0.05)],
        [(-xr, yA_top, zr), (-0.42, yA_top, 1.934), (0.0, yA_top, 1.946), (0.42, yA_top, 1.934), (xr, yA_top, zr), (xr - 0.04, yA_top, zr - 0.055), (-xr + 0.04, yA_top, zr - 0.055)],
    ]
    make_lofted_shell("PaintBody_Roof", roof_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True)

    make_beveled_box("Glass_Sunroof", (1.22, 1.78, 0.025), (0, -0.72, 1.946), mats["glass_tint"], bevel=0.008, parent=root)
    make_beveled_box("SharkFin_Antenna", (0.055, 0.19, 0.072), (0, -2.08, 1.968), mats["paint"], bevel=0.014, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RoofRail_{side}", (0.042, 2.42, 0.048), (side * 0.74, -1.10, 1.952), mats["satin_metal"], bevel=0.012, parent=root)
    make_beveled_box("PaintBody_Spoiler", (1.68, 0.24, 0.088), (0, -2.62, 1.885), mats["paint"], bevel=0.022, parent=root)

    # Flush Upright Tailgate, Rear Glass & Rear Bumper
    make_beveled_box("PaintBody_Tailgate", (1.84, 0.16, 0.94), (0, -2.59, 0.82), mats["paint"], bevel=0.032, parent=root)
    make_beveled_box("PaintBody_RearBumper", (1.96, 0.24, 0.34), (0, -2.59, 0.49), mats["paint"], bevel=0.04, parent=root)
    make_beveled_box("RearBumper_Valance", (1.86, 0.14, 0.17), (0, -2.66, 0.36), mats["black_gloss"], bevel=0.025, parent=root)
    make_quad_slab(
        "Glass_RearWindow",
        (-xb + 0.14, yD_bot - 0.01, zb + 0.02),
        (xb - 0.14, yD_bot - 0.01, zb + 0.02),
        (xr - 0.06, yD_top - 0.01, zr - 0.03),
        (-xr + 0.06, yD_top - 0.01, zr - 0.03),
        (0, 0.022, 0),
        mats["glass_tint"],
        bevel=0.004,
        parent=root,
    )
    make_beveled_box("Tailgate_ChromeBar", (1.64, 0.038, 0.044), (0, -2.675, 1.24), mats["chrome"], bevel=0.008, parent=root)
    make_beveled_box("LicensePlate_Rear", (0.48, 0.018, 0.115), (0, -2.675, 0.84), mats["satin_metal"], bevel=0.004, parent=root)

    for sx in (-0.70, -0.52, 0.52, 0.70):
        make_beveled_box(f"Exhaust_{sx:.2f}", (0.13, 0.12, 0.072), (sx, -2.69, 0.35), mats["chrome"], bevel=0.014, parent=root)
        make_beveled_box(f"ExhaustIn_{sx:.2f}", (0.10, 0.04, 0.048), (sx, -2.745, 0.35), mats["black_matte"], bevel=0.004, parent=root)

    # =========================================================================
    # 4. SIGNATURE 2025 CADILLAC ESCALADE FRONT GRILLE, CREST & VERTICAL BLADE LEDS
    # =========================================================================
    make_beveled_box("PaintBody_FrontBumper", (1.94, 0.22, 0.32), (0, 2.58, 0.48), mats["paint"], bevel=0.045, parent=root)
    make_beveled_box("Escalade_GrilleBack", (1.16, 0.09, 0.58), (0, 2.64, 0.90), mats["black_gloss"], bevel=0.02, parent=root)

    frame_pts = [
        (-0.58, 2.685, 1.18),
        (0.58, 2.685, 1.18),
        (0.53, 2.685, 0.72),
        (0.0, 2.698, 0.58),
        (-0.53, 2.685, 0.72),
    ]
    for i in range(len(frame_pts)):
        p0 = Vector(frame_pts[i])
        p1 = Vector(frame_pts[(i + 1) % len(frame_pts)])
        mid = (p0 + p1) * 0.5
        d = p1 - p0
        ang = math.atan2(d.z, d.x)
        make_beveled_box(f"GrilleFrame_{i}", (d.length + 0.04, 0.048, 0.040), mid, mats["chrome"], bevel=0.01, rot=(0, -ang, 0), parent=root)

    for row in range(6):
        rz = 0.66 + row * 0.09
        row_w = 0.96 if row > 1 else 0.72 + row * 0.12
        make_beveled_box(f"GrilleH_{row}", (row_w, 0.028, 0.016), (0, 2.678, rz), mats["dark_alloy"], bevel=0.004, parent=root)
        for col in range(-5, 6):
            cx = col * 0.095
            if abs(cx) < row_w * 0.48:
                make_beveled_box(
                    f"GrilleCell_{row}_{col}",
                    (0.052, 0.032, 0.016),
                    (cx, 2.682, rz + 0.03),
                    mats["chrome"] if (row + col) % 2 == 0 else mats["black_gloss"],
                    bevel=0.004,
                    rot=(0, math.radians(24 if col >= 0 else -24), 0),
                    parent=root,
                )

    for ey, es in [(2.705, 1.0), (-2.688, 0.82)]:
        ez = 0.93 if ey > 0 else 1.13
        make_beveled_box(f"CadCrest_Frame_{ey:.1f}", (0.21 * es, 0.028, 0.115 * es), (0, ey, ez), mats["chrome"], bevel=0.008, parent=root)
        make_beveled_box(f"CadCrest_Gold_{ey:.1f}", (0.06 * es, 0.032, 0.04 * es), (-0.04 * es, ey, ez + 0.02 * es), mats["gold"], bevel=0.002, parent=root)
        make_beveled_box(f"CadCrest_Red_{ey:.1f}", (0.06 * es, 0.032, 0.04 * es), (0.04 * es, ey, ez + 0.02 * es), mats["red_badge"], bevel=0.002, parent=root)
        make_beveled_box(f"CadCrest_Blue_{ey:.1f}", (0.06 * es, 0.032, 0.04 * es), (0.04 * es, ey, ez - 0.02 * es), mats["blue_badge"], bevel=0.002, parent=root)
        make_beveled_box(f"CadCrest_Blk_{ey:.1f}", (0.06 * es, 0.032, 0.04 * es), (-0.04 * es, ey, ez - 0.02 * es), mats["black_gloss"], bevel=0.002, parent=root)

    make_beveled_box("FrontLowerIntake", (1.28, 0.09, 0.18), (0, 2.66, 0.43), mats["black_matte"], bevel=0.018, parent=root)
    make_beveled_box("FrontSkidTrim", (1.36, 0.07, 0.045), (0, 2.675, 0.34), mats["satin_metal"], bevel=0.01, parent=root)

    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_DRL_Brow_{side}", (0.34, 0.06, 0.038), (side * 0.74, 2.645, 1.15), mats["drl"], bevel=0.008, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_F", (0.28, 0.062, 0.024), (side * 0.75, 2.650, 1.115), ind_mat, bevel=0.005, parent=root)
        make_beveled_box(f"HeadlampBezel_{side}", (0.14, 0.09, 0.56), (side * 0.84, 2.625, 0.76), mats["black_gloss"], bevel=0.018, parent=root)
        make_beveled_box(f"Light_DRL_Vert_{side}", (0.034, 0.055, 0.50), (side * 0.885, 2.658, 0.76), mats["drl"], bevel=0.008, parent=root)
        for p_idx, pz in enumerate([0.92, 0.78, 0.64]):
            make_beveled_box(f"Light_Headlight_{side}_{p_idx}", (0.062, 0.050, 0.088), (side * 0.818, 2.655, pz), mats["headlight"], bevel=0.012, parent=root)

    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"TaillampBezel_{side}", (0.12, 0.11, 1.06), (side * 0.89, -2.60, 1.24), mats["black_gloss"], bevel=0.02, parent=root)
        make_beveled_box(f"Light_Taillight_{side}", (0.052, 0.058, 0.98), (side * 0.915, -2.645, 1.24), mats["taillight"], bevel=0.012, parent=root)
        make_beveled_box(f"Light_Brake_{side}", (0.046, 0.060, 0.42), (side * 0.87, -2.648, 1.05), mats["brake"], bevel=0.01, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.040, 0.060, 0.24), (side * 0.87, -2.648, 1.48), ind_mat, bevel=0.008, parent=root)
        make_beveled_box(f"Light_Reverse_{side}", (0.044, 0.060, 0.14), (side * 0.87, -2.648, 0.74), mats["reverse"], bevel=0.008, parent=root)
    make_beveled_box("Light_Brake_CHMSL", (0.58, 0.036, 0.030), (0, -2.725, 1.885), mats["brake"], bevel=0.006, parent=root)

    # =========================================================================
    # 5. FULL MODELED INTERIOR — 55" CURVED OLED COCKPIT FRAMED FOR DRIVER POV!
    # =========================================================================
    make_beveled_box("Interior_Floor", (1.68, 3.25, 0.08), (0, -0.85, 0.44), mats["carpet"], bevel=0.01, parent=root)
    # Sculpted low-profile upper dash pad so the full 55" curved OLED gleams cleanly above it!
    make_beveled_box("Interior_DashUpper", (1.66, 0.48, 0.18), (0, 0.68, 1.09), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_DashLower", (1.64, 0.44, 0.30), (0, 0.64, 0.84), mats["leather"], bevel=0.03, parent=root)
    make_beveled_box("Interior_DashWood", (1.60, 0.06, 0.07), (0, 0.42, 1.02), mats["wood"], bevel=0.01, parent=root)

    # 55-inch Pillar-to-Pillar Curved OLED Display (prominently visible over steering wheel!)
    oled_rings = []
    oled_segs = 18
    for i in range(oled_segs + 1):
        t = i / oled_segs
        ang = (t - 0.5) * 0.34
        x = (t - 0.5) * 1.50
        y = 0.50 + math.cos(ang) * 0.08
        oled_rings.append([
            (x, y, 1.15),
            (x, y - 0.018, 1.15),
            (x, y - 0.018, 1.35),
            (x, y, 1.35),
        ])
    make_lofted_shell("Interior_Display_OLED55", oled_rings, mats["screen"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True, crease_ends=False)
    make_beveled_box("Interior_OLEDBezel", (1.54, 0.04, 0.022), (0, 0.56, 1.142), mats["satin_metal"], bevel=0.005, parent=root)

    make_beveled_box("Interior_Console", (0.38, 1.26, 0.44), (0, -0.14, 0.72), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_ConsoleTop", (0.32, 0.68, 0.04), (0, 0.12, 0.945), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_Armrest", (0.36, 0.52, 0.09), (0, -0.44, 0.96), mats["leather"], bevel=0.03, parent=root)
    make_beveled_box("Interior_RotaryDial", (0.068, 0.068, 0.035), (0, 0.18, 0.975), mats["chrome"], bevel=0.01, parent=root)

    # Steering wheel perfectly centered in driver POV below windshield horizon & framing OLED!
    make_beveled_box("SteeringColumn", (0.105, 0.34, 0.105), (-0.46, 0.48, 1.14), mats["black_matte"], bevel=0.02, rot=(math.radians(-20), 0, 0), parent=root)
    build_steering_wheel((-0.46, 0.32, 1.22), mats["leather_dark"], mats["satin_metal"], mats["gold"], parent=root, radius=0.188)

    make_beveled_box("Interior_RearviewMirror", (0.24, 0.035, 0.068), (0, 0.44, 1.74), mats["black_gloss"], bevel=0.01, parent=root)

    build_luxury_seat("Seat_Driver", (-0.46, -0.22, 0.56), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Passenger", (0.46, -0.22, 0.56), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Row2_L", (-0.46, -1.16, 0.58), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Row2_R", (0.46, -1.16, 0.58), mats["leather"], mats["satin_metal"], root)
    make_beveled_box("Seat_Row3_Bench", (1.34, 0.48, 0.16), (0, -2.02, 0.64), mats["leather"], bevel=0.04, parent=root)
    make_beveled_box("Seat_Row3_Back", (1.34, 0.14, 0.56), (0, -2.26, 0.96), mats["leather"], bevel=0.04, rot=(math.radians(12), 0, 0), parent=root)

    # =========================================================================
    # 6. FOUR 24-INCH ESCALADE WHEELS, RED CALIPERS & FORGED SUSPENSION ARMS
    # =========================================================================
    wheel_z = 0.425
    for prefix, pos_bl, is_left in [
        ("FL", (-0.88, 1.56, wheel_z), True),
        ("FR", (0.88, 1.56, wheel_z), False),
        ("RL", (-0.88, -1.51, wheel_z), True),
        ("RR", (0.88, -1.51, wheel_z), False),
    ]:
        build_luxury_wheel_and_brakes(
            prefix=prefix,
            pos_bl=pos_bl,
            radius=0.425,
            width=0.285,
            spoke_count=12,
            spoke_style="turbine",
            is_left=is_left,
            mats=mats,
            caliper_mat=mats["caliper_red"],
            parent=root,
        )

    return root


if __name__ == "__main__":
    out_dir = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/content/out"
    os.makedirs(out_dir, exist_ok=True)
    root = build_escalade()
    apply_all_modifiers_and_export(
        root,
        os.path.join(out_dir, "escalade_lod0.glb"),
        os.path.join(out_dir, "escalade_lod1.glb"),
    )
    render_studio_turntable(
        os.path.join(out_dir, "escalade_preview.png"),
        cam_loc=(4.9, 5.8, 2.05),
        target=(0.0, 0.0, 1.04),
        cockpit_eye=(-0.46, -0.06, 1.48),
    )
    print("SUCCESS: Cadillac Escalade V3 Watertight LOD0, LOD1 & 3-angle previews exported!")
