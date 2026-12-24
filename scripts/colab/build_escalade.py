"""
Colab Blender 4.0 Procedural Sculpt Script — 2025 CADILLAC ESCALADE SPORT PLATINUM
Real-world dimensions: 5.382m L x 2.059m W x 1.948m H, Wheelbase 3.071m.
Coordinates in Blender: X = right(+), Y = rear(+), -Y = front(-), Z = up(+).
(glTF exporter with export_yup=True maps Blender (X, Y, Z) -> Three.js (X, Z_up, Y_rear),
so Blender -Y becomes Three.js -Z forward, matching VehicleSpecs.ts!)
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


def build_escalade():
    reset_scene()
    mats = create_common_materials(
        paint_rgba=(0.055, 0.062, 0.075, 1.0),  # Black Raven metallic
        interior_leather=(0.09, 0.088, 0.095, 1.0),  # Obsidian semi-aniline leather
    )

    root = bpy.data.objects.new("Cadillac_Escalade_2025", None)
    bpy.context.collection.objects.link(root)

    # =========================================================================
    # 1. SCULPTED LOWER BODY SHELL (Upright Slab-Sided Escalade Proportions)
    #    Y from -2.69 (front nose) to +2.69 (vertical tailgate)
    # =========================================================================
    def body_ring(y, half_w_bot, half_w_mid, half_w_belt, z_bot, z_mid, z_belt, hood_z, crown=0.04):
        """Returns 12-point symmetric closed cross-section ring around the lower fuselage."""
        return [
            (-half_w_bot * 0.72, y, z_bot),
            (-half_w_bot, y, z_bot + 0.06),
            (-half_w_mid, y, z_mid),
            (-half_w_belt, y, z_belt),
            (-half_w_belt * 0.76, y, hood_z),
            (0.0, y, hood_z + crown),
            (half_w_belt * 0.76, y, hood_z),
            (half_w_belt, y, z_belt),
            (half_w_mid, y, z_mid),
            (half_w_bot, y, z_bot + 0.06),
            (half_w_bot * 0.72, y, z_bot),
            (0.0, y, z_bot - 0.02),
        ]

    # Front nose -> clamshell hood -> upright cowl -> long crisp beltline -> square tailgate
    # Note: cabin top sits separately so the cabin interior is genuinely hollow and visible!
    # We split into: Front Hood/Fenders (-2.69 to -0.82), Left & Right Side Doors/Quarters, Rear Tailgate (+2.38 to +2.69), and Roof Cap!
    hood_rings = [
        body_ring(-2.68, 0.74, 0.88, 0.84, 0.34, 0.78, 1.14, 1.18, 0.025),
        body_ring(-2.58, 0.86, 0.99, 0.95, 0.32, 0.80, 1.21, 1.27, 0.04),
        body_ring(-2.22, 0.96, 1.03, 0.99, 0.32, 0.82, 1.24, 1.32, 0.05),
        body_ring(-1.56, 0.97, 1.045, 1.00, 0.34, 0.84, 1.26, 1.35, 0.055),  # Front axle
        body_ring(-0.92, 0.97, 1.03, 1.00, 0.32, 0.82, 1.27, 1.37, 0.05),
        body_ring(-0.78, 0.96, 1.02, 0.99, 0.32, 0.82, 1.26, 1.34, 0.03),    # Cowl base of windshield
    ]
    make_lofted_shell("PaintBody_FrontClip", hood_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root)

    # Rear quarter panels & lower side sills (hollow cabin between X = -0.82 and +0.82!)
    for side in (-1, 1):
        side_tag = "L" if side == -1 else "R"
        # Rear quarter & C/D-pillar sculpted flank (from Y = +0.58 behind front door to Y = +2.66 tailgate)
        q_stations = [
            (0.55, 0.96, 1.03, 1.00, 0.32, 0.82, 1.28),
            (1.12, 0.97, 1.04, 1.00, 0.32, 0.83, 1.285),
            (1.51, 0.97, 1.048, 1.00, 0.34, 0.84, 1.29),  # Rear axle haunch
            (2.05, 0.96, 1.03, 0.99, 0.33, 0.83, 1.29),
            (2.54, 0.91, 0.99, 0.95, 0.35, 0.84, 1.285),
            (2.67, 0.82, 0.90, 0.87, 0.38, 0.84, 1.28),
        ]
        q_rings = []
        for y, wb, wm, wt, zb, zm, zt in q_stations:
            inner_x = side * 0.81
            q_rings.append([
                (inner_x, y, zb + 0.04),
                (side * wb, y, zb),
                (side * wm, y, zm),
                (side * wt, y, zt),
                (inner_x, y, zt),
                (inner_x, y, zm),
            ])
        make_lofted_shell(f"PaintBody_RearQuarter_{side_tag}", q_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root)

        # Lower rocker sill & power running board running full wheelbase
        make_beveled_box(
            f"PaintBody_Rocker_{side_tag}",
            (0.18, 2.38, 0.16),
            (side * 0.93, -0.02, 0.36),
            mats["paint"],
            bevel=0.03,
            parent=root,
        )
        make_beveled_box(
            f"RunningBoard_{side_tag}",
            (0.16, 2.08, 0.055),
            (side * 0.98, -0.02, 0.27),
            mats["black_matte"],
            bevel=0.014,
            parent=root,
        )
        make_beveled_box(
            f"RunningBoardChrome_{side_tag}",
            (0.025, 2.04, 0.028),
            (side * 1.06, -0.02, 0.275),
            mats["chrome"],
            bevel=0.005,
            parent=root,
        )

        # Rear side door panel (Y = +0.18 to +1.05, integrated cleanly with beltline)
        make_beveled_box(
            f"PaintBody_RearDoor_{side_tag}",
            (0.15, 0.96, 0.84),
            (side * 0.955, 0.60, 0.85),
            mats["paint"],
            bevel=0.035,
            parent=root,
        )
        # Rear door chrome handle
        make_beveled_box(
            f"Handle_Rear_{side_tag}",
            (0.045, 0.20, 0.038),
            (side * 1.035, 0.82, 1.15),
            mats["chrome"],
            bevel=0.01,
            parent=root,
        )

        # Prominent Squared-Off Escalade Wheel Arch Flares & Inner Wheel Well Housings
        for ax_name, ay in [("F", -1.56), ("R", 1.51)]:
            bm_arch = bmesh.new()
            arch_segs = 14
            r_in = 0.465
            r_out = 0.545
            rings_a = []
            for k in range(arch_segs + 1):
                ang = math.radians(-12 + (k / arch_segs) * 204)
                # Slightly flattened top crown characteristic of Escalade arches
                cy = ay + math.cos(ang) * r_in
                cz = 0.44 + math.sin(ang) * r_in * 0.95
                cy2 = ay + math.cos(ang) * r_out
                cz2 = 0.44 + math.sin(ang) * r_out * 0.96
                rings_a.append([
                    bm_arch.verts.new(Vector((side * 0.97, cy, cz))),
                    bm_arch.verts.new(Vector((side * 1.045, cy, cz))),
                    bm_arch.verts.new(Vector((side * 1.035, cy2, cz2))),
                    bm_arch.verts.new(Vector((side * 0.96, cy2, cz2))),
                ])
            for k in range(arch_segs):
                r0, r1 = rings_a[k], rings_a[k + 1]
                for j in range(4):
                    jn = (j + 1) % 4
                    bm_arch.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            bmesh.ops.recalc_face_normals(bm_arch, faces=bm_arch.faces)
            create_mesh_obj(f"PaintBody_Arch_{ax_name}{side_tag}", bm_arch, mats["paint"], parent=root)

            # Dark inner wheel well tub
            bm_well = bmesh.new()
            bmesh.ops.create_cone(
                bm_well,
                cap_ends=True,
                segments=18,
                radius1=0.45,
                radius2=0.45,
                depth=0.36,
                matrix=Matrix.Translation((side * 0.78, ay, 0.46)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y'),
            )
            create_mesh_obj(f"WheelWell_{ax_name}{side_tag}", bm_well, mats["black_matte"], parent=root)

    # =========================================================================
    # 2. HINGED FRONT LUXURY DOORS (Door_FL, Door_FR) + POWER MIRRORS (Mirror_L/R)
    # =========================================================================
    for side in (-1, 1):
        tag = "FL" if side == -1 else "FR"
        mtag = "L" if side == -1 else "R"
        door = bpy.data.objects.new(f"Door_{tag}", None)
        bpy.context.collection.objects.link(door)
        # Pivot at A-pillar front door hinge!
        door.location = (side * 0.96, -0.82, 0.85)
        door.parent = root

        # Outer sculpted door skin (spanning Y local 0.0 -> +1.04)
        make_beveled_box(f"PaintBody_DoorSkin_{tag}", (0.14, 1.02, 0.84), (0.0, 0.51, 0.0), mats["paint"], bevel=0.032, parent=door)
        # Interior leather door card & walnut trim armrest
        make_beveled_box(f"DoorCard_{tag}", (0.07, 0.94, 0.72), (-side * 0.08, 0.50, -0.02), mats["leather"], bevel=0.02, parent=door)
        make_beveled_box(f"DoorWood_{tag}", (0.02, 0.84, 0.07), (-side * 0.115, 0.50, 0.24), mats["wood"], bevel=0.006, parent=door)
        # Door chrome handle
        make_beveled_box(f"DoorHandle_{tag}", (0.045, 0.20, 0.038), (side * 0.08, 0.76, 0.30), mats["chrome"], bevel=0.01, parent=door)
        # Front door window glass (attached to door!)
        make_beveled_box(
            f"Window_Door_{tag}",
            (0.02, 0.92, 0.48),
            (-side * 0.04, 0.54, 0.64),
            mats["glass_clear"],
            bevel=0.005,
            rot=(0, side * math.radians(-11), 0),
            parent=door,
        )
        # Chrome lower beltline window trim on door
        make_beveled_box(f"BeltChrome_Door_{tag}", (0.03, 1.00, 0.024), (side * 0.04, 0.51, 0.42), mats["chrome"], bevel=0.005, parent=door)

        # Side Mirror Assembly (Mirror_L / Mirror_R pivoted on door mirror stalk!)
        mirror = bpy.data.objects.new(f"Mirror_{mtag}", None)
        bpy.context.collection.objects.link(mirror)
        mirror.location = (side * 0.04, 0.14, 0.42)
        mirror.parent = door

        make_beveled_box(f"MirrorStalk_{mtag}", (0.10, 0.08, 0.055), (side * 0.05, 0, 0.01), mats["black_gloss"], bevel=0.012, parent=mirror)
        make_beveled_box(f"PaintBody_MirrorCap_{mtag}", (0.21, 0.12, 0.145), (side * 0.16, 0.02, 0.06), mats["paint"], bevel=0.03, parent=mirror)
        make_beveled_box(f"MirrorGlass_{mtag}", (0.18, 0.015, 0.12), (side * 0.16, 0.082, 0.06), mats["chrome"], bevel=0.004, parent=mirror)
        # Side mirror amber turn indicator strip!
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Indicator_{mtag}_Mir", (0.16, 0.018, 0.022), (side * 0.16, -0.044, 0.055), ind_mat, bevel=0.004, parent=mirror)

    # =========================================================================
    # 3. GREENHOUSE, PILLARS, FLAT LONG ROOF, RAILS & REAR TAILGATE
    # =========================================================================
    # Long, authoritative flat Escalade Roof Shell
    roof_rings = [
        [(-0.80, -0.32, 1.89), (-0.42, -0.32, 1.935), (0.0, -0.32, 1.948), (0.42, -0.32, 1.935), (0.80, -0.32, 1.89), (0.76, -0.32, 1.83), (-0.76, -0.32, 1.83)],
        [(-0.83, 0.45, 1.90), (-0.44, 0.45, 1.942), (0.0, 0.45, 1.955), (0.44, 0.45, 1.942), (0.83, 0.45, 1.90), (0.79, 0.45, 1.84), (-0.79, 0.45, 1.84)],
        [(-0.83, 1.55, 1.895), (-0.44, 1.55, 1.938), (0.0, 1.55, 1.95), (0.44, 1.55, 1.938), (0.83, 1.55, 1.895), (0.79, 1.55, 1.835), (-0.79, 1.55, 1.835)],
        [(-0.80, 2.52, 1.88), (-0.42, 2.52, 1.92), (0.0, 2.52, 1.932), (0.42, 2.52, 1.92), (0.80, 2.52, 1.88), (0.76, 2.52, 1.82), (-0.76, 2.52, 1.82)],
    ]
    make_lofted_shell("PaintBody_Roof", roof_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root)

    # Panoramic glass roof insert + Brushed aluminum roof rails
    make_beveled_box("Glass_Sunroof", (1.24, 1.78, 0.03), (0, 0.72, 1.942), mats["glass_tint"], bevel=0.008, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RoofRail_{side}", (0.045, 2.38, 0.055), (side * 0.74, 1.08, 1.95), mats["satin_metal"], bevel=0.012, parent=root)

    # Rear roof lip spoiler
    make_beveled_box("PaintBody_Spoiler", (1.64, 0.24, 0.085), (0, 2.60, 1.88), mats["paint"], bevel=0.02, parent=root)

    # A, B, C, D Pillars (angled properly around the cabin)
    for side in (-1, 1):
        # A-pillar (sloped back from cowl to roof header)
        make_beveled_box(
            f"Pillar_A_{side}",
            (0.085, 0.095, 0.78),
            (side * 0.87, -0.58, 1.59),
            mats["paint"],
            bevel=0.018,
            rot=(math.radians(-38), side * math.radians(-12), 0),
            parent=root,
        )
        # Gloss-black B-pillar, C-pillar, and upright Escalade D-pillar
        make_beveled_box(f"Pillar_B_{side}", (0.07, 0.13, 0.62), (side * 0.89, 0.22, 1.59), mats["black_gloss"], bevel=0.012, rot=(0, side * math.radians(-11), 0), parent=root)
        make_beveled_box(f"Pillar_C_{side}", (0.07, 0.13, 0.62), (side * 0.89, 1.24, 1.59), mats["black_gloss"], bevel=0.012, rot=(0, side * math.radians(-11), 0), parent=root)
        make_beveled_box(f"Pillar_D_{side}", (0.09, 0.22, 0.66), (side * 0.88, 2.48, 1.58), mats["black_gloss"], bevel=0.016, rot=(math.radians(9), side * math.radians(-10), 0), parent=root)

        # Privacy Rear Door & Rear Quarter Windows + Chrome Surround
        make_beveled_box(f"Window_RearDoor_{side}", (0.02, 0.94, 0.49), (side * 0.90, 0.73, 1.56), mats["glass_tint"], bevel=0.005, rot=(0, side * math.radians(-11), 0), parent=root)
        make_beveled_box(f"Window_Quarter_{side}", (0.02, 1.08, 0.49), (side * 0.895, 1.84, 1.56), mats["glass_tint"], bevel=0.005, rot=(0, side * math.radians(-11), 0), parent=root)
        make_beveled_box(f"WindowChromeTop_{side}", (0.028, 2.86, 0.025), (side * 0.84, 1.06, 1.86), mats["chrome"], bevel=0.004, parent=root)
        make_beveled_box(f"WindowChromeBot_{side}", (0.028, 2.28, 0.025), (side * 0.955, 1.38, 1.28), mats["chrome"], bevel=0.004, parent=root)

    # Sloped Windshield Glass (Clear so full OLED cockpit is visible!)
    make_beveled_box(
        "Glass_Windshield",
        (1.66, 0.022, 0.84),
        (0.0, -0.58, 1.60),
        mats["glass_clear"],
        bevel=0.006,
        rot=(math.radians(-40), 0, 0),
        parent=root,
    )

    # Upright Tailgate Lower Panel & Rear Window Glass
    make_beveled_box("PaintBody_Tailgate", (1.82, 0.14, 0.92), (0, 2.61, 0.85), mats["paint"], bevel=0.035, parent=root)
    make_beveled_box(
        "Glass_RearWindow",
        (1.56, 0.022, 0.56),
        (0, 2.57, 1.58),
        mats["glass_tint"],
        bevel=0.005,
        rot=(math.radians(8), 0, 0),
        parent=root,
    )
    # Tailgate signature horizontal chrome bar + license plate recess
    make_beveled_box("Tailgate_ChromeBar", (1.60, 0.04, 0.045), (0, 2.685, 1.25), mats["chrome"], bevel=0.008, parent=root)
    make_beveled_box("RearBumper_Valance", (1.92, 0.18, 0.24), (0, 2.63, 0.42), mats["black_gloss"], bevel=0.03, parent=root)

    # Quad Rectangular Chrome Exhaust Tips (Escalade Sport Platinum / V-Series signature!)
    for sx in (-0.70, -0.52, 0.52, 0.70):
        make_beveled_box(f"Exhaust_{sx:.2f}", (0.13, 0.14, 0.075), (sx, 2.69, 0.36), mats["chrome"], bevel=0.014, parent=root)
        make_beveled_box(f"ExhaustIn_{sx:.2f}", (0.10, 0.04, 0.05), (sx, 2.755, 0.36), mats["black_matte"], bevel=0.004, parent=root)

    # =========================================================================
    # 4. SIGNATURE 2025 CADILLAC ESCALADE FRONT GRILLE, CREST & VERTICAL BLADE LEDS
    # =========================================================================
    # Iconic shield-shaped gloss-black crest grille recess + illuminated chrome surround
    grille_z0, grille_z1 = 0.62, 1.19
    make_beveled_box("Escalade_GrilleBack", (1.16, 0.08, 0.56), (0, -2.66, 0.91), mats["black_gloss"], bevel=0.02, parent=root)

    # Sculpted shield perimeter chrome frame (5-sided Cadillac crest shape!)
    frame_pts = [
        (-0.59, -2.70, 1.18),
        (0.59, -2.70, 1.18),
        (0.54, -2.70, 0.73),
        (0.0, -2.715, 0.59),
        (-0.54, -2.70, 0.73),
    ]
    for i in range(len(frame_pts)):
        p0 = Vector(frame_pts[i])
        p1 = Vector(frame_pts[(i + 1) % len(frame_pts)])
        mid = (p0 + p1) * 0.5
        d = p1 - p0
        ang = math.atan2(d.z, d.x)
        make_beveled_box(
            f"GrilleFrame_{i}",
            (d.length + 0.04, 0.055, 0.042),
            mid,
            mats["chrome"],
            bevel=0.01,
            rot=(0, -ang, 0),
            parent=root,
        )

    # Detailed 3D interwoven Cadillac diamond-chevron grille mesh bars
    for row in range(6):
        rz = 0.67 + row * 0.09
        row_w = 0.96 if row > 1 else 0.72 + row * 0.12
        make_beveled_box(f"GrilleH_{row}", (row_w, 0.032, 0.018), (0, -2.695, rz), mats["dark_alloy"], bevel=0.004, parent=root)
        for col in range(-5, 6):
            cx = col * 0.095
            if abs(cx) < row_w * 0.48:
                make_beveled_box(
                    f"GrilleCell_{row}_{col}",
                    (0.055, 0.038, 0.018),
                    (cx, -2.70, rz + 0.03),
                    mats["chrome"] if (row + col) % 2 == 0 else mats["black_gloss"],
                    bevel=0.004,
                    rot=(0, math.radians(24 if col >= 0 else -24), 0),
                    parent=root,
                )

    # Iconic Cadillac Multi-Color Crest Shield Emblem (Front Grille + Rear Tailgate!)
    for ey, es in [(-2.725, 1.0), (2.70, 0.82)]:
        ez = 0.94 if ey < 0 else 1.15
        make_beveled_box(f"CadCrest_Frame_{ey:.1f}", (0.21 * es, 0.03, 0.115 * es), (0, ey, ez), mats["chrome"], bevel=0.008, parent=root)
        make_beveled_box(f"CadCrest_Gold_{ey:.1f}", (0.06 * es, 0.034, 0.04 * es), (-0.04 * es, ey, ez + 0.02 * es), mats["gold"], bevel=0.002, parent=root)
        make_beveled_box(f"CadCrest_Red_{ey:.1f}", (0.06 * es, 0.034, 0.04 * es), (0.04 * es, ey, ez + 0.02 * es), mats["red_badge"], bevel=0.002, parent=root)
        make_beveled_box(f"CadCrest_Blue_{ey:.1f}", (0.06 * es, 0.034, 0.04 * es), (0.04 * es, ey, ez - 0.02 * es), mats["blue_badge"], bevel=0.002, parent=root)
        make_beveled_box(f"CadCrest_Blk_{ey:.1f}", (0.06 * es, 0.034, 0.04 * es), (-0.04 * es, ey, ez - 0.02 * es), mats["black_gloss"], bevel=0.002, parent=root)

    # Lower front bumper intake & metallic splitter lip
    make_beveled_box("FrontLowerIntake", (1.36, 0.10, 0.20), (0, -2.67, 0.43), mats["black_matte"], bevel=0.02, parent=root)
    make_beveled_box("FrontSkidTrim", (1.42, 0.08, 0.055), (0, -2.69, 0.33), mats["satin_metal"], bevel=0.012, parent=root)

    # SIGNATURE 2025 ESCALADE VERTICAL STACKED LED HEADLIGHTS + HORIZONTAL UPPER DRL BROW!
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        # Slim horizontal upper brow LED & indicator
        make_beveled_box(f"Light_DRL_Brow_{side}", (0.36, 0.06, 0.042), (side * 0.77, -2.66, 1.15), mats["drl"], bevel=0.008, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_F", (0.28, 0.062, 0.028), (side * 0.78, -2.665, 1.11), ind_mat, bevel=0.005, parent=root)
        # Signature tall vertical blade headlamp housing + stacked crystal LED projectors + vertical DRL fang!
        make_beveled_box(f"HeadlampBezel_{side}", (0.14, 0.10, 0.56), (side * 0.87, -2.64, 0.76), mats["black_gloss"], bevel=0.018, parent=root)
        make_beveled_box(f"Light_DRL_Vert_{side}", (0.036, 0.06, 0.50), (side * 0.915, -2.675, 0.76), mats["drl"], bevel=0.008, parent=root)
        for p_idx, pz in enumerate([0.92, 0.78, 0.64]):
            make_beveled_box(f"Light_Headlight_{side}_{p_idx}", (0.065, 0.055, 0.09), (side * 0.845, -2.67, pz), mats["headlight"], bevel=0.012, parent=root)

    # =========================================================================
    # 5. SIGNATURE TOWERING VERTICAL CADILLAC ESCALADE REAR TAILLIGHT BLADES!
    #    Stretches 1.05 meters vertically from bumper up along the D-pillar!
    # =========================================================================
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        # Smoked vertical housing
        make_beveled_box(f"TaillampBezel_{side}", (0.12, 0.12, 1.06), (side * 0.91, 2.61, 1.24), mats["black_gloss"], bevel=0.02, parent=root)
        # Outer full-height glowing ruby LED blade
        make_beveled_box(f"Light_Taillight_{side}", (0.055, 0.065, 0.98), (side * 0.935, 2.655, 1.24), mats["taillight"], bevel=0.012, parent=root)
        # Inner bright brake light segments
        make_beveled_box(f"Light_Brake_{side}", (0.048, 0.068, 0.42), (side * 0.89, 2.658, 1.05), mats["brake"], bevel=0.01, parent=root)
        # Rear amber turn indicator blade
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.042, 0.068, 0.24), (side * 0.89, 2.658, 1.48), ind_mat, bevel=0.008, parent=root)
        # Crisp white reverse lamp lens
        make_beveled_box(f"Light_Reverse_{side}", (0.045, 0.068, 0.14), (side * 0.89, 2.658, 0.74), mats["reverse"], bevel=0.008, parent=root)
    # Center high-mounted spoiler brake light
    make_beveled_box("Light_Brake_CHMSL", (0.58, 0.04, 0.032), (0, 2.71, 1.88), mats["brake"], bevel=0.006, parent=root)

    # =========================================================================
    # 6. FULL MODELED LUXURY INTERIOR (55" PILLAR-TO-PILLAR CURVED OLED COCKPIT!)
    # =========================================================================
    # Cabin floor & cargo floor
    make_beveled_box("Interior_Floor", (1.68, 3.25, 0.08), (0, 0.85, 0.44), mats["carpet"], bevel=0.01, parent=root)
    # Sculpted leather upper dashboard pad
    make_beveled_box("Interior_DashUpper", (1.68, 0.56, 0.24), (0, -0.58, 1.15), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_DashLower", (1.64, 0.48, 0.34), (0, -0.56, 0.86), mats["leather"], bevel=0.03, parent=root)
    make_beveled_box("Interior_DashWood", (1.62, 0.06, 0.075), (0, -0.31, 1.04), mats["wood"], bevel=0.01, parent=root)

    # SIGNATURE 2025 ESCALADE 55-INCH PILLAR-TO-PILLAR CURVED OLED DISPLAY!
    # Built as a smooth curved ribbon with exact 0..1 planar UVs so VehicleModel's live cluster canvas renders crystal-clear!
    oled_rings = []
    oled_segs = 16
    for i in range(oled_segs + 1):
        t = i / oled_segs
        ang = (t - 0.5) * 0.32
        x = (t - 0.5) * 1.48
        y = -0.37 - math.cos(ang) * 0.08
        oled_rings.append([
            (x, y, 1.11),
            (x, y + 0.016, 1.11),
            (x, y + 0.016, 1.29),
            (x, y, 1.29),
        ])
    make_lofted_shell("Interior_Display_OLED55", oled_rings, mats["screen"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True)
    # Brushed metal bezel around 55" OLED
    make_beveled_box("Interior_OLEDBezel", (1.52, 0.04, 0.022), (0, -0.44, 1.105), mats["satin_metal"], bevel=0.005, parent=root)

    # Center console tunnel, wood cupholder cover, metallic rotary controller & lower command screen
    make_beveled_box("Interior_Console", (0.38, 1.26, 0.44), (0, 0.16, 0.72), mats["leather_dark"], bevel=0.04, parent=root)
    make_beveled_box("Interior_ConsoleTop", (0.32, 0.68, 0.04), (0, -0.10, 0.945), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_Armrest", (0.36, 0.52, 0.09), (0, 0.46, 0.96), mats["leather"], bevel=0.03, parent=root)
    make_beveled_box("Interior_RotaryDial", (0.068, 0.068, 0.035), (0, -0.16, 0.975), mats["chrome"], bevel=0.01, parent=root)

    # Steering column & Animated 3-Spoke Cadillac Steering Wheel (positioned cleanly for cockpit eye [-0.46, 1.48, -0.18])
    make_beveled_box("SteeringColumn", (0.11, 0.34, 0.11), (-0.46, -0.42, 1.08), mats["black_matte"], bevel=0.02, rot=(math.radians(22), 0, 0), parent=root)
    build_steering_wheel((-0.46, -0.22, 1.16), mats["leather_dark"], mats["satin_metal"], mats["gold"], parent=root, radius=0.19)

    # Rearview mirror mounted to upper windshield header
    make_beveled_box("Interior_RearviewMirror", (0.24, 0.035, 0.068), (0, -0.44, 1.74), mats["black_gloss"], bevel=0.01, parent=root)

    # 3 Rows of Luxury Quilted Seats (Driver, Passenger, 2nd-Row Captain Chairs, 3rd-Row Bench)
    build_luxury_seat("Seat_Driver", (-0.46, 0.24, 0.56), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Passenger", (0.46, 0.24, 0.56), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Row2_L", (-0.46, 1.18, 0.58), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Row2_R", (0.46, 1.18, 0.58), mats["leather"], mats["satin_metal"], root)
    make_beveled_box("Seat_Row3_Bench", (1.34, 0.48, 0.16), (0, 2.02, 0.64), mats["leather"], bevel=0.04, parent=root)
    make_beveled_box("Seat_Row3_Back", (1.34, 0.14, 0.56), (0, 2.26, 0.96), mats["leather"], bevel=0.04, rot=(math.radians(-12), 0, 0), parent=root)

    # =========================================================================
    # 7. FOUR 24-INCH ESCALADE WHEELS, RED BREMBO CALIPERS & SUSPENSION ARMS
    #    Exact anchors matching VehicleSpecs.ts: FL(-0.88, -1.56), RL(-0.88, +1.51)
    # =========================================================================
    wheel_z = 0.425
    for prefix, pos_bl, is_left in [
        ("FL", (-0.88, -1.56, wheel_z), True),
        ("FR", (0.88, -1.56, wheel_z), False),
        ("RL", (-0.88, 1.51, wheel_z), True),
        ("RR", (0.88, 1.51, wheel_z), False),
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
        cam_loc=(4.9, -5.8, 2.1),
        target=(0.0, 0.0, 1.05),
    )
    print("SUCCESS: Escalade LOD0, LOD1, and Cycles A100 studio preview exported!")
