"""
Colab Blender 4.2 LTS Showroom V2 Sculpt — LEXUS LX 600 ULTRA LUXURY (J310)
5.100m L x 1.990m W x 1.895m H, Wheelbase 2.850m.
Fixes & Upgrades in V2:
  - Boolean-cut concentric front & rear wheel wells (ZERO tire/fender intersection!)
  - Fixed inward greenhouse tumblehome on ALL side windows, pillars & sleek D-pillar (-side * 12.5 deg)
  - Crisp flush panel shut-lines with creased loft ends
  - Unmistakable sculpted twin-power-dome hood + 7-bar floating Lexus Spindle Grille
  - Sleek integrated Triple-Beam LED headlights, L-arrowhead DRLs, full-width rear L-blade lightbar,
    and Sunflare Tan Tazuna dual-screen cockpit!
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


def build_lx600():
    reset_scene()
    mats = create_common_materials(
        paint_rgba=(0.24, 0.27, 0.31, 1.0),       # Manganese Luster Metallic
        interior_leather=(0.44, 0.24, 0.13, 1.0),  # Sunflare Tan Semi-Aniline Leather
    )

    root = bpy.data.objects.new("Lexus_LX600_J310", None)
    bpy.context.collection.objects.link(root)

    # =========================================================================
    # 1. SCULPTED LX 600 FRONT CLIP WITH TWIN HOOD POWER DOMES & CENTER CHANNEL
    # =========================================================================
    def lx_hood_ring(y, wb, wm, wt, zb, zm, zt, dome_h, valley_drop):
        return [
            (-wb * 0.74, y, zb),
            (-wb, y, zb + 0.08),
            (-wm, y, zm),
            (-wt, y, zt),
            (-wt * 0.62, y, zt + dome_h),
            (-wt * 0.22, y, zt + dome_h * 0.85),
            (0.0, y, zt + dome_h - valley_drop),  # Signature LX 600 center valley crease!
            (wt * 0.22, y, zt + dome_h * 0.85),
            (wt * 0.62, y, zt + dome_h),
            (wt, y, zt),
            (wm, y, zm),
            (wb, y, zb + 0.08),
            (wb * 0.74, y, zb),
            (0.0, y, zb - 0.015),
        ]

    hood_rings = [
        lx_hood_ring(0.73, 0.92, 0.985, 0.955, 0.31, 0.81, 1.25, 0.060, 0.036),
        lx_hood_ring(0.98, 0.93, 0.995, 0.960, 0.31, 0.81, 1.25, 0.088, 0.054),
        lx_hood_ring(1.43, 0.94, 1.010, 0.965, 0.32, 0.82, 1.24, 0.100, 0.062),  # Front axle
        lx_hood_ring(2.04, 0.92, 0.990, 0.950, 0.32, 0.81, 1.22, 0.092, 0.058),
        lx_hood_ring(2.42, 0.86, 0.960, 0.915, 0.32, 0.79, 1.19, 0.068, 0.042),
        lx_hood_ring(2.53, 0.75, 0.875, 0.840, 0.34, 0.77, 1.15, 0.032, 0.018),
    ]
    front_clip = make_lofted_shell(
        "PaintBody_FrontClip", hood_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True
    )
    carve_wheel_wells(front_clip, [(-0.845, 1.43, 0.42), (0.845, 1.43, 0.42)], well_radius=0.455, well_depth=0.66)

    # =========================================================================
    # 2. MUSCULAR REAR QUARTERS + WRAP-AROUND REAR BUMPER
    # =========================================================================
    for side in (-1, 1):
        tag = "L" if side == -1 else "R"
        q_stations = [
            (-0.96, 0.92, 0.990, 0.960, 0.31, 0.81, 1.26),
            (-1.42, 0.94, 1.015, 0.975, 0.32, 0.84, 1.285),  # Muscular flared rear haunch
            (-1.98, 0.92, 0.985, 0.950, 0.34, 0.84, 1.29),
            (-2.42, 0.87, 0.940, 0.905, 0.36, 0.84, 1.28),
            (-2.53, 0.80, 0.880, 0.855, 0.38, 0.83, 1.27),
        ]
        q_rings = []
        for y, wb, wm, wt, zb, zm, zt in q_stations:
            ix = side * 0.75
            q_rings.append([
                (ix, y, zb + 0.03),
                (side * wb, y, zb),
                (side * wm, y, zm),
                (side * wt, y, zt),
                (ix, y, zt),
                (ix, y, zm),
            ])
        rq_obj = make_lofted_shell(
            f"PaintBody_RearQuarter_{tag}", q_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True
        )
        carve_wheel_wells(rq_obj, [(side * 0.845, -1.42, 0.42)], well_radius=0.455, well_depth=0.66)

        make_beveled_box(f"PaintBody_Rocker_{tag}", (0.17, 2.02, 0.16), (side * 0.89, 0.0, 0.35), mats["paint"], bevel=0.025, parent=root)
        make_beveled_box(f"SideStep_{tag}", (0.15, 1.90, 0.055), (side * 0.95, 0.0, 0.265), mats["black_matte"], bevel=0.014, parent=root)
        make_beveled_box(f"SideStepTrim_{tag}", (0.024, 1.86, 0.022), (side * 1.02, 0.0, 0.27), mats["satin_metal"], bevel=0.005, parent=root)

        make_beveled_box(f"PaintBody_RearDoor_{tag}", (0.13, 0.81, 0.85), (side * 0.925, -0.57, 0.83), mats["paint"], bevel=0.028, parent=root)
        make_beveled_box(f"Handle_Rear_{tag}", (0.040, 0.18, 0.035), (side * 0.996, -0.76, 1.13), mats["paint"], bevel=0.01, parent=root)
        make_beveled_box(f"HandleTrim_Rear_{tag}", (0.014, 0.15, 0.012), (side * 1.015, -0.76, 1.135), mats["chrome"], bevel=0.003, parent=root)

        for ax_name, ay in [("F", 1.43), ("R", -1.42)]:
            make_wheel_arch_flare(
                f"PaintBody_Arch_{ax_name}{tag}", side, ay, 0.42, 0.450, 0.522, 0.92, 1.015, mats["paint"], root, flat_top=0.97
            )
            bm_well = bmesh.new()
            bmesh.ops.create_cone(
                bm_well,
                cap_ends=True,
                segments=24,
                radius1=0.452,
                radius2=0.452,
                depth=0.42,
                matrix=Matrix.Translation((side * 0.63, ay, 0.42)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y'),
            )
            create_mesh_obj(f"WheelWell_{ax_name}{tag}", bm_well, mats["black_matte"], parent=root)

    # =========================================================================
    # 3. HINGED FRONT DOORS (Door_FL, Door_FR) + MIRRORS (Mirror_L/R)
    #    FIXED INWARD TUMBLEHOME ANGLE: (-side * 12.5 deg)!
    # =========================================================================
    tumble = math.radians(12.5)
    for side in (-1, 1):
        tag = "FL" if side == -1 else "FR"
        mtag = "L" if side == -1 else "R"
        door = bpy.data.objects.new(f"Door_{tag}", None)
        bpy.context.collection.objects.link(door)
        door.location = (side * 0.925, 0.74, 0.83)
        door.parent = root

        make_beveled_box(f"PaintBody_DoorSkin_{tag}", (0.13, 0.92, 0.85), (0.0, -0.46, 0.0), mats["paint"], bevel=0.028, parent=door)
        make_beveled_box(f"DoorCard_{tag}", (0.07, 0.84, 0.70), (-side * 0.075, -0.46, -0.02), mats["leather"], bevel=0.02, parent=door)
        make_beveled_box(f"DoorWood_{tag}", (0.02, 0.76, 0.065), (-side * 0.11, -0.46, 0.22), mats["wood"], bevel=0.006, parent=door)
        make_beveled_box(f"DoorHandle_{tag}", (0.040, 0.18, 0.035), (side * 0.072, -0.70, 0.30), mats["paint"], bevel=0.01, parent=door)
        make_beveled_box(
            f"Window_Door_{tag}",
            (0.018, 0.82, 0.53),
            (-side * 0.05, -0.49, 0.67),
            mats["glass_clear"],
            bevel=0.004,
            rot=(0, -side * tumble, 0),
            parent=door,
        )

        mirror = bpy.data.objects.new(f"Mirror_{mtag}", None)
        bpy.context.collection.objects.link(mirror)
        mirror.location = (side * 0.04, -0.15, 0.42)
        mirror.parent = door
        make_beveled_box(f"MirrorStalk_{mtag}", (0.09, 0.075, 0.048), (side * 0.045, 0, 0.01), mats["black_gloss"], bevel=0.01, parent=mirror)
        make_beveled_box(f"PaintBody_MirrorCap_{mtag}", (0.19, 0.12, 0.132), (side * 0.15, -0.02, 0.055), mats["paint"], bevel=0.032, parent=mirror)
        make_beveled_box(f"MirrorGlass_{mtag}", (0.16, 0.014, 0.108), (side * 0.15, -0.082, 0.055), mats["chrome"], bevel=0.004, parent=mirror)
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Indicator_{mtag}_Mir", (0.145, 0.016, 0.018), (side * 0.15, 0.044, 0.055), ind_mat, bevel=0.004, parent=mirror)

    # =========================================================================
    # 4. SLEEK TAPERED LX GREENHOUSE, FLUSH ANGLED D-PILLAR & TAILGATE
    # =========================================================================
    roof_rings = [
        [(-0.76, -2.26, 1.81), (-0.39, -2.26, 1.845), (0.0, -2.26, 1.858), (0.39, -2.26, 1.845), (0.76, -2.26, 1.81), (0.72, -2.26, 1.75), (-0.72, -2.26, 1.75)],
        [(-0.79, -1.48, 1.842), (-0.41, -1.48, 1.878), (0.0, -1.48, 1.890), (0.41, -1.48, 1.878), (0.79, -1.48, 1.842), (0.75, -1.48, 1.78), (-0.75, -1.48, 1.78)],
        [(-0.80, -0.55, 1.852), (-0.42, -0.55, 1.890), (0.0, -0.55, 1.902), (0.42, -0.55, 1.890), (0.80, -0.55, 1.852), (0.76, -0.55, 1.79), (-0.76, -0.55, 1.79)],
        [(-0.77, 0.18, 1.842), (-0.40, 0.18, 1.882), (0.0, 0.18, 1.895), (0.40, 0.18, 1.882), (0.77, 0.18, 1.842), (0.73, 0.18, 1.78), (-0.73, 0.18, 1.78)],
    ]
    make_lofted_shell("PaintBody_Roof", roof_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True)

    make_beveled_box("Glass_Sunroof", (1.06, 0.88, 0.025), (0, -0.35, 1.894), mats["glass_tint"], bevel=0.008, parent=root)
    make_beveled_box("SharkFin_Antenna", (0.055, 0.18, 0.068), (0, -1.94, 1.908), mats["paint"], bevel=0.014, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RoofRail_{side}", (0.040, 2.12, 0.038), (side * 0.69, -0.98, 1.892), mats["satin_metal"], bevel=0.01, parent=root)
    make_beveled_box("PaintBody_Spoiler", (1.54, 0.28, 0.085), (0, -2.35, 1.815), mats["paint"], bevel=0.022, parent=root)

    # Flush Pillars, Sleek Body-Colored Forward-Angled LX D-Pillar & Signature Chrome Kink!
    for side in (-1, 1):
        make_beveled_box(
            f"Pillar_A_{side}",
            (0.080, 0.090, 0.82),
            (side * 0.855, 0.46, 1.54),
            mats["paint"],
            bevel=0.018,
            rot=(math.radians(42), -side * tumble, 0),
            parent=root,
        )
        make_beveled_box(f"Pillar_B_{side}", (0.065, 0.12, 0.58), (side * 0.86, -0.18, 1.54), mats["black_gloss"], bevel=0.012, rot=(0, -side * tumble, 0), parent=root)
        make_beveled_box(f"Pillar_C_{side}", (0.065, 0.12, 0.58), (side * 0.86, -0.98, 1.54), mats["black_gloss"], bevel=0.012, rot=(0, -side * tumble, 0), parent=root)
        # Flush sleek forward-slanted LX 600 body-colored D-pillar (leaning INWARD cleanly!)
        make_beveled_box(
            f"PaintBody_Pillar_D_{side}",
            (0.095, 0.34, 0.65),
            (side * 0.84, -2.22, 1.54),
            mats["paint"],
            bevel=0.022,
            rot=(math.radians(-23), -side * tumble, 0),
            parent=root,
        )
        make_beveled_box(f"Window_RearDoor_{side}", (0.018, 0.78, 0.52), (side * 0.865, -0.58, 1.53), mats["glass_tint"], bevel=0.004, rot=(0, -side * tumble, 0), parent=root)
        make_beveled_box(f"Window_Quarter_{side}", (0.018, 1.05, 0.48), (side * 0.86, -1.56, 1.54), mats["glass_tint"], bevel=0.004, rot=(0, -side * tumble, 0), parent=root)

        # Signature Lexus LX upward-swept chrome quarter window trim
        make_beveled_box(f"ChromeKink_Lower_{side}", (0.024, 2.38, 0.024), (side * 0.93, -0.56, 1.258), mats["chrome"], bevel=0.004, parent=root)
        make_beveled_box(
            f"ChromeKink_Up_{side}",
            (0.024, 0.44, 0.028),
            (side * 0.89, -1.94, 1.38),
            mats["chrome"],
            bevel=0.005,
            rot=(math.radians(-30), -side * tumble, 0),
            parent=root,
        )
        make_beveled_box(f"ChromeWindowTop_{side}", (0.024, 2.45, 0.024), (side * 0.80, -0.98, 1.815), mats["chrome"], bevel=0.004, parent=root)

    make_beveled_box(
        "Glass_Windshield",
        (1.62, 0.022, 0.86),
        (0.0, 0.46, 1.54),
        mats["glass_clear"],
        bevel=0.006,
        rot=(math.radians(44), 0, 0),
        parent=root,
    )
    make_beveled_box("Wiper_L", (0.55, 0.024, 0.020), (-0.32, 0.76, 1.28), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-8)), parent=root)
    make_beveled_box("Wiper_R", (0.55, 0.024, 0.020), (0.30, 0.76, 1.28), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-6)), parent=root)

    # Flush Sculpted Angled Tailgate & Rear Bumper
    make_beveled_box("PaintBody_Tailgate", (1.76, 0.16, 0.92), (0, -2.47, 0.83), mats["paint"], bevel=0.034, parent=root)
    make_beveled_box("PaintBody_RearBumper", (1.88, 0.22, 0.34), (0, -2.47, 0.49), mats["paint"], bevel=0.042, parent=root)
    make_beveled_box(
        "Glass_RearWindow",
        (1.50, 0.022, 0.60),
        (0, -2.38, 1.54),
        mats["glass_tint"],
        bevel=0.005,
        rot=(math.radians(-22), 0, 0),
        parent=root,
    )
    make_beveled_box("RearBumper_Skid", (1.62, 0.12, 0.16), (0, -2.53, 0.38), mats["satin_metal"], bevel=0.024, parent=root)
    make_beveled_box("RearBumper_Diffuser", (1.80, 0.12, 0.14), (0, -2.51, 0.46), mats["black_matte"], bevel=0.022, parent=root)
    make_beveled_box("LicensePlate_Rear", (0.48, 0.018, 0.115), (0, -2.555, 0.84), mats["satin_metal"], bevel=0.004, parent=root)

    # =========================================================================
    # 5. SIGNATURE LEXUS LX 600 7-BAR FRAMELESS SPINDLE GRILLE + TRIPLE-BEAM LEDS
    # =========================================================================
    make_beveled_box("PaintBody_FrontBumper", (1.86, 0.22, 0.34), (0, 2.44, 0.49), mats["paint"], bevel=0.045, parent=root)
    make_beveled_box("Lexus_SpindleBack", (1.12, 0.10, 0.78), (0, 2.48, 0.76), mats["black_gloss"], bevel=0.02, parent=root)

    bar_specs = [
        (1.10, 1.16, 0.042),
        (1.00, 1.02, 0.040),
        (0.90, 0.86, 0.038),
        (0.80, 0.95, 0.040),
        (0.70, 1.07, 0.042),
        (0.60, 1.18, 0.044),
        (0.50, 1.26, 0.046),
    ]
    for idx, (bz, bw, bh) in enumerate(bar_specs):
        for side in (-1, 1):
            make_beveled_box(
                f"SpindleBar_{idx}_{side}",
                (bw * 0.49, 0.062, bh),
                (side * bw * 0.24, 2.525 - abs(idx - 2) * 0.004, bz),
                mats["satin_metal"],
                bevel=0.012,
                rot=(0, 0, side * math.radians(5.5)),
                parent=root,
            )
        make_beveled_box(
            f"SpindleChrome_{idx}",
            (bw * 0.94, 0.022, 0.012),
            (0, 2.550, bz + bh * 0.34),
            mats["chrome"],
            bevel=0.004,
            parent=root,
        )

    for side in (-1, 1):
        make_beveled_box(
            f"SpindleCheekTop_{side}",
            (0.045, 0.065, 0.30),
            (side * 0.51, 2.528, 1.02),
            mats["chrome"],
            bevel=0.01,
            rot=(0, side * math.radians(24), 0),
            parent=root,
        )
        make_beveled_box(
            f"SpindleCheekBot_{side}",
            (0.048, 0.065, 0.48),
            (side * 0.54, 2.528, 0.68),
            mats["chrome"],
            bevel=0.01,
            rot=(0, side * math.radians(-22), 0),
            parent=root,
        )

    bm_oval = bmesh.new()
    bmesh.ops.create_cone(
        bm_oval,
        cap_ends=True,
        segments=24,
        radius1=0.088,
        radius2=0.088,
        depth=0.032,
        matrix=Matrix.Translation((0, 2.555, 0.96)) @ Matrix.Rotation(math.pi * 0.5, 4, 'X') @ Matrix.Diagonal((1.28, 0.85, 1.0, 1.0)),
    )
    create_mesh_obj("Lexus_BadgeBase", bm_oval, mats["black_gloss"], parent=root)
    make_beveled_box("Lexus_L_Vert", (0.022, 0.025, 0.082), (-0.018, 2.570, 0.965), mats["chrome"], bevel=0.004, rot=(0, math.radians(-18), 0), parent=root)
    make_beveled_box("Lexus_L_Horiz", (0.082, 0.025, 0.022), (0.015, 2.570, 0.93), mats["chrome"], bevel=0.004, parent=root)

    make_beveled_box("FrontSkidGuard", (1.24, 0.08, 0.055), (0, 2.52, 0.35), mats["satin_metal"], bevel=0.014, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"SideIntake_{side}", (0.22, 0.12, 0.40), (side * 0.76, 2.455, 0.66), mats["black_gloss"], bevel=0.020, rot=(0, 0, side * math.radians(14)), parent=root)
        make_beveled_box(f"SideIntakeFin_{side}", (0.20, 0.038, 0.032), (side * 0.76, 2.495, 0.68), mats["satin_metal"], bevel=0.008, parent=root)

    # Flush Triple-Beam LED Headlights + L-Arrowhead DRL Blades
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(
            f"HeadlampBezel_{side}",
            (0.44, 0.12, 0.155),
            (side * 0.71, 2.475, 1.09),
            mats["black_gloss"],
            bevel=0.020,
            rot=(0, 0, side * math.radians(12)),
            parent=root,
        )
        for j, dx in enumerate([-0.105, 0.0, 0.105]):
            make_beveled_box(
                f"Light_Headlight_{side}_{j}",
                (0.070, 0.050, 0.065),
                (side * 0.71 + dx, 2.522, 1.102),
                mats["headlight"],
                bevel=0.01,
                parent=root,
            )
        make_beveled_box(
            f"Light_DRL_Main_{side}",
            (0.40, 0.040, 0.024),
            (side * 0.70, 2.536, 1.035),
            mats["drl"],
            bevel=0.006,
            rot=(0, side * math.radians(-7), side * math.radians(12)),
            parent=root,
        )
        make_beveled_box(
            f"Light_DRL_Tick_{side}",
            (0.13, 0.040, 0.024),
            (side * 0.55, 2.538, 1.072),
            mats["drl"],
            bevel=0.006,
            rot=(0, side * math.radians(22), 0),
            parent=root,
        )
        make_beveled_box(
            f"Light_Indicator_{'L' if side == -1 else 'R'}_F",
            (0.30, 0.038, 0.020),
            (side * 0.72, 2.530, 1.150),
            ind_mat,
            bevel=0.005,
            parent=root,
        )

    # Flush Full-Width Rear L-Blade LED Light Bar + L-E-X-U-S Wordmark
    make_beveled_box("Tailbar_Housing", (1.76, 0.08, 0.13), (0, -2.515, 1.14), mats["black_gloss"], bevel=0.016, parent=root)
    make_beveled_box("Light_Taillight_FullBar", (1.70, 0.050, 0.046), (0, -2.548, 1.135), mats["taillight"], bevel=0.01, parent=root)

    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Taillight_Wing_{side}", (0.36, 0.10, 0.155), (side * 0.72, -2.505, 1.16), mats["taillight"], bevel=0.02, rot=(0, 0, side * math.radians(-10)), parent=root)
        make_beveled_box(f"Light_Brake_{side}", (0.28, 0.058, 0.072), (side * 0.71, -2.548, 1.18), mats["brake"], bevel=0.01, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.22, 0.058, 0.034), (side * 0.73, -2.550, 1.10), ind_mat, bevel=0.007, parent=root)
        make_beveled_box(f"Light_Reverse_{side}", (0.18, 0.056, 0.034), (side * 0.34, -2.548, 1.095), mats["reverse"], bevel=0.007, parent=root)
    make_beveled_box("Light_Brake_CHMSL", (0.50, 0.038, 0.030), (0, -2.48, 1.815), mats["brake"], bevel=0.006, parent=root)

    for li, lx in enumerate([-0.34, -0.17, 0.0, 0.17, 0.34]):
        make_beveled_box(f"LexusWordmark_{li}", (0.068, 0.020, 0.042), (lx, -2.555, 1.24), mats["chrome"], bevel=0.004, parent=root)

    # =========================================================================
    # 6. FULL MODELED LEXUS TAZUNA DUAL-SCREEN COCKPIT (SUNFLARE TAN & WOOD)
    # =========================================================================
    make_beveled_box("Interior_Floor", (1.60, 2.96, 0.08), (0, -0.78, 0.44), mats["carpet"], bevel=0.01, parent=root)
    make_beveled_box("Interior_DashUpper", (1.60, 0.54, 0.24), (0, 0.56, 1.12), mats["leather_dark"], bevel=0.042, parent=root)
    make_beveled_box("Interior_DashTanAccent", (1.56, 0.46, 0.26), (0, 0.54, 0.88), mats["leather"], bevel=0.035, parent=root)
    make_beveled_box("Interior_DashWood", (1.52, 0.06, 0.07), (0, 0.30, 1.02), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_GaugeHood", (0.48, 0.26, 0.20), (-0.43, 0.48, 1.24), mats["leather_dark"], bevel=0.045, parent=root)

    tazuna_rings = [
        [(-0.62, 0.48, 1.12), (-0.62, 0.46, 1.12), (-0.62, 0.46, 1.29), (-0.62, 0.48, 1.29)],
        [(0.28, 0.47, 1.12), (0.28, 0.45, 1.12), (0.28, 0.45, 1.29), (0.28, 0.47, 1.29)],
    ]
    make_lofted_shell("Interior_Display_Tazuna", tazuna_rings, mats["screen"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True, crease_ends=False)
    make_beveled_box("Interior_LowerScreen", (0.24, 0.03, 0.16), (0.04, 0.31, 0.99), mats["black_gloss"], bevel=0.008, rot=(math.radians(-18), 0, 0), parent=root)
    make_beveled_box("Interior_LowerScreenGlow", (0.21, 0.018, 0.13), (0.04, 0.295, 0.99), mats["screen"], bevel=0.004, rot=(math.radians(-18), 0, 0), parent=root)

    make_beveled_box("Interior_Console", (0.40, 1.24, 0.48), (0, -0.16, 0.72), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_ConsoleWood", (0.34, 0.62, 0.04), (0, 0.10, 0.965), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_Armrest", (0.38, 0.50, 0.09), (0, -0.46, 0.98), mats["leather"], bevel=0.032, parent=root)
    make_beveled_box("Interior_Shifter", (0.055, 0.065, 0.14), (-0.06, 0.08, 1.04), mats["leather_dark"], bevel=0.018, parent=root)
    make_beveled_box("Interior_MTSDial", (0.065, 0.065, 0.04), (0.08, 0.16, 0.99), mats["satin_metal"], bevel=0.01, parent=root)

    make_beveled_box("SteeringColumn", (0.105, 0.34, 0.105), (-0.43, 0.48, 1.05), mats["black_matte"], bevel=0.02, rot=(math.radians(-22), 0, 0), parent=root)
    build_steering_wheel((-0.43, 0.34, 1.13), mats["wood"], mats["satin_metal"], mats["chrome"], parent=root, radius=0.184)

    make_beveled_box("Interior_RearviewMirror", (0.23, 0.035, 0.064), (0, 0.35, 1.70), mats["black_gloss"], bevel=0.01, parent=root)

    build_luxury_seat("Seat_Driver", (-0.43, -0.20, 0.55), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Passenger", (0.43, -0.20, 0.55), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_VIP_L", (-0.44, -1.24, 0.58), mats["leather"], mats["satin_metal"], root, scale_x=1.06)
    build_luxury_seat("Seat_VIP_R", (0.44, -1.24, 0.58), mats["leather"], mats["satin_metal"], root, scale_x=1.06)
    make_beveled_box("VIP_RearConsole", (0.34, 0.72, 0.40), (0, -1.26, 0.76), mats["leather_dark"], bevel=0.035, parent=root)

    # =========================================================================
    # 7. FOUR 22-INCH FORGED TWIN-SPOKE LEXUS WHEELS, SILVER CALIPERS & SUSPENSION
    # =========================================================================
    wheel_z = 0.405
    for prefix, pos_bl, is_left in [
        ("FL", (-0.845, 1.43, wheel_z), True),
        ("FR", (0.845, 1.43, wheel_z), False),
        ("RL", (-0.845, -1.42, wheel_z), True),
        ("RR", (0.845, -1.42, wheel_z), False),
    ]:
        build_luxury_wheel_and_brakes(
            prefix=prefix,
            pos_bl=pos_bl,
            radius=0.405,
            width=0.265,
            spoke_count=6,
            spoke_style="split_v",
            is_left=is_left,
            mats=mats,
            caliper_mat=mats["caliper_silver"],
            parent=root,
        )

    return root


if __name__ == "__main__":
    out_dir = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "/content/out"
    os.makedirs(out_dir, exist_ok=True)
    root = build_lx600()
    apply_all_modifiers_and_export(
        root,
        os.path.join(out_dir, "lx600_lod0.glb"),
        os.path.join(out_dir, "lx600_lod1.glb"),
    )
    render_studio_turntable(
        os.path.join(out_dir, "lx600_preview.png"),
        cam_loc=(4.7, 5.5, 2.02),
        target=(0.0, 0.0, 1.00),
        cockpit_eye=(-0.43, 0.02, 1.40),
    )
    print("SUCCESS: Lexus LX 600 V2 LOD0, LOD1 & 3-angle Cycles previews exported!")
