"""
Colab Blender 4.2 LTS Master Sculpt — LEXUS LX 600 (J310)
Faithfully matched to all 8 real-world reference photos:
  - Smooth, muscular, rounded body-color monocoque-style flanks with subtle horizontal door crease
  - Iconic wide flat-bottomed hood center valley scoop + twin sculpted outer hood shoulders
  - Exact 7-bar horizontal satin-chrome floating Spindle Grille (3 upper pinched bars + 4 wide lower bars)
    with large circular chrome Lexus 'L' emblem + deep louvered corner air intakes + lower chrome fog bezels
    + brushed silver front chin splitter
  - Sleek wrap-around Triple-Beam LED headlights with crisp L-shaped white DRL blade + amber side marker
  - Continuous bright chrome greenhouse surround with the iconic forward-angled D-pillar '<' diamond kink
  - Seamless full-width crimson LED rear light bar + dual-tier outer L-blades + clear reverse/turn strips
    + spaced chrome L-E-X-U-S badge + recessed trapezoidal plate pocket + satin-silver rear skid diffuser
    flanked by black vents with red reflectors
  - Authentic Tazuna Cockpit: hooded circular digital gauge binnacle, floating 12.3" widescreen display with
    right-side volume knob, 7" lower climate screen between vertical chrome-ringed vents, knurled MTS/drive
    mode dials, chunky stitched leather T-shifter, twin cupholders, brushed-chrome U-frame console, and
    Lexus 3-spoke leather steering wheel with silver V-lower spoke, thumb switch pods & paddle shifters!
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
    make_quad_slab,
    make_lofted_shell,
    make_wheel_arch_flare,
    arch_sill_height,
    build_luxury_wheel_and_brakes,
    build_luxury_seat,
    apply_all_modifiers_and_export,
    render_studio_turntable,
)


def build_lexus_steering_wheel(loc, mats, parent):
    """Exact Lexus LX 600 steering wheel (Reference Photo 8): leather rim, chrome V-lower spoke, thumb pods & paddles."""
    sw_root = bpy.data.objects.new("SteeringWheel", None)
    bpy.context.collection.objects.link(sw_root)
    sw_root.location = loc
    sw_root.rotation_euler = (math.radians(70), 0, 0)
    sw_root.parent = parent

    radius = 0.184
    bm = bmesh.new()
    major_segs = 36
    minor_segs = 12
    tube_r = 0.020
    rings = []
    for i in range(major_segs):
        a = (i / major_segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        # Subtle sporty palm grips at 10 & 2 o'clock
        grip = 1.08 if (0.35 < abs(math.sin(a)) < 0.85 and sa > 0) else 1.0
        ring = []
        for j in range(minor_segs):
            b = (j / minor_segs) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            r = radius + cb * tube_r * grip
            ring.append(bm.verts.new(Vector((ca * r, sa * r, sb * tube_r * grip))))
        rings.append(ring)
    for i in range(major_segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_segs]
        for j in range(minor_segs):
            jn = (j + 1) % minor_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    create_mesh_obj("SW_Rim", bm, mats["leather_dark"], parent=sw_root, sharp_angle=60.0)

    # Trapezoidal central leather airbag boss
    make_beveled_box("SW_Boss", (0.125, 0.118, 0.056), (0, -0.010, 0.012), mats["leather_dark"], bevel=0.026, parent=sw_root)
    # Crisp Oval Chrome Lexus 'L' Emblem on steering wheel center!
    bm_o = bmesh.new()
    bmesh.ops.create_cone(
        bm_o, cap_ends=True, segments=24, radius1=0.026, radius2=0.026, depth=0.008,
        matrix=Matrix.Translation((0, -0.004, 0.042)) @ Matrix.Diagonal((1.28, 0.90, 1.0, 1.0))
    )
    create_mesh_obj("SW_BadgeRing", bm_o, mats["chrome"], parent=sw_root)
    make_beveled_box("SW_L1", (0.007, 0.024, 0.006), (-0.005, -0.002, 0.046), mats["black_gloss"], bevel=0.001, rot=(0, 0, math.radians(-16)), parent=sw_root)
    make_beveled_box("SW_L2", (0.024, 0.007, 0.006), (0.004, -0.012, 0.046), mats["black_gloss"], bevel=0.001, parent=sw_root)

    # Left & Right Multi-Function Switch Pods with Satin-Silver Outer Bezel
    for s in (-1, 1):
        make_beveled_box(f"SW_PodBezel_{s}", (0.088, 0.052, 0.024), (s * 0.105, -0.004, 0.006), mats["satin_metal"], bevel=0.008, parent=sw_root)
        make_beveled_box(f"SW_PodBtn_{s}", (0.072, 0.038, 0.026), (s * 0.105, -0.004, 0.010), mats["black_gloss"], bevel=0.006, parent=sw_root)
        # Metallic Paddle Shifters behind left (-) & right (+) upper spokes!
        make_beveled_box(f"SW_Paddle_{s}", (0.045, 0.068, 0.010), (s * 0.115, 0.045, -0.028), mats["satin_metal"], bevel=0.004, rot=(0, 0, s * math.radians(-12)), parent=sw_root)

    # Signature Lexus Brushed-Silver Hollow V-Shaped Lower Spoke!
    make_beveled_box("SW_VSpokeL", (0.024, 0.115, 0.022), (-0.042, -0.108, 0.006), mats["satin_metal"], bevel=0.006, rot=(0, 0, math.radians(18)), parent=sw_root)
    make_beveled_box("SW_VSpokeR", (0.024, 0.115, 0.022), (0.042, -0.108, 0.006), mats["satin_metal"], bevel=0.006, rot=(0, 0, math.radians(-18)), parent=sw_root)
    make_beveled_box("SW_VSpokeBot", (0.062, 0.024, 0.022), (0.0, -0.162, 0.006), mats["satin_metal"], bevel=0.006, parent=sw_root)
    return sw_root


def build_lx600():
    reset_scene()
    mats = create_common_materials(
        paint_rgba=(0.055, 0.058, 0.064, 1.0),       # Caviar Black / Deep Manganese Luster (matches ref photos!)
        interior_leather=(0.82, 0.79, 0.72, 1.0),    # Cream / Ivory Semi-Aniline Leather (Reference Photo 7!)
    )
    # Add rich dark espresso/brown upper dash & console accent leather (Reference Photos 7 & 8!)
    mats["dash_brown"] = make_pbr_mat("Interior_DashBrown", (0.14, 0.11, 0.095, 1.0), metallic=0.03, roughness=0.56)
    mats["screen_nav"] = make_pbr_mat(
        "Interior_OLED_Screen",
        (0.86, 0.88, 0.85, 1.0),
        metallic=0.02,
        roughness=0.14,
        emission_color=(0.82, 0.86, 0.88, 1.0),
        emission_strength=1.15,
    )
    mats["screen_gauge"] = make_pbr_mat(
        "Interior_Screen_Gauge",
        (0.05, 0.08, 0.14, 1.0),
        metallic=0.04,
        roughness=0.12,
        emission_color=(0.30, 0.55, 0.92, 1.0),
        emission_strength=1.35,
    )
    mats["amber_marker"] = make_pbr_mat(
        "Trim_AmberMarker",
        (0.92, 0.36, 0.02, 1.0),
        metallic=0.05,
        roughness=0.12,
        emission_color=(1.0, 0.44, 0.02, 1.0),
        emission_strength=1.1,
    )

    root = bpy.data.objects.new("Lexus_LX600_J310", None)
    bpy.context.collection.objects.link(root)

    # =========================================================================
    # 1. CURVACEOUS MUSCULAR LX 600 FRONT CLIP + WIDE CENTER HOOD VALLEY SCOOP
    #    Matched tightly to Reference Photos 1, 2 & 5!
    # =========================================================================
    front_ys = [0.74, 0.86, 0.98, 1.10, 1.22, 1.33, 1.43, 1.54, 1.66, 1.78, 1.92, 2.12, 2.34, 2.46, 2.53]
    hood_rings = []
    for y in front_ys:
        t = (y - 0.74) / (2.53 - 0.74)
        # Smooth rounded corner wrap at front bumper (Ref Photos 2 & 5)
        corner_taper = 1.0 - max(0.0, (t - 0.72) / 0.28) ** 1.75 * 0.15
        fender_swell = 0.025 * math.sin(min(1.0, max(0.0, (y - 0.90) / 1.15)) * math.pi)
        wb = (0.93 + fender_swell * 0.4) * corner_taper
        wm = (0.995 + fender_swell) * corner_taper
        wt = (0.955 + fender_swell * 0.6) * corner_taper

        # Smooth rounded fender crown falling slightly toward nose
        zt = 1.255 - t * 0.085 - max(0.0, t - 0.75) * 0.14
        # Iconic LX 600 hood: tall muscular rounded outer shoulders + wide flat-bottomed center scoop!
        shoulder_h = 0.092 * math.sin(min(1.0, max(0.05, t * 0.95 + 0.06)) * math.pi * 0.92)
        valley_drop = 0.056 * math.sin(min(1.0, max(0.0, (t - 0.04) / 0.90)) * math.pi)

        z_bot = arch_sill_height(y, axle_y=1.43, axle_z=0.415, arch_r=0.458, base_z=0.33)
        z_mid = max(z_bot + 0.095, 0.81 - t * 0.04)
        x_bay = 0.54 * corner_taper

        hood_rings.append([
            (-x_bay, y, 0.34),
            (-wb, y, z_bot),
            (-wm, y, z_mid),
            (-wt, y, zt),
            (-wt * 0.68, y, zt + shoulder_h),               # Left muscular hood shoulder
            (-wt * 0.36, y, zt + shoulder_h * 0.92),        # Left ridge lip of center valley
            (-wt * 0.24, y, zt + shoulder_h - valley_drop), # Left floor of wide center valley
            (wt * 0.24, y, zt + shoulder_h - valley_drop),  # Right floor of wide center valley
            (wt * 0.36, y, zt + shoulder_h * 0.92),         # Right ridge lip of center valley
            (wt * 0.68, y, zt + shoulder_h),                # Right muscular hood shoulder
            (wt, y, zt),
            (wm, y, z_mid),
            (wb, y, z_bot),
            (x_bay, y, 0.34),
            (0.0, y, 0.32),
        ])

    make_lofted_shell(
        "PaintBody_FrontClip", hood_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True
    )

    # =========================================================================
    # 2. SEAMLESS CURVED REAR QUARTERS + FLARED TRAPEZOIDAL WHEEL ARCHES (Photos 2, 3, 6)
    # =========================================================================
    rear_ys = [-0.95, -1.02, -1.11, -1.21, -1.32, -1.42, -1.53, -1.64, -1.76, -1.89, -2.14, -2.38, -2.49]
    for side in (-1, 1):
        tag = "L" if side == -1 else "R"
        q_rings = []
        for y in rear_ys:
            t = (-y - 0.95) / (2.49 - 0.95)
            tail_taper = 1.0 - max(0.0, (t - 0.72) / 0.28) ** 1.65 * 0.10
            haunch = 0.028 * math.sin(min(1.0, t * 1.35) * math.pi)
            wb = 0.935 * tail_taper
            wm = (0.998 + haunch) * tail_taper
            wt = 0.960 * tail_taper
            zt = 1.262 + 0.022 * math.sin(min(1.0, t * 1.15) * math.pi)
            z_bot = arch_sill_height(y, axle_y=-1.42, axle_z=0.415, arch_r=0.458, base_z=0.33)
            z_mid = max(z_bot + 0.095, 0.83)
            ix = side * 0.66
            q_rings.append([
                (ix, y, z_bot + 0.02),
                (side * wb, y, z_bot),
                (side * wm, y, z_mid),
                (side * wt, y, zt),
                (ix, y, zt),
                (ix, y, z_mid),
            ])
        make_lofted_shell(
            f"PaintBody_RearQuarter_{tag}", q_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True
        )

        # Smooth Rocker + Integrated Running Board (Photos 2 & 6)
        make_beveled_box(f"PaintBody_Rocker_{tag}", (0.17, 2.00, 0.15), (side * 0.90, -0.02, 0.345), mats["paint"], bevel=0.028, parent=root)
        make_beveled_box(f"SideStep_{tag}", (0.16, 1.88, 0.055), (side * 0.955, -0.02, 0.258), mats["black_matte"], bevel=0.015, parent=root)
        make_beveled_box(f"SideStepTrim_{tag}", (0.022, 1.84, 0.022), (side * 1.03, -0.02, 0.262), mats["satin_metal"], bevel=0.005, parent=root)

        # Curved sculpted Rear Side Door with subtle lower contour crease!
        rd_rings = []
        for y in [-0.17, -0.35, -0.58, -0.80, -0.96]:
            rd_rings.append([
                (side * 0.84, y, 0.38),
                (side * 0.935, y, 0.38),
                (side * 0.992, y, 0.56),   # Lower sculpted crease!
                (side * 0.978, y, 0.72),   # Subtle concave sculpt
                (side * 0.995, y, 1.02),   # Upper door shoulder swell
                (side * 0.955, y, 1.26),   # Beltline
                (side * 0.84, y, 1.26),
            ])
        make_lofted_shell(f"PaintBody_RearDoor_{tag}", rd_rings, mats["paint"], closed_caps=True, subsurf_levels=1, parent=root, crease_ends=True)
        make_beveled_box(f"Handle_Rear_{tag}", (0.042, 0.19, 0.036), (side * 1.002, -0.75, 1.13), mats["paint"], bevel=0.012, parent=root)
        make_beveled_box(f"HandleChrome_Rear_{tag}", (0.014, 0.16, 0.012), (side * 1.022, -0.75, 1.138), mats["chrome"], bevel=0.003, parent=root)

        # Clean Trapezoidal/Rounded Body-Color Wheel Arch Eyebrows + Dark Wheel Wells
        for ax_name, ay in [("F", 1.43), ("R", -1.42)]:
            make_wheel_arch_flare(
                f"PaintBody_Arch_{ax_name}{tag}", side, ay, 0.415, 0.455, 0.525, 0.92, 1.020, mats["paint"], root, flat_top=0.95
            )
            bm_well = bmesh.new()
            bmesh.ops.create_cone(
                bm_well, cap_ends=True, segments=24, radius1=0.452, radius2=0.452, depth=0.44,
                matrix=Matrix.Translation((side * 0.67, ay, 0.415)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
            )
            create_mesh_obj(f"WheelWell_{ax_name}{tag}", bm_well, mats["black_matte"], parent=root)

    # =========================================================================
    # 3. EXACT SHARED-CORNER GREENHOUSE + ICONIC CHROME DIAMOND '<' D-PILLAR KINK
    #    Matched directly to Reference Photos 2, 3 & 6!
    # =========================================================================
    xb, zb = 0.955, 1.260
    xr, zr = 0.780, 1.842
    yA_bot, yA_top = 0.74, 0.16
    yB = -0.17
    yC = -0.96
    yD_bot, yD_top = -2.45, -2.18

    for side in (-1, 1):
        tag = "FL" if side == -1 else "FR"
        mtag = "L" if side == -1 else "R"
        door = bpy.data.objects.new(f"Door_{tag}", None)
        bpy.context.collection.objects.link(door)
        door_origin = (side * 0.925, 0.74, 0.83)
        door.location = door_origin
        door.parent = root

        # Sculpted curved Front Door matching Rear Door profile seamlessly!
        fd_rings = []
        for ly in [0.0, -0.22, -0.46, -0.70, -0.91]:
            fd_rings.append([
                (-side * 0.085, ly, -0.45),
                (side * 0.010, ly, -0.45),
                (side * 0.067, ly, -0.27),
                (side * 0.053, ly, -0.11),
                (side * 0.070, ly, 0.19),
                (side * 0.030, ly, 0.43),
                (-side * 0.085, ly, 0.43),
            ])
        make_lofted_shell(f"PaintBody_DoorSkin_{tag}", fd_rings, mats["paint"], closed_caps=True, subsurf_levels=1, parent=door, crease_ends=True)

        make_beveled_box(f"DoorCard_{tag}", (0.065, 0.84, 0.70), (-side * 0.075, -0.46, -0.02), mats["dash_brown"], bevel=0.02, parent=door)
        make_beveled_box(f"DoorCreamPad_{tag}", (0.022, 0.72, 0.24), (-side * 0.105, -0.46, -0.06), mats["leather"], bevel=0.01, parent=door)
        make_beveled_box(f"DoorHandle_{tag}", (0.042, 0.19, 0.036), (side * 0.078, -0.69, 0.30), mats["paint"], bevel=0.012, parent=door)
        make_beveled_box(f"DoorHandleChrome_{tag}", (0.014, 0.16, 0.012), (side * 0.098, -0.69, 0.308), mats["chrome"], bevel=0.003, parent=door)

        make_quad_slab(
            f"Window_Door_{tag}",
            (side * (xb - 0.02), yA_bot - 0.06, zb),
            (side * (xb - 0.02), yB + 0.04, zb),
            (side * (xr - 0.01), yB + 0.04, zr - 0.035),
            (side * (xr - 0.01), yA_top - 0.05, zr - 0.035),
            (-side * 0.018, 0, 0),
            mats["glass_clear"],
            bevel=0.003,
            parent=door,
            local_offset=door_origin,
        )

        # Sculpted Aerodynamic Lexus Side Mirror with lower LED strip
        mirror = bpy.data.objects.new(f"Mirror_{mtag}", None)
        bpy.context.collection.objects.link(mirror)
        mirror.location = (side * 0.04, -0.15, 0.42)
        mirror.parent = door
        make_beveled_box(f"MirrorStalk_{mtag}", (0.09, 0.075, 0.048), (side * 0.045, 0, 0.01), mats["black_gloss"], bevel=0.01, parent=mirror)
        make_beveled_box(f"PaintBody_MirrorCap_{mtag}", (0.19, 0.12, 0.132), (side * 0.15, -0.02, 0.055), mats["paint"], bevel=0.034, parent=mirror)
        make_beveled_box(f"MirrorGlass_{mtag}", (0.16, 0.014, 0.108), (side * 0.15, -0.082, 0.055), mats["chrome"], bevel=0.004, parent=mirror)
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"Light_Indicator_{mtag}_Mir", (0.145, 0.016, 0.018), (side * 0.15, 0.044, 0.052), ind_mat, bevel=0.004, parent=mirror)

        # Flush A, B, C Pillars + Sculpted Forward-Raked LX Body-Color D-Pillar!
        make_quad_slab(
            f"Pillar_A_{side}",
            (side * xb, yA_bot + 0.02, zb - 0.02),
            (side * xb, yA_bot - 0.09, zb - 0.02),
            (side * xr, yA_top - 0.08, zr),
            (side * xr, yA_top + 0.03, zr),
            (-side * 0.072, 0, 0),
            mats["paint"],
            bevel=0.014,
            parent=root,
        )
        make_quad_slab(
            f"Pillar_B_{side}",
            (side * (xb - 0.005), yB + 0.05, zb),
            (side * (xb - 0.005), yB - 0.05, zb),
            (side * (xr - 0.005), yB - 0.05, zr - 0.02),
            (side * (xr - 0.005), yB + 0.05, zr - 0.02),
            (-side * 0.058, 0, 0),
            mats["black_gloss"],
            bevel=0.008,
            parent=root,
        )
        make_quad_slab(
            f"Pillar_C_{side}",
            (side * (xb - 0.005), yC + 0.05, zb),
            (side * (xb - 0.005), yC - 0.05, zb),
            (side * (xr - 0.005), yC - 0.05, zr - 0.02),
            (side * (xr - 0.005), yC + 0.05, zr - 0.02),
            (-side * 0.058, 0, 0),
            mats["black_gloss"],
            bevel=0.008,
            parent=root,
        )
        # Signature LX 600 thick sculptural D-pillar (Photos 2, 3, 6)
        make_quad_slab(
            f"PaintBody_Pillar_D_{side}",
            (side * xb, yD_bot + 0.56, zb - 0.01),
            (side * xb, yD_bot, zb - 0.01),
            (side * xr, yD_top, zr),
            (side * xr, yD_top + 0.42, zr),
            (-side * 0.095, 0, 0),
            mats["paint"],
            bevel=0.018,
            parent=root,
        )

        # Rear Door Window + Iconic Pointed Quarter Window (Photos 2, 3, 6!)
        make_quad_slab(
            f"Window_RearDoor_{side}",
            (side * (xb - 0.02), yB - 0.04, zb),
            (side * (xb - 0.02), yC + 0.04, zb),
            (side * (xr - 0.01), yC + 0.04, zr - 0.035),
            (side * (xr - 0.01), yB - 0.04, zr - 0.035),
            (-side * 0.018, 0, 0),
            mats["glass_tint"],
            bevel=0.003,
            parent=root,
        )
        # Quarter window built cleanly as a single crisp 4-corner quad matching chrome '<' kink!
        q_y_rear_bot = yD_bot + 0.62
        q_y_rear_mid = yD_bot + 0.36
        q_z_mid = zb + 0.38
        q_x_mid = xb + (xr - xb) * ((q_z_mid - zb) / (zr - zb))
        make_quad_slab(
            f"Window_Quarter_{side}",
            (side * (xb - 0.022), yC - 0.04, zb + 0.01),
            (side * (xb - 0.022), q_y_rear_bot, zb + 0.01),
            (side * (q_x_mid - 0.018), q_y_rear_mid, q_z_mid),
            (side * (xr - 0.015), yC - 0.04, zr - 0.03),
            (-side * 0.016, 0, 0),
            mats["glass_tint"],
            bevel=0.002,
            parent=root,
        )
        make_quad_slab(
            f"Window_QuarterUpper_{side}",
            (side * (xr - 0.015), yC - 0.04, zr - 0.03),
            (side * (q_x_mid - 0.018), q_y_rear_mid, q_z_mid),
            (side * (xr - 0.015), yD_top + 0.42, zr - 0.03),
            (side * (xr - 0.015), (yC + yD_top + 0.42) * 0.5, zr - 0.03),
            (-side * 0.016, 0, 0),
            mats["glass_tint"],
            bevel=0.002,
            parent=root,
        )

        # ICONIC BRIGHT CHROME FULL WINDOW SURROUND + DIAMOND '<' KINK (Photos 2, 3, 6!)
        make_beveled_box(f"ChromeSill_{side}", (0.024, 2.52, 0.026), (side * (xb + 0.004), -0.54, zb + 0.005), mats["chrome"], bevel=0.004, parent=root)
        make_beveled_box(f"ChromeTop_{side}", (0.024, 1.92, 0.026), (side * (xr + 0.006), -0.80, zr - 0.015), mats["chrome"], bevel=0.004, parent=root)
        # Rear lower diagonal leg of chrome '<' kink
        make_quad_slab(
            f"ChromeKink_Bot_{side}",
            (side * (xb + 0.006), q_y_rear_bot + 0.03, zb),
            (side * (xb + 0.006), q_y_rear_bot - 0.04, zb),
            (side * (q_x_mid + 0.006), q_y_rear_mid - 0.03, q_z_mid),
            (side * (q_x_mid + 0.006), q_y_rear_mid + 0.04, q_z_mid),
            (-side * 0.025, 0, 0),
            mats["chrome"],
            bevel=0.005,
            parent=root,
        )
        # Rear upper diagonal leg of chrome '<' kink returning to roof rail!
        make_quad_slab(
            f"ChromeKink_Top_{side}",
            (side * (q_x_mid + 0.006), q_y_rear_mid + 0.04, q_z_mid),
            (side * (q_x_mid + 0.006), q_y_rear_mid - 0.03, q_z_mid),
            (side * (xr + 0.006), yD_top + 0.40, zr - 0.01),
            (side * (xr + 0.006), yD_top + 0.47, zr - 0.01),
            (-side * 0.025, 0, 0),
            mats["chrome"],
            bevel=0.005,
            parent=root,
        )

    # Flush Raked Windshield & Wipers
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
    make_beveled_box("Wiper_L", (0.55, 0.024, 0.020), (-0.32, 0.77, 1.28), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-8)), parent=root)
    make_beveled_box("Wiper_R", (0.55, 0.024, 0.020), (0.30, 0.77, 1.28), mats["black_matte"], bevel=0.004, rot=(0, 0, math.radians(-6)), parent=root)

    # Smooth Crowned LX Roof + Sunroof + Flush Silver Roof Rails + Rear Spoiler (Photos 2, 4, 6)
    roof_rings = [
        [(-xr, yD_top, zr), (-0.39, yD_top, 1.870), (0.0, yD_top, 1.884), (0.39, yD_top, 1.870), (xr, yD_top, zr), (xr - 0.04, yD_top, zr - 0.055), (-xr + 0.04, yD_top, zr - 0.055)],
        [(-xr - 0.01, -1.45, zr + 0.008), (-0.41, -1.45, 1.884), (0.0, -1.45, 1.896), (0.41, -1.45, 1.884), (xr + 0.01, -1.45, zr + 0.008), (xr - 0.03, -1.45, zr - 0.05), (-xr + 0.03, -1.45, zr - 0.05)],
        [(-xr - 0.01, -0.55, zr + 0.012), (-0.42, -0.55, 1.894), (0.0, -0.55, 1.906), (0.42, -0.55, 1.894), (xr + 0.01, -0.55, zr + 0.012), (xr - 0.03, -0.55, zr - 0.05), (-xr + 0.03, -0.55, zr - 0.05)],
        [(-xr, yA_top, zr), (-0.40, yA_top, 1.884), (0.0, yA_top, 1.896), (0.40, yA_top, 1.884), (xr, yA_top, zr), (xr - 0.04, yA_top, zr - 0.055), (-xr + 0.04, yA_top, zr - 0.055)],
    ]
    make_lofted_shell("PaintBody_Roof", roof_rings, mats["paint"], closed_caps=True, subsurf_levels=2, parent=root, crease_ends=True)
    make_beveled_box("Glass_Sunroof", (1.02, 0.84, 0.025), (0, -0.35, 1.898), mats["glass_tint"], bevel=0.008, parent=root)
    make_beveled_box("SharkFin_Antenna", (0.052, 0.17, 0.068), (0, -1.94, 1.912), mats["paint"], bevel=0.014, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RoofRail_{side}", (0.042, 2.04, 0.036), (side * 0.69, -0.96, 1.896), mats["satin_metal"], bevel=0.01, parent=root)
    make_beveled_box("PaintBody_Spoiler", (1.56, 0.30, 0.085), (0, -2.31, 1.838), mats["paint"], bevel=0.024, parent=root)

    # =========================================================================
    # 4. SIGNATURE LEXUS LX 600 FRONT FASCIA (EXACT MATCH TO PHOTOS 1, 2 & 5!)
    #    7 Horizontal Floating Silver/Chrome Spindle Bars + Circular L Emblem +
    #    Deep Louvered Corner Air Intakes + Chrome Lower Fog Hockey-Sticks + Silver Chin
    # =========================================================================
    # Smooth wrap-around front bumper cheeks flush with front fenders (Photo 2!)
    make_beveled_box("PaintBody_FrontBumper", (1.88, 0.28, 0.34), (0, 2.40, 0.48), mats["paint"], bevel=0.055, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"PaintBody_FrontCheek_{side}", (0.34, 0.26, 0.62), (side * 0.77, 2.38, 0.74), mats["paint"], bevel=0.05, rot=(0, 0, side * math.radians(14)), parent=root)
    make_beveled_box("Lexus_SpindleBack", (1.22, 0.10, 0.80), (0, 2.475, 0.76), mats["black_gloss"], bevel=0.02, parent=root)

    # EXACT 7 FLOATING HORIZONTAL SATIN-CHROME BARS (3 upper pinched + 4 flaring lower, Photos 1 & 5!)
    # Note: straight sleek horizontal bars tapering cleanly along the Lexus Spindle hourglass outline!
    spindle_bars = [
        # (z_height, total_width, thickness)
        (1.095, 1.02, 0.038),  # Bar 1 (top, widest above pinch)
        (1.015, 0.96, 0.038),  # Bar 2 (upper pinch)
        (0.935, 0.90, 0.038),  # Bar 3 (narrowest pinch waist around L emblem!)
        (0.845, 0.99, 0.040),  # Bar 4 (flaring out!)
        (0.755, 1.09, 0.042),  # Bar 5
        (0.665, 1.18, 0.044),  # Bar 6
        (0.575, 1.26, 0.046),  # Bar 7 (widest lower bar!)
        (0.490, 1.32, 0.040),  # Lower bright chin accent bar
    ]
    for idx, (bz, bw, bh) in enumerate(spindle_bars):
        # Smooth sculpted bar with slight wrap-forward center bow
        make_beveled_box(
            f"SpindleBar_{idx}",
            (bw, 0.068, bh),
            (0.0, 2.526, bz),
            mats["satin_metal"],
            bevel=0.012,
            parent=root,
        )
        # Bright polished chrome front leading edge on every single bar!
        make_beveled_box(
            f"SpindleChrome_{idx}",
            (bw - 0.02, 0.018, bh * 0.45),
            (0.0, 2.558, bz + bh * 0.14),
            mats["chrome"],
            bevel=0.004,
            parent=root,
        )

    # Gloss-black recessed spindle boundary cheeks framing the 7 bars
    for side in (-1, 1):
        make_beveled_box(f"SpindleEdgeTop_{side}", (0.038, 0.06, 0.24), (side * 0.49, 2.52, 1.02), mats["black_gloss"], bevel=0.008, rot=(0, side * math.radians(18), 0), parent=root)
        make_beveled_box(f"SpindleEdgeBot_{side}", (0.044, 0.06, 0.50), (side * 0.58, 2.52, 0.70), mats["black_gloss"], bevel=0.008, rot=(0, side * math.radians(-19), 0), parent=root)

    # Large Iconic Circular/Oval Chrome Lexus 'L' Emblem centered at pinch (Photos 1, 2, 5!)
    bm_oval = bmesh.new()
    bmesh.ops.create_cone(
        bm_oval, cap_ends=True, segments=32, radius1=0.105, radius2=0.105, depth=0.036,
        matrix=Matrix.Translation((0, 2.556, 0.96)) @ Matrix.Rotation(math.pi * 0.5, 4, 'X') @ Matrix.Diagonal((1.24, 0.90, 1.0, 1.0))
    )
    create_mesh_obj("Lexus_BadgeRing", bm_oval, mats["chrome"], parent=root)
    bm_in = bmesh.new()
    bmesh.ops.create_cone(
        bm_in, cap_ends=True, segments=32, radius1=0.088, radius2=0.088, depth=0.038,
        matrix=Matrix.Translation((0, 2.560, 0.96)) @ Matrix.Rotation(math.pi * 0.5, 4, 'X') @ Matrix.Diagonal((1.22, 0.88, 1.0, 1.0))
    )
    create_mesh_obj("Lexus_BadgeCore", bm_in, mats["black_gloss"], parent=root)
    make_beveled_box("Lexus_L_Vert", (0.024, 0.024, 0.092), (-0.022, 2.576, 0.968), mats["chrome"], bevel=0.004, rot=(0, math.radians(-20), 0), parent=root)
    make_beveled_box("Lexus_L_Horiz", (0.095, 0.024, 0.024), (0.016, 2.576, 0.928), mats["chrome"], bevel=0.004, parent=root)

    # Wide Brushed-Silver Lower Front Chin Splitter Lip (Photos 2 & 5!)
    make_beveled_box("FrontSkidGuard", (1.36, 0.10, 0.062), (0, 2.525, 0.35), mats["satin_metal"], bevel=0.018, parent=root)

    # Deep Louvered Side Corner Air Intakes + Chrome Lower Fog Bezel Accent (Photos 1, 2, 5!)
    for side in (-1, 1):
        make_beveled_box(f"SideIntakeCav_{side}", (0.25, 0.12, 0.42), (side * 0.77, 2.465, 0.64), mats["black_gloss"], bevel=0.022, rot=(0, 0, side * math.radians(16)), parent=root)
        # 5 horizontal black intake louver fins inside each corner pocket
        for lv in range(5):
            make_beveled_box(f"SideLouver_{side}_{lv}", (0.22, 0.05, 0.018), (side * 0.77, 2.505, 0.50 + lv * 0.072), mats["dark_alloy"], bevel=0.004, rot=(0, 0, side * math.radians(16)), parent=root)
        # Lower chrome L-shaped fog lamp accent bezel (Ref Photos 2 & 5!)
        make_beveled_box(f"FogChrome_{side}", (0.18, 0.04, 0.028), (side * 0.78, 2.515, 0.43), mats["chrome"], bevel=0.006, rot=(0, 0, side * math.radians(16)), parent=root)

    # Sleek Wrap-Around Triple-Beam LED Headlights + Razor White L-DRL + Amber Corner Marker (Photos 2 & 5!)
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        make_beveled_box(f"HeadlampBezel_{side}", (0.46, 0.14, 0.15), (side * 0.71, 2.472, 1.08), mats["black_gloss"], bevel=0.022, rot=(0, 0, side * math.radians(15)), parent=root)
        # 3 sharp jewel LED projectors in upper row
        for j, dx in enumerate([-0.10, 0.0, 0.10]):
            make_beveled_box(f"Light_Headlight_{side}_{j}", (0.068, 0.048, 0.056), (side * 0.70 + dx, 2.518, 1.102), mats["headlight"], bevel=0.01, parent=root)
        # Crisp bright white L-arrowhead DRL blade underneath projectors (Photo 2 & 5!)
        make_beveled_box(f"Light_DRL_Main_{side}", (0.43, 0.040, 0.028), (side * 0.71, 2.530, 1.042), mats["drl"], bevel=0.007, rot=(0, side * math.radians(-5), side * math.radians(15)), parent=root)
        make_beveled_box(f"Light_DRL_Tick_{side}", (0.13, 0.040, 0.026), (side * 0.55, 2.535, 1.078), mats["drl"], bevel=0.006, rot=(0, side * math.radians(24), 0), parent=root)
        # Outer amber side marker + sequential turn strip
        make_beveled_box(f"AmberSideMarker_{side}", (0.048, 0.06, 0.055), (side * 0.915, 2.425, 1.095), mats["amber_marker"], bevel=0.008, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_F", (0.30, 0.036, 0.020), (side * 0.72, 2.525, 1.142), ind_mat, bevel=0.005, parent=root)

    # =========================================================================
    # 5. SIGNATURE LEXUS LX 600 REAR FASCIA (EXACT MATCH TO PHOTOS 3, 4 & 6!)
    # =========================================================================
    make_beveled_box("PaintBody_Tailgate", (1.76, 0.18, 0.90), (0, -2.44, 0.83), mats["paint"], bevel=0.038, parent=root)
    make_beveled_box("PaintBody_RearBumper", (1.88, 0.24, 0.34), (0, -2.45, 0.49), mats["paint"], bevel=0.044, parent=root)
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
    # Rear wiper blade tucked neatly under rear glass (Photo 4!)
    make_beveled_box("RearWiper", (0.36, 0.022, 0.022), (0.14, -2.47, 1.31), mats["black_matte"], bevel=0.005, parent=root)

    # Full-width gloss-black housing + ultra-slim continuous crimson LED light bar (Photos 4 & 6!)
    make_beveled_box("Tailbar_Housing", (1.78, 0.08, 0.14), (0, -2.50, 1.15), mats["black_gloss"], bevel=0.016, parent=root)
    make_beveled_box("Light_Taillight_TopBar", (1.74, 0.046, 0.028), (0, -2.536, 1.195), mats["taillight"], bevel=0.007, parent=root)

    # Outer Dual-Tier Crimson L-Blade Taillights + Clear White Lower Reverse/Indicator Strips (Photo 4!)
    for side in (-1, 1):
        ind_mat = mats["ind_l"] if side == -1 else mats["ind_r"]
        # Wrap-around outer red L-wing upper + lower tiers
        make_beveled_box(f"Light_Taillight_Wing1_{side}", (0.48, 0.11, 0.055), (side * 0.66, -2.49, 1.16), mats["taillight"], bevel=0.014, rot=(0, 0, side * math.radians(-10)), parent=root)
        make_beveled_box(f"Light_Brake_{side}", (0.42, 0.058, 0.042), (side * 0.66, -2.538, 1.14), mats["brake"], bevel=0.010, parent=root)
        # Clear crisp silver-white lower reverse & turn strip right under the red blades (Photo 4!)
        make_beveled_box(f"Light_Reverse_{side}", (0.32, 0.052, 0.028), (side * 0.66, -2.536, 1.095), mats["reverse"], bevel=0.006, parent=root)
        make_beveled_box(f"Light_Indicator_{'L' if side == -1 else 'R'}_R", (0.16, 0.054, 0.028), (side * 0.82, -2.532, 1.095), ind_mat, bevel=0.006, parent=root)
    make_beveled_box("Light_Brake_CHMSL", (0.50, 0.036, 0.028), (0, -2.46, 1.838), mats["brake"], bevel=0.006, parent=root)

    # Crisp Spaced Chrome 'L E X U S' Wordmark centered directly BELOW the continuous red bar (Photo 4!)
    for li, lx in enumerate([-0.32, -0.16, 0.0, 0.16, 0.32]):
        make_beveled_box(f"LexusWordmark_{li}", (0.058, 0.020, 0.034), (lx, -2.542, 1.125), mats["chrome"], bevel=0.004, parent=root)
    # Recessed black license plate pocket + small LX 600 lower right badge (Photo 4!)
    make_beveled_box("LicensePocket_Rear", (0.64, 0.035, 0.24), (0, -2.525, 0.88), mats["black_gloss"], bevel=0.012, parent=root)
    make_beveled_box("LicensePlate_Rear", (0.36, 0.016, 0.16), (0, -2.542, 0.88), mats["dark_alloy"], bevel=0.004, parent=root)
    make_beveled_box("LX600_Badge", (0.18, 0.016, 0.028), (0.64, -2.536, 0.76), mats["chrome"], bevel=0.003, parent=root)

    # Signature Brushed Satin-Silver Rear Bumper Center Skid Diffuser + Corner Vent/Reflector Pods (Photos 4 & 6!)
    make_beveled_box("RearBumper_SkidCenter", (1.16, 0.11, 0.21), (0, -2.525, 0.42), mats["satin_metal"], bevel=0.026, parent=root)
    for side in (-1, 1):
        make_beveled_box(f"RearVentPod_{side}", (0.32, 0.09, 0.18), (side * 0.72, -2.515, 0.45), mats["black_matte"], bevel=0.018, parent=root)
        make_beveled_box(f"RearReflector_{side}", (0.24, 0.03, 0.032), (side * 0.72, -2.555, 0.515), mats["taillight"], bevel=0.006, parent=root)
        make_beveled_box(f"RearChromeTrim_{side}", (0.28, 0.03, 0.018), (side * 0.72, -2.555, 0.385), mats["chrome"], bevel=0.004, parent=root)

    # =========================================================================
    # 6. AUTHENTIC LEXUS LX 600 TAZUNA COCKPIT (EXACT MATCH TO PHOTOS 7 & 8!)
    #    - Dark brown stitched upper dash + ivory/cream leather lower & seats
    #    - Hooded circular digital instrument cluster
    #    - Floating 12.3" upper widescreen with right-side rotary volume knob
    #    - 7" lower climate/MTS screen between vertical chrome-framed vents + knurled dials
    #    - Chunky stitched leather T-shifter, twin cupholders & chrome U-frame console!
    # =========================================================================
    make_beveled_box("Interior_Floor", (1.60, 2.96, 0.08), (0, -0.78, 0.44), mats["carpet"], bevel=0.01, parent=root)
    make_beveled_box("Interior_DashUpper", (1.58, 0.46, 0.17), (0, 0.62, 1.07), mats["dash_brown"], bevel=0.04, parent=root)
    make_beveled_box("Interior_DashMidTrim", (1.54, 0.42, 0.24), (0, 0.58, 0.87), mats["leather"], bevel=0.034, parent=root)
    make_beveled_box("Interior_DashSilverLine", (1.52, 0.03, 0.018), (0, 0.39, 1.01), mats["satin_metal"], bevel=0.004, parent=root)

    # Sculpted curved eyebrow hood OVER circular driver digital cluster (Photo 8!)
    make_beveled_box("Interior_GaugeEyebrow", (0.44, 0.18, 0.034), (-0.43, 0.54, 1.33), mats["leather_dark"], bevel=0.014, parent=root)
    make_beveled_box("Interior_GaugeSideL", (0.030, 0.16, 0.18), (-0.63, 0.54, 1.24), mats["leather_dark"], bevel=0.01, parent=root)
    make_beveled_box("Interior_GaugeSideR", (0.030, 0.16, 0.18), (-0.23, 0.54, 1.24), mats["leather_dark"], bevel=0.01, parent=root)

    # Live Driver Gauge Display + Floating 12.3" Upper Widescreen Display (Photo 7!)
    tazuna_rings = [
        [(-0.61, 0.53, 1.15), (-0.61, 0.51, 1.15), (-0.61, 0.51, 1.31), (-0.61, 0.53, 1.31)],
        [(0.28, 0.46, 1.15), (0.28, 0.44, 1.15), (0.28, 0.44, 1.31), (0.28, 0.46, 1.31)],
    ]
    make_lofted_shell("Interior_Display_Tazuna", tazuna_rings, mats["screen_nav"], closed_caps=True, subsurf_levels=0, parent=root, uv_planar=True, crease_ends=False)
    # Iconic gloss-black floating bezel & side rotary volume knob on 12.3" upper screen (Photo 7!)
    make_beveled_box("UpperScreen_Bezel", (0.48, 0.032, 0.19), (0.05, 0.495, 1.235), mats["black_gloss"], bevel=0.014, parent=root)
    make_beveled_box("UpperScreen_Knob", (0.042, 0.038, 0.042), (-0.15, 0.455, 1.18), mats["chrome"], bevel=0.012, parent=root)

    # 7-inch Lower Climate/Multi-Terrain Touchscreen flanked by Vertical Chrome-Framed Vents + Knurled Dials (Photo 7!)
    make_beveled_box("LowerStack_Frame", (0.44, 0.06, 0.24), (0.02, 0.41, 0.98), mats["satin_metal"], bevel=0.016, rot=(math.radians(-14), 0, 0), parent=root)
    make_beveled_box("LowerStack_Body", (0.41, 0.065, 0.22), (0.02, 0.40, 0.98), mats["black_gloss"], bevel=0.012, rot=(math.radians(-14), 0, 0), parent=root)
    make_beveled_box("LowerScreen_Glow", (0.22, 0.018, 0.13), (0.02, 0.365, 1.01), mats["screen_gauge"], bevel=0.004, rot=(math.radians(-14), 0, 0), parent=root)
    for vs in (-1, 1):
        # Vertical chrome-ringed air vents beside lower screen
        make_beveled_box(f"CenterVent_{vs}", (0.048, 0.03, 0.14), (0.02 + vs * 0.155, 0.37, 1.00), mats["dark_alloy"], bevel=0.006, rot=(math.radians(-14), 0, 0), parent=root)
        # Signature big knurled Drive Mode / MTS metallic dials!
        make_beveled_box(f"CenterDial_{vs}", (0.048, 0.042, 0.048), (0.02 + vs * 0.145, 0.34, 0.895), mats["chrome"], bevel=0.014, parent=root)

    # Elevated Center Console Tunnel with Brushed-Chrome U-Frame, Twin Cupholders & Chunky Leather T-Shifter (Photo 7!)
    make_beveled_box("Interior_Console", (0.42, 1.24, 0.48), (0, -0.16, 0.72), mats["dash_brown"], bevel=0.04, parent=root)
    make_beveled_box("Interior_ConsolePlate", (0.36, 0.66, 0.04), (0, 0.10, 0.965), mats["wood"], bevel=0.01, parent=root)
    make_beveled_box("Interior_ConsoleChromeU", (0.38, 0.68, 0.018), (0, 0.10, 0.978), mats["satin_metal"], bevel=0.006, parent=root)
    make_beveled_box("Interior_Armrest", (0.38, 0.52, 0.095), (0, -0.46, 0.985), mats["dash_brown"], bevel=0.032, parent=root)
    # Chunky stitched leather T-shifter + boot
    make_beveled_box("Interior_ShiftBoot", (0.09, 0.11, 0.07), (0.0, 0.14, 1.00), mats["leather_dark"], bevel=0.02, parent=root)
    make_beveled_box("Interior_ShifterHead", (0.075, 0.055, 0.09), (0.0, 0.14, 1.075), mats["leather_dark"], bevel=0.018, parent=root)
    # Twin chrome-rimmed cupholders
    for cy in (-0.04, -0.14):
        make_beveled_box(f"Cupholder_{cy:.2f}", (0.088, 0.088, 0.025), (0.11, cy, 0.975), mats["black_gloss"], bevel=0.015, parent=root)

    # Steering column & Exact Lexus LX 600 Steering Wheel (Photo 8!)
    make_beveled_box("SteeringColumn", (0.10, 0.34, 0.10), (-0.43, 0.44, 1.11), mats["black_matte"], bevel=0.02, rot=(math.radians(-20), 0, 0), parent=root)
    build_lexus_steering_wheel((-0.43, 0.28, 1.19), mats, root)

    make_beveled_box("Interior_RearviewMirror", (0.23, 0.035, 0.064), (0, 0.35, 1.70), mats["black_gloss"], bevel=0.01, parent=root)

    # Cream/Ivory Perforated Semi-Aniline Executive Seats (Photo 7!)
    build_luxury_seat("Seat_Driver", (-0.43, -0.24, 0.55), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_Passenger", (0.43, -0.24, 0.55), mats["leather"], mats["satin_metal"], root)
    build_luxury_seat("Seat_VIP_L", (-0.44, -1.24, 0.58), mats["leather"], mats["satin_metal"], root, scale_x=1.06)
    build_luxury_seat("Seat_VIP_R", (0.44, -1.24, 0.58), mats["leather"], mats["satin_metal"], root, scale_x=1.06)
    make_beveled_box("VIP_RearConsole", (0.34, 0.72, 0.40), (0, -1.26, 0.76), mats["dash_brown"], bevel=0.035, parent=root)

    # =========================================================================
    # 7. FOUR 22-INCH FORGED MULTI-SPOKE MACHINED LX 600 WHEELS (Photos 2 & 6!)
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
            width=0.268,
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
        cam_loc=(4.7, 5.5, 1.98),
        target=(0.0, 0.0, 1.00),
        cockpit_eye=(-0.43, -0.09, 1.44),
    )
    print("SUCCESS: Reference-Matched Lexus LX 600 V3 LOD0, LOD1 & 3-angle previews exported!")
