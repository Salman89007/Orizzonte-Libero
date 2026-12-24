"""
Colab Blender 4.2 LTS Showroom V2 Sculpt — 2025 CADILLAC ESCALADE SPORT PLATINUM
5.382m L x 2.059m W x 1.948m H, Wheelbase 3.071m.
Fixes & Upgrades in V2:
  - Boolean-cut concentric front & rear wheel wells (ZERO tire/fender intersection!)
  - Fixed inward greenhouse tumblehome on ALL side glass, pillars & mirrors (-side * angle)
  - Crisp flush panel shut-lines with creased loft ends (ZERO subsurf end-pillow gaps!)
  - Sculpted hood creases directly integrated into Class-A hood loft
  - Flush recessed 2025 Escalade shield grille, multi-color Cadillac crest, stacked vertical LED blades,
    full-height vertical rear LED taillight blades & 55-inch curved OLED cockpit!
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
    make_lofted_shell,
    make_wheel_arch_flare,
    carve_wheel_wells,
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
        interior_leather=(0.09, 0.088, 0.096, 1.0),  # Obsidian Semi-Aniline Leather
    )

    root = bpy.data.objects.new("Cadillac_Escalade_2025", None)
    bpy.context.collection.objects.link(root)

    # =========================================================================
    # 1. CLASS-A SCULPTED FRONT CLIP + INTEGRATED HOOD CREASES (Y: +0.80 -> +2.68)
    # =========================================================================
    def escalade_hood_ring(y, wb, wm, wt, zb, zm, zt, hood_z, crease_h=0.042):
        return [
            (-wb * 0.78, y, zb),
            (-wb, y, zb + 0.07),
            (-wm, y, zm),
            (-wt, y, zt),
            (-wt * 0.80, y, hood_z),
            (-wt * 0.42, y, hood_z + crease_h * 0.85),  # Sculpted outer hood character ridge
            (0.0, y, hood_z + crease_h),               # Center Cadillac crown spine
            (wt * 0.42, y, hood_z + crease_h * 0.85),
            (wt * 0.80, y, hood_z),
            (wt, y, zt),
            (wm, y, zm),
            (wb, y, zb + 0.07),
            (wb * 0.78, y, zb),
            (0.0, y, zb - 0.015),
        ]

    hood_rings = [
        escalade_hood_ring(0.81, 0.96, 1.025, 0.99, 0.31, 0.82, 1.27, 1.34, 0.045),
        escalade_hood_ring(1.08, 0.97, 1.032, 0.995, 0.31, 0.82, 1.27, 1.35, 0.050),
        escalade_hood_ring(1.56, 0.97, 1.040, 1.00, 0.32, 0.83, 1.26, 1.34, 0.052),  # Front axle
        escalade_hood_ring(2.16, 0.96, 1.028, 0.985, 0.31, 0.82, 1.24, 1.31, 0.046),
        escalade_hood_ring(2.56, 0.90, 0.995, 0.955, 0.31, 0.80, 1.21, 1.26, 0.036),
        escalade_hood_ring(2.67, 0.80, 0.915, 0.885, 0.33, 0.79, 1.18, 1.21, 0.022),  # Bold vertical Escalade fascia
    ]
    front_clip = make_lofted_shell(
        "PaintBody_FrontClip", hood_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True
    )
    # Carve razor-clean concentric front wheel wells out of FrontClip!
    carve_wheel_wells(front_clip, [(-0.88, 1.56, 0.44), (0.88, 1.56, 0.44)], well_radius=0.475, well_depth=0.68)

    # =========================================================================
    # 2. SCULPTED REAR QUARTERS + WRAP-AROUND REAR BUMPER (Y: -0.96 -> -2.67)
    # =========================================================================
    for side in (-1, 1):
        stag = "L" if side == -1 else "R"
        q_stations = [
            (-0.98, 0.96, 1.025, 0.99, 0.31, 0.82, 1.275),
            (-1.51, 0.97, 1.040, 1.00, 0.32, 0.83, 1.28),  # Rear axle
            (-2.08, 0.96, 1.030, 0.99, 0.32, 0.83, 1.28),
            (-2.54, 0.93, 1.00, 0.96, 0.34, 0.83, 1.278),
            (-2.66, 0.88, 0.95, 0.92, 0.36, 0.83, 1.275),
        ]
        q_rings = []
        for y, wb, wm, wt, zb, zm, zt in q_stations:
            ix = side * 0.78
            q_rings.append([
                (ix, y, zb + 0.03),
                (side * wb, y, zb),
                (side * wm, y, zm),
                (side * wt, y, zt),
                (ix, y, zt),
                (ix, y, zm),
            ])
        rq_obj = make_lofted_shell(
            f"PaintBody_RearQuarter_{stag}", q_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True
        )
        # Carve razor-clean rear wheel well!
        carve_wheel_wells(rq_obj, [(side * 0.88, -1.51, 0.44)], well_radius=0.475, well_depth=0.68)

        # Lower rocker sill + Luxury power running board with chrome edge strip
        make_beveled_box(f"PaintBody_Rocker_{stag}", (0.18, 2.15, 0.16), (side * 0.93, 0.02, 0.36), mats["paint"], bevel=0.025, parent=root)
        make_beveled_box(f"RunningBoard_{stag}", (0.16, 2.02, 0.055), (side * 0.98, 0.02, 0.265), mats["black_matte"], bevel=0.014, parent=root)
        make_beveled_box(f"RunningBoardChrome_{stag}", (0.024, 1.98, 0.026), (side * 1.055, 0.02, 0.27), mats["chrome"], bevel=0.005, parent=root)

        # Rear side door (Y: -0.18 -> -0.99, matching Front Door seamlessly!)
        make_beveled_box(f"PaintBody_RearDoor_{stag}", (0.13, 0.81, 0.88), (side * 0.96, -0.59, 0.83), mats["paint"], bevel=0.026, parent=root)
        make_beveled_box(f"Handle_Rear_{stag}", (0.042, 0.19, 0.036), (side * 1.032, -0.78, 1.14), mats["chrome"], bevel=0.01, parent=root)
        make_beveled_box(f"DoorTrimChrome_R_{stag}", (0.022, 0.78, 0.032), (side * 1.028, -0.59, 0.46), mats["chrome"], bevel=0.006, parent=root)

        # Clean beveled Wheel Arch Eyebrow Flares + Dark Inner Wheel Well Liners
        for ax_name, ay in [("F", 1.56), ("R", -1.51)]:
            make_wheel_arch_flare(
                f"PaintBody_Arch_{ax_name}{stag}", side, ay, 0.44, 0.470, 0.535, 0.96, 1.045, mats["paint"], root, flat_top=0.95
            )
            bm_well = bmesh.new()
            bmesh.ops.create_cone(
                bm_well,
                cap_ends=True,
                segments=24,
                radius1=0.472,
                radius2=0.472,
                depth=0.44,
                matrix=Matrix.Translation((side * 0.66, ay, 0.44)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y'),
            )
            create_mesh_obj(f"WheelWell_{ax_name}{stag}", bm_well, mats["black_matte"], parent=root)

    # =========================================================================
    # 3. HINGED FRONT LUXURY DOORS (Door_FL, Door_FR) + POWER MIRRORS (Mirror_L/R)
    #    FIXED INWARD TUMBLEHOME ANGLE: (-side * 11 deg)!
    # =========================================================================
    tumble = math.radians(11.0)
    for side in (-1, 1):
        tag = "FL" if side == -1 else "FR"
        mtag = "L" if side == -1 else "R"
        door = bpy.data.objects.new(f"Door_{tag}", None)
        bpy.context.collection.objects.link(door)
        # Pivot cleanly at front fender seam (y = +0.81), extending to -0.17 (1.0m door)
        door.location = (side * 0.96, 0.81, 0.83)
        door.parent = root

        make_beveled_box(f"PaintBody_DoorSkin_{tag}", (0.13, 0.98, 0.88), (0.0, -0.49, 0.0), mats["paint"], bevel=0.026, parent=door)
        make_beveled_box(f"DoorTrimChrome_F_{tag}", (0.022, 0.94, 0.032), (side * 0.068, -0.49, -0.37), mats["chrome"], bevel=0.006, parent=door)
        make_beveled_box(f"DoorCard_{tag}", (0.07, 0.90, 0.74), (-side * 0.075, -0.49, -0.02), mats["leather"], bevel=0.02, parent=door)
        make_beveled_box(f"DoorWood_{tag}", (0.02, 0.82, 0.07), (-side * 0.11, -0.49, 0.24), mats["wood"], bevel=0.006, parent=door)
        make_beveled_box(f"DoorHandle_{tag}", (0.042, 0.19, 0.036), (side * 0.072, -0.74, 0.31), mats["chrome"], bevel=0.01, parent=door)

        # Front door glass leaning INWARD (-side * tumble) matching A/B pillars cleanly!
        make_beveled_box(
            f"Window_Door_{tag}",
            (0.018, 0.88, 0.56),
            (-side * 0.045, -0.52, 0.70),
            mats["glass_clear"],
            bevel=0.004,
            rot=(0, -side * tumble, 0),
            parent=door,
        )
        make_beveled_box(f"BeltChrome_Door_{tag}", (0.026, 0.97, 0.024), (side * 0.032, -0.49, 0.44), mats["chrome"], bevel=0.004, parent=door)

        # Side Mirror Assembly (Mirror_L / Mirror_R)
        mirror = bpy.data.objects.new(f"Mirror_{mtag}", None)
        bpy.context.collection.objects.link(mirror)
        mirror.location = (side * 0.04, -0.14, 0.44)
        mirror.parent = door

        make_beveled_box(f"MirrorStalk_{mtag}", (0.09, 0.075, 0.05), (side * 0.045, 0, 0.01), mats["black_gloss"], bevel=0.01, parent=mirror)
        make_beveled_box(f"PaintBody_MirrorCap_{mtag}", (0.20, 0.12, 0.14), (side * 0.15, -0.02, 0.06), mats["paint"], bevel=0.03, parent=mirror)
        make_beveled_box(f"MirrorGlass_{mtag}", (0.17, 0.014, 0.115), (side * 0.15, -0.082, 0.06), mats["chrome"], bevel=0.004, parent=mirror)
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Indicator_{mtag}_Mir", (0.15, 0.016, 0.020), (side * 0.15, 0.044, 0.055), ind_mat, bevel=0.004, parent=mirror)

    # =========================================================================
    # 4. AUTHORITATIVE FLAT ESCALADE ROOF, FLUSH GREENHOUSE & VERTICAL TAILGATE
    # =========================================================================
    roof_rings = [
        [(-0.83, -2.56, 1.885), (-0.42, -2.56, 1.925), (0.0, -2.56, 1.938), (0.42, -2.56, 1.925), (0.83, -2.56, 1.885), (0.79, -2.56, 1.825), (-0.79, -2.56, 1.825)],
        [(-0.85, -1.55, 1.895), (-0.44, -1.55, 1.938), (0.0, -1.55, 1.950), (0.44, -1.55, 1.938), (0.85, -1.55, 1.895), (0.81, -1.55, 1.835), (-0.81, -1.55, 1.835)],
        [(-0.85, -0.45, 1.900), (-0.44, -0.45, 1.942), (0.0, -0.45, 1.955), (0.44, -0.45, 1.942), (0.85, -0.45, 1.900), (0.81, -0.45, 1.840), (-0.81, -0.45, 1.840)],
        [(-0.82, 0.30, 1.890), (-0.42, 0.30, 1.935), (0.0, 0.30, 1.948), (0.42, 0.30, 1.935), (0.82, 0.30, 1.890), (0.78, 0.30, 1.830), (-0.78, 0.30, 1.830)],
    ]
    make_lofted_shell("PaintBody_Roof", roof_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True)

    make_beveled_box("Glass_Sunroof", (1.24, 1.78, 0.025), (0, -0.72, 1.946), mats["glass_tint"], bevel=0.008, parent=root)
    make_beveled_box("SharkFin_Antenna", (0.055, 0.19, 0.072), (0, -2.08, 1.968), mats["paint"], bevel=0.014, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RoofRail_{side}", (0.042, 2.42, 0.048), (side * 0.74, -1.10, 1.952), mats["satin_metal"], bevel=0.012, parent=root)

    make_beveled_box("PaintBody_Spoiler", (1.68, 0.24, 0.088), (0, -2.62, 1.88), mats["paint"], bevel=0.022, parent=root)

    # Flush Pillars & Privacy Windows — ALL leaning INWARD (-side * tumble)
    for side in (-1, 1):
        make_beveled_box(
            f"Pillar_A_{side}",
            (0.085, 0.095, 0.80),
            (side * 0.895, 0.56, 1.58),
            mats["paint"],
            bevel=0.018,
            rot=(math.radians(38), -side * tumble, 0),
            parent=root,
        )
        make_beveled_box(f"Pillar_B_{side}", (0.068, 0.125, 0.61), (side * 0.90, -0.18, 1.57), mats["black_gloss"], bevel=0.012, rot=(0, -side * tumble, 0), parent=root)
        make_beveled_box(f"Pillar_C_{side}", (0.068, 0.125, 0.61), (side * 0.90, -1.04, 1.57), mats["black_gloss"], bevel=0.012, rot=(0, -side * tumble, 0), parent=root)
        make_beveled_box(f"Pillar_D_{side}", (0.085, 0.20, 0.64), (side * 0.89, -2.52, 1.57), mats["black_gloss"], bevel=0.016, rot=(math.radians(-6), -side * tumble, 0), parent=root)

        make_beveled_box(f"Window_RearDoor_{side}", (0.018, 0.84, 0.55), (side * 0.905, -0.61, 1.56), mats["glass_tint"], bevel=0.004, rot=(0, -side * tumble, 0), parent=root)
        make_beveled_box(f"Window_Quarter_{side}", (0.018, 1.38, 0.55), (side * 0.90, -1.78, 1.56), mats["glass_tint"], bevel=0.004, rot=(0, -side * tumble, 0), parent=root)
        make_beveled_box(f"WindowChromeTop_{side}", (0.026, 2.84, 0.026), (side * 0.845, -1.10, 1.86), mats["chrome"], bevel=0.004, parent=root)
        make_beveled_box(f"WindowChromeBot_{side}", (0.026, 2.40, 0.026), (side * 0.97, -1.39, 1.275), mats["chrome"], bevel=0.004, parent=root)

    # Clear Sloped Windshield + Wipers
    make_beveled_box(
        "Glass_Windshield",
        (1.68, 0.022, 0.86),
        (0.0, 0.56, 1.58),
        mats["glass_clear"],
        bevel=0.006,
        rot=(math.radians(39), 0, 0),
        parent=root,
    )
    make_beveled_box("Wiper_L", (0.58, 0.025, 0.022), (-0.34, 0.86, 1.31), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-8)), parent=root)
    make_beveled_box("Wiper_R", (0.58, 0.025, 0.022), (0.32, 0.86, 1.31), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-6)), parent=root)

    # Flush Upright Tailgate, Full Rear Bumper & Valance
    make_beveled_box("PaintBody_Tailgate", (1.84, 0.16, 0.94), (0, -2.59, 0.82), mats["paint"], bevel=0.032, parent=root)
    make_beveled_box("PaintBody_RearBumper", (1.96, 0.24, 0.34), (0, -2.59, 0.49), mats["paint"], bevel=0.04, parent=root)
    make_beveled_box("RearBumper_Valance", (1.86, 0.14, 0.17), (0, -2.66, 0.36), mats["black_gloss"], bevel=0.025, parent=root)
    make_beveled_box(
        "Glass_RearWindow",
        (1.60, 0.022, 0.58),
        (0, -2.59, 1.57),
        mats["glass_tint"],
        bevel=0.005,
        rot=(math.radians(-6), 0, 0),
        parent=root,
    )
    make_beveled_box("Tailgate_ChromeBar", (1.64, 0.038, 0.044), (0, -2.675, 1.24), mats["chrome"], bevel=0.008, parent=root)
    make_beveled_box("LicensePlate_Rear", (0.48, 0.018, 0.115), (0, -2.675, 0.84), mats["satin_metal"], bevel=0.004, parent=root)

    # Quad Rectangular Chrome Exhaust Tips
    for sx in (-0.70, -0.52, 0.52, 0.70):
        make_beveled_box(f"Exhaust_{sx:.2f}", (0.13, 0.12, 0.072), (sx, -2.69, 0.35), mats["chrome"], bevel=0.014, parent=root)
        make_beveled_box(f"ExhaustIn_{sx:.2f}", (0.10, 0.04, 0.048), (sx, -2.745, 0.35), mats["black_matte"], bevel=0.004, parent=root)

    # =========================================================================
    # 5. SIGNATURE 2025 CADILLAC ESCALADE FRONT GRILLE, CREST & VERTICAL BLADE LEDS
    #    Flush integrated into the front fascia!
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
        make_beveled_box(
            f"GrilleFrame_{i}",
            (d.length + 0.04, 0.048, 0.040),
            mid,
            mats["chrome"],
            bevel=0.01,
            rot=(0, -ang, 0),
            parent=root,
        )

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

    # Flush Stacked Vertical LED Blade Headlights + Horizontal Brow DRLs
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_DRL_Brow_{side}", (0.34, 0.06, 0.038), (side * 0.74, 2.645, 1.15), mats["drl"], bevel=0.008, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_F", (0.28, 0.062, 0.024), (side * 0.75, 2.650, 1.115), ind_mat, bevel=0.005, parent=root)
        make_beveled_box(f"HeadlampBezel_{side}", (0.14, 0.09, 0.56), (side * 0.84, 2.625, 0.76), mats["black_gloss"], bevel=0.018, parent=root)
        make_beveled_box(f"Light_DRL_Vert_{side}", (0.034, 0.055, 0.50), (side * 0.885, 2.658, 0.76), mats["drl"], bevel=0.008, parent=root)
        for p_idx, pz in enumerate([0.92, 0.78, 0.64]):
            make_beveled_box(f"Light_Headlight_{side}_{p_idx}", (0.062, 0.050, 0.088), (side * 0.818, 2.655, pz), mats["headlight"], bevel=0.012, parent=root)

    # Flush Towering Vertical Rear Taillight Blades
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"TaillampBezel_{side}", (0.12, 0.11, 1.06), (side * 0.89, -2.60, 1.24), mats["black_gloss"], bevel=0.02, parent=root)
        make_beveled_box(f"Light_Taillight_{side}", (0.052, 0.058, 0.98), (side * 0.915, -2.645, 1.24), mats["taillight"], bevel=0.012, parent=root)
        make_beveled_box(f"Light_Brake_{side}", (0.046, 0.060, 0.42), (side * 0.87, -2.648, 1.05), mats["brake"], bevel=0.01, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.040, 0.060, 0.24), (side * 0.87, -2.648, 1.48), ind_mat, bevel=0.008, parent=root)
        make_beveled_box(f"Light_Reverse_{side}", (0.044, 0.060, 0.14), (side * 0.87, -2.648, 0.74), mats["reverse"], bevel=0.008, parent=root)
    make_beveled_box("Light_Brake_CHMSL", (0.58, 0.036, 0.030), (0, -2.725, 1.88), mats["brake"], bevel=0.006, parent=root)

    # =========================================================================
    # 6. FULL MODELED INTERIOR — 55" CURVED OLED COCKPIT & 3-ROW SEATS
    # =========================================================================
    make_beveled_box("Interior_Floor", (1.68, 3.25, 0.08), (0, -0.85, 0.44), mats["carpet"], bevel=0.01, parent=root)
    make_beveled_box("Interior_DashUpper", (1.68, 0.56, 0.24), (0, 0.64, 1.15), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_DashLower", (1.64, 0.48, 0.34), (0, 0.62, 0.86), mats["leather"], bevel=0.03, parent=root)
    make_beveled_box("Interior_DashWood", (1.62, 0.06, 0.075), (0, 0.37, 1.04), mats["wood"], bevel=0.01, parent=root)

    oled_rings = []
    oled_segs = 16
    for i in range(oled_segs + 1):
        t = i / oled_segs
        ang = (t - 0.5) * 0.32
        x = (t - 0.5) * 1.48
        y = 0.48 + math.cos(ang) * 0.08
        oled_rings.append([
            (x, y, 1.11),
            (x, y - 0.016, 1.11),
            (x, y - 0.016, 1.29),
            (x, y, 1.29),
        ])
    make_lofted_shell("Interior_Display_OLED55", oled_rings, mats["screen"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True, crease_ends=False)
    make_beveled_box("Interior_OLEDBezel", (1.52, 0.04, 0.022), (0, 0.54, 1.105), mats["satin_metal"], bevel=0.005, parent=root)

    make_beveled_box("Interior_Console", (0.38, 1.26, 0.44), (0, -0.14, 0.72), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_ConsoleTop", (0.32, 0.68, 0.04), (0, 0.12, 0.945), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_Armrest", (0.36, 0.52, 0.09), (0, -0.44, 0.96), mats["leather"], bevel=0.03, parent=root)
    make_beveled_box("Interior_RotaryDial", (0.068, 0.068, 0.035), (0, 0.18, 0.975), mats["chrome"], bevel=0.01, parent=root)

    make_beveled_box("SteeringColumn", (0.11, 0.34, 0.11), (-0.46, 0.54, 1.08), mats["black_matte"], bevel=0.02, rot=(math.radians(-22), 0, 0), parent=root)
    build_steering_wheel((-0.46, 0.39, 1.16), mats["leather_dark"], mats["satin_metal"], mats["gold"], parent=root, radius=0.19)

    make_beveled_box("Interior_RearviewMirror", (0.24, 0.035, 0.068), (0, 0.44, 1.74), mats["black_gloss"], bevel=0.01, parent=root)

    build_luxury_seat("Seat_Driver", (-0.46, -0.18, 0.56), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Passenger", (0.46, -0.18, 0.56), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Row2_L", (-0.46, -1.16, 0.58), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Row2_R", (0.46, -1.16, 0.58), mats["leather"], mats["satin_metal"], root)
    make_beveled_box("Seat_Row3_Bench", (1.34, 0.48, 0.16), (0, -2.02, 0.64), mats["leather"], bevel=0.04, parent=root)
    make_beveled_box("Seat_Row3_Back", (1.34, 0.14, 0.56), (0, -2.26, 0.96), mats["leather"], bevel=0.04, rot=(math.radians(12), 0, 0), parent=root)

    # =========================================================================
    # 7. FOUR 24-INCH ESCALADE WHEELS, RED CALIPERS & FORGED SUSPENSION ARMS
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
        cam_loc=(4.9, 5.8, 2.08),
        target=(0.0, 0.0, 1.04),
        cockpit_eye=(-0.46, 0.04, 1.44),
    )
    print("SUCCESS: Cadillac Escalade V2 LOD0, LOD1 & 3-angle Cycles previews exported!")
