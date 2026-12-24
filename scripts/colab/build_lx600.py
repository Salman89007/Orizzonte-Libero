"""
Colab Blender 4.0 Procedural Sculpt Script — LEXUS LX 600 ULTRA LUXURY (J310)
Real-world dimensions: 5.100m L x 1.990m W x 1.895m H, Wheelbase 2.850m.
Unmistakable LX 600 identity:
  - Sculpted clamshell hood with twin power domes & deep center valley crease
  - Iconic 7-bar frameless floating-bar Lexus Spindle Grille + central 'L' emblem
  - Triple-beam LED headlights with sharp L-shaped arrowhead DRLs & deep boomerang intakes
  - Flared muscular haunches + upward-swept D-pillar quarter-window kink
  - Full-width rear L-blade LED light bar across tailgate + spaced L-E-X-U-S chrome lettering
  - Sunflare Tan luxury Tazuna cockpit with hooded driver cluster & dual stacked screens
  - 22-inch twin-spoke forged wheels with vented discs, silver calipers & heavy-duty suspension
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
    build_luxury_wheel_and_brakes,
    build_luxury_seat,
    build_steering_wheel,
    apply_all_modifiers_and_export,
    render_studio_turntable,
)


def build_lx600():
    reset_scene()
    mats = create_common_materials(
        paint_rgba=(0.24, 0.27, 0.31, 1.0),  # Manganese Luster metallic
        interior_leather=(0.42, 0.24, 0.13, 1.0),  # Lexus Sunflare Tan semi-aniline leather!
    )

    root = bpy.data.objects.new("Lexus_LX600_J310", None)
    bpy.context.collection.objects.link(root)

    # =========================================================================
    # 1. SCULPTED LX 600 FRONT CLIP WITH TWIN HOOD POWER DOMES & CENTER CHANNEL
    #    Y from -2.55 (front spindle nose) to +2.55 (angled tailgate)
    # =========================================================================
    def lx_hood_ring(y, wb, wm, wt, zb, zm, zt, dome_h, valley_drop):
        """14-point profile featuring the unmistakable LX 600 twin hood power domes & center valley!"""
        return [
            (-wb * 0.70, y, zb),
            (-wb, y, zb + 0.08),
            (-wm, y, zm),
            (-wt, y, zt),
            (-wt * 0.62, y, zt + dome_h),       # Left power dome peak
            (-wt * 0.22, y, zt + dome_h * 0.85),
            (0.0, y, zt + dome_h - valley_drop), # Signature LX center hood channel!
            (wt * 0.22, y, zt + dome_h * 0.85),
            (wt * 0.62, y, zt + dome_h),        # Right power dome peak
            (wt, y, zt),
            (wm, y, zm),
            (wb, y, zb + 0.08),
            (wb * 0.70, y, zb),
            (0.0, y, zb - 0.02),
        ]

    hood_rings = [
        lx_hood_ring(-2.54, 0.68, 0.84, 0.80, 0.36, 0.76, 1.12, 0.03, 0.02),
        lx_hood_ring(-2.42, 0.84, 0.96, 0.91, 0.33, 0.79, 1.19, 0.075, 0.048),
        lx_hood_ring(-2.05, 0.92, 0.995, 0.95, 0.33, 0.81, 1.22, 0.095, 0.062),
        lx_hood_ring(-1.43, 0.94, 1.015, 0.965, 0.34, 0.83, 1.24, 0.10, 0.064), # Front axle flared haunch
        lx_hood_ring(-0.84, 0.93, 0.99, 0.96, 0.32, 0.81, 1.25, 0.085, 0.052),
        lx_hood_ring(-0.70, 0.92, 0.98, 0.95, 0.32, 0.80, 1.24, 0.04, 0.02),   # Cowl
    ]
    make_lofted_shell("PaintBody_FrontClip", hood_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root)

    # Rear muscular flared quarter panels (shorter rear overhang + sculpted haunch kick-up)
    for side in (-1, 1):
        tag = "L" if side == -1 else "R"
        q_stations = [
            (0.54, 0.92, 0.99, 0.96, 0.32, 0.81, 1.25),
            (1.05, 0.93, 1.01, 0.97, 0.33, 0.83, 1.27),   # Muscular rising shoulder kick
            (1.42, 0.94, 1.02, 0.975, 0.34, 0.85, 1.29),  # Rear axle haunch
            (1.98, 0.91, 0.985, 0.945, 0.35, 0.84, 1.295),
            (2.42, 0.85, 0.93, 0.89, 0.38, 0.84, 1.285),
            (2.54, 0.74, 0.84, 0.80, 0.41, 0.83, 1.27),
        ]
        q_rings = []
        for y, wb, wm, wt, zb, zm, zt in q_stations:
            ix = side * 0.78
            q_rings.append([
                (ix, y, zb + 0.04),
                (side * wb, y, zb),
                (side * wm, y, zm),
                (side * wt, y, zt),
                (ix, y, zt),
                (ix, y, zm),
            ])
        make_lofted_shell(f"PaintBody_RearQuarter_{tag}", q_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root)

        # Lower rocker panel + integrated illuminated side step
        make_beveled_box(f"PaintBody_Rocker_{tag}", (0.17, 2.22, 0.16), (side * 0.89, 0.0, 0.35), mats["paint"], bevel=0.03, parent=root)
        make_beveled_box(f"SideStep_{tag}", (0.15, 1.94, 0.055), (side * 0.95, 0.0, 0.27), mats["black_matte"], bevel=0.014, parent=root)
        make_beveled_box(f"SideStepTrim_{tag}", (0.025, 1.90, 0.022), (side * 1.02, 0.0, 0.275), mats["satin_metal"], bevel=0.005, parent=root)

        # Rear side door with sculpted lower crease + body-colored chrome-accent handle
        make_beveled_box(f"PaintBody_RearDoor_{tag}", (0.145, 0.90, 0.82), (side * 0.92, 0.57, 0.84), mats["paint"], bevel=0.036, parent=root)
        make_beveled_box(f"Handle_Rear_{tag}", (0.042, 0.19, 0.036), (side * 0.995, 0.76, 1.13), mats["paint"], bevel=0.01, parent=root)
        make_beveled_box(f"HandleTrim_Rear_{tag}", (0.015, 0.16, 0.012), (side * 1.015, 0.76, 1.135), mats["chrome"], bevel=0.003, parent=root)

        # Muscular Rounded Trapezoidal LX Wheel Arches & Inner Wheel Wells
        for ax_name, ay in [("F", -1.43), ("R", 1.42)]:
            bm_arch = bmesh.new()
            arch_segs = 14
            r_in = 0.445
            r_out = 0.535
            rings_a = []
            for k in range(arch_segs + 1):
                ang = math.radians(-10 + (k / arch_segs) * 200)
                cy = ay + math.cos(ang) * r_in
                cz = 0.43 + math.sin(ang) * r_in * 0.96
                cy2 = ay + math.cos(ang) * r_out
                cz2 = 0.43 + math.sin(ang) * r_out * 0.98
                rings_a.append([
                    bm_arch.verts.new(Vector((side * 0.93, cy, cz))),
                    bm_arch.verts.new(Vector((side * 1.015, cy, cz))),
                    bm_arch.verts.new(Vector((side * 1.00, cy2, cz2))),
                    bm_arch.verts.new(Vector((side * 0.92, cy2, cz2))),
                ])
            for k in range(arch_segs):
                r0, r1 = rings_a[k], rings_a[k + 1]
                for j in range(4):
                    jn = (j + 1) % 4
                    bm_arch.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            bmesh.ops.recalc_face_normals(bm_arch, faces=bm_arch.faces)
            create_mesh_obj(f"PaintBody_Arch_{ax_name}{tag}", bm_arch, mats["paint"], parent=root)

            bm_well = bmesh.new()
            bmesh.ops.create_cone(
                bm_well,
                cap_ends=True,
                segments=18,
                radius1=0.43,
                radius2=0.43,
                depth=0.35,
                matrix=Matrix.Translation((side * 0.74, ay, 0.45)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y'),
            )
            create_mesh_obj(f"WheelWell_{ax_name}{tag}", bm_well, mats["black_matte"], parent=root)

    # =========================================================================
    # 2. HINGED FRONT DOORS (Door_FL, Door_FR) + SCULPTED MIRRORS (Mirror_L/R)
    # =========================================================================
    for side in (-1, 1):
        tag = "FL" if side == -1 else "FR"
        mtag = "L" if side == -1 else "R"
        door = bpy.data.objects.new(f"Door_{tag}", None)
        bpy.context.collection.objects.link(door)
        door.location = (side * 0.92, -0.74, 0.84)
        door.parent = root

        make_beveled_box(f"PaintBody_DoorSkin_{tag}", (0.14, 0.96, 0.82), (0.0, 0.48, 0.0), mats["paint"], bevel=0.034, parent=door)
        make_beveled_box(f"DoorCard_{tag}", (0.07, 0.88, 0.70), (-side * 0.08, 0.48, -0.02), mats["leather"], bevel=0.02, parent=door)
        make_beveled_box(f"DoorWood_{tag}", (0.02, 0.78, 0.065), (-side * 0.115, 0.48, 0.22), mats["wood"], bevel=0.006, parent=door)
        make_beveled_box(f"DoorHandle_{tag}", (0.042, 0.19, 0.036), (side * 0.078, 0.72, 0.29), mats["paint"], bevel=0.01, parent=door)
        make_beveled_box(
            f"Window_Door_{tag}",
            (0.02, 0.86, 0.46),
            (-side * 0.04, 0.50, 0.62),
            mats["glass_clear"],
            bevel=0.005,
            rot=(0, side * math.radians(-13), 0),
            parent=door,
        )

        # Door-mounted Lexus aerodynamic mirror
        mirror = bpy.data.objects.new(f"Mirror_{mtag}", None)
        bpy.context.collection.objects.link(mirror)
        mirror.location = (side * 0.04, 0.16, 0.40)
        mirror.parent = door
        make_beveled_box(f"MirrorStalk_{mtag}", (0.10, 0.08, 0.05), (side * 0.05, 0, 0.01), mats["black_gloss"], bevel=0.012, parent=mirror)
        make_beveled_box(f"PaintBody_MirrorCap_{mtag}", (0.20, 0.125, 0.135), (side * 0.16, 0.02, 0.055), mats["paint"], bevel=0.032, parent=mirror)
        make_beveled_box(f"MirrorGlass_{mtag}", (0.17, 0.015, 0.11), (side * 0.16, 0.085, 0.055), mats["chrome"], bevel=0.004, parent=mirror)
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Indicator_{mtag}_Mir", (0.15, 0.018, 0.02), (side * 0.16, -0.046, 0.055), ind_mat, bevel=0.004, parent=mirror)

    # =========================================================================
    # 3. SLEEK TAPERED GREENHOUSE, UPWARD-SWEPT D-PILLAR KINK & ANGLED TAILGATE
    # =========================================================================
    # Noticeably sleeker, slightly lower & more raked roof than the Escalade!
    roof_rings = [
        [(-0.76, -0.18, 1.84), (-0.40, -0.18, 1.882), (0.0, -0.18, 1.895), (0.40, -0.18, 1.882), (0.76, -0.18, 1.84), (0.72, -0.18, 1.78), (-0.72, -0.18, 1.78)],
        [(-0.79, 0.55, 1.85), (-0.42, 0.55, 1.888), (0.0, 0.55, 1.90), (0.42, 0.55, 1.888), (0.79, 0.55, 1.85), (0.75, 0.55, 1.79), (-0.75, 0.55, 1.79)],
        [(-0.78, 1.48, 1.838), (-0.41, 1.48, 1.875), (0.0, 1.48, 1.888), (0.41, 1.48, 1.875), (0.78, 1.48, 1.838), (0.74, 1.48, 1.78), (-0.74, 1.48, 1.78)],
        [(-0.74, 2.26, 1.80), (-0.38, 2.26, 1.835), (0.0, 2.26, 1.848), (0.38, 2.26, 1.835), (0.74, 2.26, 1.80), (0.70, 2.26, 1.74), (-0.70, 2.26, 1.74)],
    ]
    make_lofted_shell("PaintBody_Roof", roof_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root)

    # Flush roof rails & sunroof + dynamic sculpted rear roof spoiler
    make_beveled_box("Glass_Sunroof", (1.06, 0.88, 0.025), (0, 0.35, 1.892), mats["glass_tint"], bevel=0.008, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RoofRail_{side}", (0.042, 2.12, 0.04), (side * 0.69, 0.98, 1.89), mats["satin_metal"], bevel=0.01, parent=root)
    make_beveled_box("PaintBody_Spoiler", (1.52, 0.28, 0.085), (0, 2.34, 1.81), mats["paint"], bevel=0.022, parent=root)

    # Raked A-pillars, B/C pillars, and unmistakable thick body-colored angled LX D-pillar!
    for side in (-1, 1):
        make_beveled_box(
            f"Pillar_A_{side}",
            (0.082, 0.092, 0.82),
            (side * 0.835, -0.47, 1.54),
            mats["paint"],
            bevel=0.018,
            rot=(math.radians(-43), side * math.radians(-13), 0),
            parent=root,
        )
        make_beveled_box(f"Pillar_B_{side}", (0.068, 0.125, 0.58), (side * 0.85, 0.24, 1.54), mats["black_gloss"], bevel=0.012, rot=(0, side * math.radians(-13), 0), parent=root)
        make_beveled_box(f"Pillar_C_{side}", (0.068, 0.125, 0.58), (side * 0.85, 1.16, 1.54), mats["black_gloss"], bevel=0.012, rot=(0, side * math.radians(-13), 0), parent=root)
        # Signature thick forward-slanted LX 600 body-colored D-pillar!
        make_beveled_box(
            f"PaintBody_Pillar_D_{side}",
            (0.11, 0.34, 0.66),
            (side * 0.84, 2.18, 1.54),
            mats["paint"],
            bevel=0.024,
            rot=(math.radians(24), side * math.radians(-13), 0),
            parent=root,
        )
        # Rear Door & Upswept Quarter Window + Signature Chrome Kink Trim!
        make_beveled_box(f"Window_RearDoor_{side}", (0.02, 0.86, 0.46), (side * 0.86, 0.70, 1.52), mats["glass_tint"], bevel=0.005, rot=(0, side * math.radians(-13), 0), parent=root)
        make_beveled_box(f"Window_Quarter_{side}", (0.02, 0.76, 0.42), (side * 0.86, 1.62, 1.54), mats["glass_tint"], bevel=0.005, rot=(0, side * math.radians(-13), 0), parent=root)
        # Upward-sweeping chrome hockey-stick window beltline trim (iconic Lexus LX cue!)
        make_beveled_box(f"ChromeKink_Lower_{side}", (0.026, 2.25, 0.024), (side * 0.915, 0.62, 1.255), mats["chrome"], bevel=0.004, parent=root)
        make_beveled_box(
            f"ChromeKink_Up_{side}",
            (0.026, 0.48, 0.03),
            (side * 0.89, 1.88, 1.38),
            mats["chrome"],
            bevel=0.005,
            rot=(math.radians(32), side * math.radians(-11), 0),
            parent=root,
        )

    # More raked windshield glass
    make_beveled_box(
        "Glass_Windshield",
        (1.60, 0.022, 0.86),
        (0.0, -0.47, 1.55),
        mats["glass_clear"],
        bevel=0.006,
        rot=(math.radians(-45), 0, 0),
        parent=root,
    )

    # Sculpted Angled Tailgate & Rear Window
    make_beveled_box("PaintBody_Tailgate", (1.72, 0.16, 0.88), (0, 2.48, 0.85), mats["paint"], bevel=0.036, parent=root)
    make_beveled_box(
        "Glass_RearWindow",
        (1.48, 0.022, 0.58),
        (0, 2.38, 1.55),
        mats["glass_tint"],
        bevel=0.005,
        rot=(math.radians(24), 0, 0),
        parent=root,
    )
    # Clean luxury rear skid valance
    make_beveled_box("RearBumper_Skid", (1.66, 0.14, 0.20), (0, 2.52, 0.42), mats["satin_metal"], bevel=0.025, parent=root)
    make_beveled_box("RearBumper_Diffuser", (1.84, 0.16, 0.18), (0, 2.50, 0.50), mats["black_matte"], bevel=0.025, parent=root)

    # =========================================================================
    # 4. SIGNATURE LEXUS LX 600 7-BAR FRAMELESS SPINDLE GRILLE + TRIPLE-BEAM LEDS
    # =========================================================================
    # Deep gloss-black spindle grille cavity
    make_beveled_box("Lexus_SpindleBack", (1.14, 0.10, 0.78), (0, -2.50, 0.76), mats["black_gloss"], bevel=0.02, parent=root)

    # ICONIC 7 FLOATING SATIN-METALLIC SPINDLE BARS (Hourglass pinched width profile!)
    # Bars pinch narrowest at Z=0.88 (spindle waist) and flare boldly at top & bottom!
    bar_specs = [
        (1.10, 1.18, 0.044),  # Top bar
        (1.00, 1.04, 0.042),
        (0.90, 0.88, 0.040),  # Spindle waist pinch!
        (0.80, 0.96, 0.042),
        (0.70, 1.08, 0.044),
        (0.60, 1.20, 0.046),
        (0.50, 1.30, 0.048),  # Wide planted lower bar
    ]
    for idx, (bz, bw, bh) in enumerate(bar_specs):
        # Sculpted 3D swept floating bar with slight central forward V-prow
        for side in (-1, 1):
            make_beveled_box(
                f"SpindleBar_{idx}_{side}",
                (bw * 0.49, 0.068, bh),
                (side * bw * 0.24, -2.548 + abs(idx - 2) * 0.004, bz),
                mats["satin_metal"],
                bevel=0.012,
                rot=(0, 0, side * math.radians(-5.5)),
                parent=root,
            )
        # Inner chrome highlight spine along top edge of each floating bar
        make_beveled_box(
            f"SpindleChrome_{idx}",
            (bw * 0.96, 0.025, 0.012),
            (0, -2.575, bz + bh * 0.34),
            mats["chrome"],
            bevel=0.004,
            parent=root,
        )

    # Sculpted Chrome Spindle Pinch Side Cheeks (Hourglass frame borders!)
    for side in (-1, 1):
        make_beveled_box(
            f"SpindleCheekTop_{side}",
            (0.048, 0.07, 0.30),
            (side * 0.52, -2.55, 1.02),
            mats["chrome"],
            bevel=0.01,
            rot=(0, side * math.radians(24), 0),
            parent=root,
        )
        make_beveled_box(
            f"SpindleCheekBot_{side}",
            (0.052, 0.07, 0.48),
            (side * 0.55, -2.55, 0.68),
            mats["chrome"],
            bevel=0.01,
            rot=(0, side * math.radians(-22), 0),
            parent=root,
        )

    # Central Lexus Oval Badge with Sculpted 'L' Emblem
    bm_oval = bmesh.new()
    bmesh.ops.create_cone(
        bm_oval,
        cap_ends=True,
        segments=24,
        radius1=0.088,
        radius2=0.088,
        depth=0.032,
        matrix=Matrix.Translation((0, -2.575, 0.96)) @ Matrix.Rotation(math.pi * 0.5, 4, 'X') @ Matrix.Diagonal((1.28, 0.85, 1.0, 1.0)),
    )
    create_mesh_obj("Lexus_BadgeBase", bm_oval, mats["black_gloss"], parent=root)
    # Chrome L strokes inside emblem
    make_beveled_box("Lexus_L_Vert", (0.022, 0.025, 0.082), (-0.018, -2.59, 0.965), mats["chrome"], bevel=0.004, rot=(0, math.radians(-18), 0), parent=root)
    make_beveled_box("Lexus_L_Horiz", (0.082, 0.025, 0.022), (0.015, -2.59, 0.93), mats["chrome"], bevel=0.004, parent=root)

    # Deep Side Boomerang Air Intakes & Front Metallic Skid Lip
    make_beveled_box("FrontSkidGuard", (1.28, 0.09, 0.065), (0, -2.54, 0.36), mats["satin_metal"], bevel=0.015, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"SideIntake_{side}", (0.24, 0.14, 0.42), (side * 0.78, -2.47, 0.66), mats["black_gloss"], bevel=0.022, rot=(0, 0, side * math.radians(-14)), parent=root)
        make_beveled_box(f"SideIntakeFin_{side}", (0.22, 0.04, 0.035), (side * 0.78, -2.52, 0.68), mats["satin_metal"], bevel=0.008, parent=root)

    # SIGNATURE LEXUS TRIPLE-BEAM LED HEADLIGHTS + RAZOR L-ARROWHEAD DRL!
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        # Sleek horizontal wrap-around headlight housing
        make_beveled_box(
            f"HeadlampBezel_{side}",
            (0.46, 0.14, 0.16),
            (side * 0.73, -2.49, 1.09),
            mats["black_gloss"],
            bevel=0.022,
            rot=(0, 0, side * math.radians(-12)),
            parent=root,
        )
        # 3 sharp jewel-like Triple-Beam LED projectors in a row!
        for j, dx in enumerate([-0.11, 0.0, 0.11]):
            make_beveled_box(
                f"Light_Headlight_{side}_{j}",
                (0.072, 0.055, 0.068),
                (side * 0.73 + dx, -2.545, 1.105),
                mats["headlight"],
                bevel=0.01,
                parent=root,
            )
        # Signature Lexus L-Shaped Arrowhead DRL Blade (underlining headlamps & pointing inward!)
        make_beveled_box(
            f"Light_DRL_Main_{side}",
            (0.42, 0.045, 0.026),
            (side * 0.72, -2.56, 1.035),
            mats["drl"],
            bevel=0.006,
            rot=(0, side * math.radians(-7), side * math.radians(-12)),
            parent=root,
        )
        make_beveled_box(
            f"Light_DRL_Tick_{side}",
            (0.14, 0.045, 0.026),
            (side * 0.56, -2.562, 1.075),
            mats["drl"],
            bevel=0.006,
            rot=(0, side * math.radians(22), 0),
            parent=root,
        )
        # Sequential amber indicator brow
        make_beveled_box(
            f"Light_Indicator_{'L' if side == -1 else 'R'}_F",
            (0.32, 0.042, 0.022),
            (side * 0.74, -2.555, 1.155),
            ind_mat,
            bevel=0.005,
            parent=root,
        )

    # =========================================================================
    # 5. SIGNATURE LEXUS LX 600 FULL-WIDTH REAR L-BLADE LIGHT BAR + 'LEXUS' BADGE
    # =========================================================================
    # Continuous full-width glowing crimson LED light bar spanning entire tailgate!
    make_beveled_box("Tailbar_Housing", (1.80, 0.08, 0.13), (0, 2.53, 1.14), mats["black_gloss"], bevel=0.016, parent=root)
    make_beveled_box("Light_Taillight_FullBar", (1.74, 0.055, 0.048), (0, 2.565, 1.135), mats["taillight"], bevel=0.01, parent=root)

    # Outer L-shaped wing taillight clusters, brake blocks, indicators & reverse lamps
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Taillight_Wing_{side}", (0.38, 0.11, 0.16), (side * 0.74, 2.52, 1.16), mats["taillight"], bevel=0.02, rot=(0, 0, side * math.radians(10)), parent=root)
        make_beveled_box(f"Light_Brake_{side}", (0.30, 0.065, 0.075), (side * 0.73, 2.565, 1.18), mats["brake"], bevel=0.01, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.24, 0.065, 0.036), (side * 0.75, 2.568, 1.10), ind_mat, bevel=0.007, parent=root)
        make_beveled_box(f"Light_Reverse_{side}", (0.18, 0.062, 0.036), (side * 0.34, 2.565, 1.095), mats["reverse"], bevel=0.007, parent=root)
    make_beveled_box("Light_Brake_CHMSL", (0.50, 0.04, 0.03), (0, 2.46, 1.81), mats["brake"], bevel=0.006, parent=root)

    # Spaced chrome 'L E X U S' wordmark lettering blocks across tailgate above full light bar!
    for li, lx in enumerate([-0.34, -0.17, 0.0, 0.17, 0.34]):
        make_beveled_box(f"LexusWordmark_{li}", (0.068, 0.022, 0.044), (lx, 2.568, 1.24), mats["chrome"], bevel=0.004, parent=root)

    # =========================================================================
    # 6. FULL MODELED LEXUS TAZUNA DUAL-SCREEN COCKPIT (SUNFLARE TAN & WOOD)
    # =========================================================================
    make_beveled_box("Interior_Floor", (1.60, 2.96, 0.08), (0, 0.78, 0.44), mats["carpet"], bevel=0.01, parent=root)
    # Driver-focused sculpted dashboard with hooded gauge binnacle
    make_beveled_box("Interior_DashUpper", (1.60, 0.54, 0.24), (0, -0.50, 1.12), mats["leather_dark"], bevel=0.042, parent=root)
    make_beveled_box("Interior_DashTanAccent", (1.56, 0.46, 0.26), (0, -0.48, 0.88), mats["leather"], bevel=0.035, parent=root)
    make_beveled_box("Interior_DashWood", (1.52, 0.06, 0.07), (0, -0.25, 1.02), mats["wood"], bevel=0.01, parent=root)

    # Hooded digital driver gauge cluster binnacle (distinct from Escalade's flat OLED!)
    make_beveled_box("Interior_GaugeHood", (0.48, 0.26, 0.20), (-0.43, -0.42, 1.24), mats["leather_dark"], bevel=0.045, parent=root)

    # Live Driver Gauge Display + Floating 12.3" Upper Widescreen Tazuna Display (UV mapped 0..1!)
    tazuna_rings = [
        [(-0.62, -0.36, 1.12), (-0.62, -0.34, 1.12), (-0.62, -0.34, 1.29), (-0.62, -0.36, 1.29)],
        [(0.28, -0.35, 1.12), (0.28, -0.33, 1.12), (0.28, -0.33, 1.29), (0.28, -0.35, 1.29)],
    ]
    make_lofted_shell("Interior_Display_Tazuna", tazuna_rings, mats["screen"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True)
    # Signature Lexus 7-inch Lower Climate / Multi-Terrain Touchscreen below center vents!
    make_beveled_box("Interior_LowerScreen", (0.24, 0.03, 0.16), (0.04, -0.26, 0.99), mats["black_gloss"], bevel=0.008, rot=(math.radians(18), 0, 0), parent=root)
    make_beveled_box("Interior_LowerScreenGlow", (0.21, 0.018, 0.13), (0.04, -0.245, 0.99), mats["screen"], bevel=0.004, rot=(math.radians(18), 0, 0), parent=root)

    # High Elevated LX 600 Center Tunnel with Chunky Leather Shifter & Multi-Terrain Dial
    make_beveled_box("Interior_Console", (0.40, 1.24, 0.48), (0, 0.18, 0.72), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_ConsoleWood", (0.34, 0.62, 0.04), (0, -0.08, 0.965), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_Armrest", (0.38, 0.50, 0.09), (0, 0.48, 0.98), mats["leather"], bevel=0.032, parent=root)
    # Leather shift knob & Drive Mode / MTS rotary dial
    make_beveled_box("Interior_Shifter", (0.055, 0.065, 0.14), (-0.06, -0.06, 1.04), mats["leather_dark"], bevel=0.018, parent=root)
    make_beveled_box("Interior_MTSDial", (0.065, 0.065, 0.04), (0.08, -0.14, 0.99), mats["satin_metal"], bevel=0.01, parent=root)

    # Steering column & Animated Wood-and-Leather Lexus Steering Wheel (Cockpit eye [-0.43, 1.43, -0.14])
    make_beveled_box("SteeringColumn", (0.105, 0.34, 0.105), (-0.43, -0.36, 1.05), mats["black_matte"], bevel=0.02, rot=(math.radians(22), 0, 0), parent=root)
    build_steering_wheel((-0.43, -0.17, 1.13), mats["wood"], mats["satin_metal"], mats["chrome"], parent=root, radius=0.184)

    make_beveled_box("Interior_RearviewMirror", (0.23, 0.035, 0.064), (0, -0.35, 1.70), mats["black_gloss"], bevel=0.01, parent=root)

    # Plush Sunflare Tan Semi-Aniline Executive Seats (Front + VIP 2nd-Row Executive Lounge!)
    build_luxury_seat("Seat_Driver", (-0.43, 0.24, 0.55), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Passenger", (0.43, 0.24, 0.55), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_VIP_L", (-0.44, 1.24, 0.58), mats["leather"], mats["satin_metal"], root, scale_x=1.06)
    build_luxury_seat("Seat_VIP_R", (0.44, 1.24, 0.58), mats["leather"], mats["satin_metal"], root, scale_x=1.06)
    # VIP rear center executive armrest console (LX 600 Ultra Luxury hallmark!)
    make_beveled_box("VIP_RearConsole", (0.34, 0.72, 0.40), (0, 1.26, 0.76), mats["leather_dark"], bevel=0.035, parent=root)

    # =========================================================================
    # 7. FOUR 22-INCH FORGED TWIN-SPOKE LEXUS WHEELS, SILVER CALIPERS & SUSPENSION
    #    Exact anchors matching VehicleSpecs.ts: FL(-0.845, -1.43), RL(-0.845, +1.42)
    # =========================================================================
    wheel_z = 0.405
    for prefix, pos_bl, is_left in [
        ("FL", (-0.845, -1.43, wheel_z), True),
        ("FR", (0.845, -1.43, wheel_z), False),
        ("RL", (-0.845, 1.42, wheel_z), True),
        ("RR", (0.845, 1.42, wheel_z), False),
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
        cam_loc=(4.7, -5.5, 2.05),
        target=(0.0, 0.0, 1.02),
    )
    print("SUCCESS: Lexus LX 600 LOD0, LOD1, and Cycles A100 studio preview exported!")
