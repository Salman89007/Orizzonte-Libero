"""
Shared Blender 4.0 Automotive Surfacing & Export Library for Orizzonte Libero.
Runs headless inside Google Colab (NVIDIA A100) using Blender Python (`bpy` + `bmesh`).
Exports Draco-compressed glTF 2.0 (.glb) assets with Three.js-compatible node hierarchy:
  - Forward axis: -Z, Up axis: +Y, Right axis: +X (matches Three.js & Rapier VehicleSpecs!)
  - Named rig nodes: Wheel_FL/FR/RL/RR, Hub_FL/FR/RL/RR, SuspArm_FL/FR/RL/RR,
    SteeringWheel, Door_FL/FR, Mirror_L/R, Light_Headlight, Light_DRL, Light_Taillight,
    Light_Brake, Light_Reverse, Light_Indicator_L/R, Interior_Display.
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.unit_settings.system = 'METRIC'
    scene.unit_settings.scale_length = 1.0


def make_pbr_mat(
    name,
    color=(0.5, 0.5, 0.5, 1.0),
    metallic=0.0,
    roughness=0.5,
    coat_weight=0.0,
    coat_roughness=0.05,
    emission_color=None,
    emission_strength=0.0,
    alpha=1.0,
    transmission=0.0,
):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name=name)
    mat.use_nodes = True
    nt = mat.node_tree
    bsdf = nt.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = color
    bsdf.inputs["Metallic"].default_value = metallic
    bsdf.inputs["Roughness"].default_value = roughness
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat_weight
        bsdf.inputs["Coat Roughness"].default_value = coat_roughness
    if "Alpha" in bsdf.inputs and alpha < 1.0:
        bsdf.inputs["Alpha"].default_value = alpha
        mat.blend_method = 'BLEND'
    if "Transmission Weight" in bsdf.inputs and transmission > 0.0:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission_color is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_common_materials(paint_rgba=(0.06, 0.07, 0.09, 1.0), interior_leather=(0.11, 0.11, 0.12, 1.0)):
    return {
        "paint": make_pbr_mat("CarPaint_Main", paint_rgba, metallic=0.84, roughness=0.16, coat_weight=1.0, coat_roughness=0.05),
        "black_gloss": make_pbr_mat("Trim_GlossBlack", (0.025, 0.028, 0.032, 1.0), metallic=0.15, roughness=0.12, coat_weight=0.8),
        "black_matte": make_pbr_mat("Trim_MattePlastic", (0.05, 0.052, 0.058, 1.0), metallic=0.04, roughness=0.72),
        "chrome": make_pbr_mat("Chrome_Polished", (0.92, 0.94, 0.96, 1.0), metallic=0.98, roughness=0.07),
        "satin_metal": make_pbr_mat("Metal_SatinAlloy", (0.72, 0.75, 0.79, 1.0), metallic=0.90, roughness=0.24),
        "dark_alloy": make_pbr_mat("Metal_DarkAlloy", (0.18, 0.20, 0.23, 1.0), metallic=0.88, roughness=0.22),
        "rubber": make_pbr_mat("Tire_Rubber", (0.045, 0.047, 0.050, 1.0), metallic=0.02, roughness=0.86),
        "rotor": make_pbr_mat("Brake_Rotor", (0.62, 0.64, 0.67, 1.0), metallic=0.92, roughness=0.32),
        "caliper_red": make_pbr_mat("Brake_CaliperRed", (0.68, 0.06, 0.05, 1.0), metallic=0.45, roughness=0.26, coat_weight=0.8),
        "caliper_silver": make_pbr_mat("Brake_CaliperSilver", (0.55, 0.58, 0.62, 1.0), metallic=0.82, roughness=0.28),
        "glass_clear": make_pbr_mat("Glass_Windshield", (0.10, 0.16, 0.21, 1.0), metallic=0.05, roughness=0.05, alpha=0.42, transmission=0.68),
        "glass_tint": make_pbr_mat("Glass_TintPrivacy", (0.04, 0.06, 0.08, 1.0), metallic=0.06, roughness=0.06, alpha=0.76, transmission=0.28),
        "leather": make_pbr_mat("Interior_Leather", interior_leather, metallic=0.03, roughness=0.58),
        "leather_dark": make_pbr_mat("Interior_DashLeather", (0.06, 0.065, 0.072, 1.0), metallic=0.03, roughness=0.62),
        "wood": make_pbr_mat("Interior_Wood", (0.20, 0.11, 0.06, 1.0), metallic=0.04, roughness=0.30, coat_weight=0.45),
        "carpet": make_pbr_mat("Interior_Carpet", (0.04, 0.042, 0.048, 1.0), metallic=0.0, roughness=0.95),
        "headliner": make_pbr_mat("Interior_Headliner", (0.26, 0.25, 0.24, 1.0), metallic=0.0, roughness=0.88),
        "screen": make_pbr_mat("Interior_OLED_Screen", (0.05, 0.08, 0.12, 1.0), metallic=0.05, roughness=0.14, emission_color=(0.3, 0.5, 0.8, 1.0), emission_strength=0.8),
        "headlight": make_pbr_mat("Mat_Headlight", (0.94, 0.97, 1.0, 1.0), metallic=0.1, roughness=0.08, emission_color=(0.95, 0.98, 1.0, 1.0), emission_strength=1.4),
        "drl": make_pbr_mat("Mat_DRL", (0.98, 0.99, 1.0, 1.0), metallic=0.05, roughness=0.08, emission_color=(1.0, 1.0, 1.0, 1.0), emission_strength=2.2),
        "taillight": make_pbr_mat("Mat_Taillight", (0.58, 0.03, 0.03, 1.0), metallic=0.08, roughness=0.12, emission_color=(0.92, 0.06, 0.05, 1.0), emission_strength=1.5),
        "brake": make_pbr_mat("Mat_Brake", (0.68, 0.04, 0.03, 1.0), metallic=0.08, roughness=0.12, emission_color=(1.0, 0.08, 0.05, 1.0), emission_strength=0.35),
        "reverse": make_pbr_mat("Mat_Reverse", (0.85, 0.88, 0.92, 1.0), metallic=0.1, roughness=0.12, emission_color=(1.0, 1.0, 1.0, 1.0), emission_strength=0.0),
        "ind_l": make_pbr_mat("Mat_Ind_L", (0.85, 0.42, 0.02, 1.0), metallic=0.05, roughness=0.14, emission_color=(1.0, 0.56, 0.0, 1.0), emission_strength=0.0),
        "ind_r": make_pbr_mat("Mat_Ind_R", (0.85, 0.42, 0.02, 1.0), metallic=0.05, roughness=0.14, emission_color=(1.0, 0.56, 0.0, 1.0), emission_strength=0.0),
        "gold": make_pbr_mat("Badge_Gold", (0.82, 0.65, 0.25, 1.0), metallic=0.92, roughness=0.18),
        "red_badge": make_pbr_mat("Badge_Red", (0.68, 0.06, 0.06, 1.0), metallic=0.35, roughness=0.22),
        "blue_badge": make_pbr_mat("Badge_Blue", (0.06, 0.18, 0.52, 1.0), metallic=0.35, roughness=0.22),
    }


def smooth_shade(obj, angle_deg=38.0):
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh):
        return
    mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if hasattr(mesh, "use_auto_smooth"):
        mesh.use_auto_smooth = True
        mesh.auto_smooth_angle = math.radians(angle_deg)
    mesh.update()


def add_subsurf(obj, levels=2, bevel_width=0.0):
    if bevel_width > 0.0:
        bev = obj.modifiers.new("Bevel", 'BEVEL')
        bev.width = bevel_width
        bev.segments = 2
        bev.limit_method = 'ANGLE'
        bev.angle_limit = math.radians(32.0)
    sub = obj.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = levels
    sub.render_levels = levels


def create_mesh_obj(name, bm, mat, parent=None, location=(0, 0, 0), rotation=(0, 0, 0)):
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.normal_update()
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = rotation
    if mat is not None:
        if isinstance(mat, list):
            for m in mat:
                obj.data.materials.append(m)
        else:
            obj.data.materials.append(mat)
    if parent is not None:
        obj.parent = parent
    smooth_shade(obj)
    return obj


def make_beveled_box(name, size, loc, mat, bevel=0.02, segments=2, rot=(0, 0, 0), parent=None):
    """Creates a clean chamfered/beveled automotive solid block in Blender space (X=right, Y=back, Z=up)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1.0)
    bmesh.ops.scale(bm, vec=Vector(size), verts=bm.verts)
    if bevel > 0.0:
        bmesh.ops.bevel(
            bm,
            geom=list(bm.edges),
            offset=bevel,
            segments=segments,
            profile=0.5,
            affect='EDGES',
            clamp_overlap=True,
        )
    return create_mesh_obj(name, bm, mat, parent=parent, location=loc, rotation=rot)


def make_lofted_shell(name, rings, mat, closed_caps=True, subsurf_levels=1, parent=None, uv_planar=False):
    """
    Lofts a smooth automotive surface across a sequence of cross-section rings.
    Each ring is a list of (x, y, z) tuples in Blender coords (X=right, Y=rearward/forward, Z=up).
    All rings must have equal vertex count.
    """
    bm = bmesh.new()
    n_rings = len(rings)
    n_pts = len(rings[0])
    vert_rings = []
    for r in rings:
        v_ring = [bm.verts.new(Vector(p)) for p in r]
        vert_rings.append(v_ring)

    bm.verts.ensure_lookup_table()
    for i in range(n_rings - 1):
        r0 = vert_rings[i]
        r1 = vert_rings[i + 1]
        for j in range(n_pts):
            jn = (j + 1) % n_pts
            try:
                bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
            except ValueError:
                pass

    if closed_caps:
        try:
            bm.faces.new(list(reversed(vert_rings[0])))
        except ValueError:
            pass
        try:
            bm.faces.new(vert_rings[-1])
        except ValueError:
            pass

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)

    if uv_planar:
        uv_layer = bm.loops.layers.uv.new("UVMap")
        # Map X from left->right to U 0..1 and Z from bottom->top to V 0..1
        xs = [v.co.x for v in bm.verts]
        zs = [v.co.z for v in bm.verts]
        min_x, max_x = min(xs), max(xs)
        min_z, max_z = min(zs), max(zs)
        dx = max(0.001, max_x - min_x)
        dz = max(0.001, max_z - min_z)
        for f in bm.faces:
            for loop in f.loops:
                u = (loop.vert.co.x - min_x) / dx
                v = (loop.vert.co.z - min_z) / dz
                loop[uv_layer].uv = (u, v)

    obj = create_mesh_obj(name, bm, mat, parent=parent)
    if subsurf_levels > 0:
        add_subsurf(obj, levels=subsurf_levels)
    return obj


def build_luxury_wheel_and_brakes(
    prefix,
    pos_bl,
    radius,
    width,
    spoke_count,
    spoke_style,
    is_left,
    mats,
    caliper_mat,
    parent,
):
    """
    Builds a realistic multi-part 3D luxury SUV wheel (tire with rounded sidewall & tread grooves,
    deep machined alloy rim barrel, sculpted split spokes, lug nuts, center cap) + separate Hub (rotor & brake caliper)
    + separate SuspArm (upper/lower wishbone & strut) using Three.js/Blender naming convention!
    Note: In Blender coords: X=right(+), Y=rear(+), Z=up(+). (glTF exporter converts Blender +Z up -> glTF +Y up,
    Blender +Y -> glTF +Z, Blender -Y -> glTF -Z forward!!).
    """
    wheel_root = bpy.data.objects.new(f"Wheel_{prefix}", None)
    bpy.context.collection.objects.link(wheel_root)
    wheel_root.location = pos_bl
    wheel_root.parent = parent

    rim_r = radius * 0.69
    half_w = width * 0.5
    sign = -1.0 if is_left else 1.0  # outward side direction on X

    # 1. Sculpted Tire Profile revolved around X axis (28 radial segments)
    tire_profile = [
        (-half_w * 0.86, rim_r * 0.96),
        (-half_w * 0.96, rim_r + (radius - rim_r) * 0.30),
        (-half_w * 1.00, rim_r + (radius - rim_r) * 0.72),
        (-half_w * 0.88, radius * 0.992),
        (-half_w * 0.42, radius),
        (0.0, radius * 1.003),
        (half_w * 0.42, radius),
        (half_w * 0.88, radius * 0.992),
        (half_w * 1.00, rim_r + (radius - rim_r) * 0.72),
        (half_w * 0.96, rim_r + (radius - rim_r) * 0.30),
        (half_w * 0.86, rim_r * 0.96),
    ]
    segs = 32
    bm_tire = bmesh.new()
    rings = []
    for s in range(segs):
        ang = (s / segs) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        # Subtle tread block relief along outer tread crown
        tread_bump = 0.004 if (s % 2 == 0) else -0.002
        ring = []
        for px, pr in tire_profile:
            r_eff = pr + (tread_bump if pr > radius * 0.98 else 0.0)
            ring.append(bm_tire.verts.new(Vector((px, ca * r_eff, sa * r_eff))))
        rings.append(ring)
    for s in range(segs):
        r0 = rings[s]
        r1 = rings[(s + 1) % segs]
        for k in range(len(tire_profile) - 1):
            bm_tire.faces.new((r0[k], r0[k + 1], r1[k + 1], r1[k]))
    bmesh.ops.recalc_face_normals(bm_tire, faces=bm_tire.faces)
    create_mesh_obj(f"Tire_{prefix}", bm_tire, mats["rubber"], parent=wheel_root)

    # 2. Inner & Outer Alloy Rim Barrel
    bm_rim = bmesh.new()
    rim_profile = [
        (-half_w * 0.85, rim_r * 0.98),
        (-half_w * 0.85, rim_r * 0.88),
        (half_w * 0.85, rim_r * 0.88),
        (half_w * 0.85, rim_r * 0.98),
        (half_w * 0.91, rim_r * 1.02),
        (half_w * 0.91, rim_r * 0.93),
    ]
    r_rings = []
    for s in range(segs):
        ang = (s / segs) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        r_rings.append([bm_rim.verts.new(Vector((px * sign, ca * pr, sa * pr))) for px, pr in rim_profile])
    for s in range(segs):
        r0 = r_rings[s]
        r1 = r_rings[(s + 1) % segs]
        for k in range(len(rim_profile) - 1):
            bm_rim.faces.new((r0[k], r0[k + 1], r1[k + 1], r1[k]))
    bmesh.ops.recalc_face_normals(bm_rim, faces=bm_rim.faces)
    create_mesh_obj(f"RimBarrel_{prefix}", bm_rim, mats["dark_alloy"], parent=wheel_root)

    # 3. Sculpted Machined Alloy Spokes
    bm_spokes = bmesh.new()
    hub_r = rim_r * 0.28
    outer_r = rim_r * 0.94
    out_x = sign * half_w * 0.78
    in_x = sign * half_w * 0.44

    for i in range(spoke_count):
        base_ang = (i / spoke_count) * math.tau
        if spoke_style == "split_v":
            # Twin V-split machined spokes (Lexus LX 600 forged look)
            offsets = [-0.095, 0.095]
            w_spoke = 0.022
        else:
            # Multi-spoke luxury turbine machined blades (Cadillac Escalade 24" look)
            offsets = [0.0]
            w_spoke = 0.026
        for off in offsets:
            a0 = base_ang + off * 0.45
            a1 = base_ang + off * 1.15
            p_in = Vector((in_x, math.cos(a0) * hub_r, math.sin(a0) * hub_r))
            p_out = Vector((out_x, math.cos(a1) * outer_r, math.sin(a1) * outer_r))
            mid = (p_in + p_out) * 0.5
            mid.x = sign * half_w * 0.72
            d = p_out - p_in
            length = d.length
            ang_yz = math.atan2(d.z, d.y)
            mat_xform = (
                Matrix.Translation(mid)
                @ Matrix.Rotation(ang_yz, 4, 'X')
                @ Matrix.Diagonal((0.028, length, w_spoke, 1.0))
            )
            bmesh.ops.create_cube(bm_spokes, size=1.0, matrix=mat_xform)

    # Center Hub Boss & Cap
    cap_mat = Matrix.Translation((sign * half_w * 0.72, 0, 0)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
    bmesh.ops.create_cone(
        bm_spokes,
        cap_ends=True,
        cap_tris=False,
        segments=18,
        radius1=hub_r,
        radius2=hub_r * 0.88,
        depth=0.055,
        matrix=cap_mat,
    )
    bmesh.ops.recalc_face_normals(bm_spokes, faces=bm_spokes.faces)
    create_mesh_obj(f"Spokes_{prefix}", bm_spokes, mats["satin_metal"], parent=wheel_root)

    # 4. Brake Rotor (rotates with wheel)
    bm_rot = bmesh.new()
    rot_m = Matrix.Translation((-sign * 0.02, 0, 0)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
    bmesh.ops.create_cone(
        bm_rot,
        cap_ends=True,
        cap_tris=False,
        segments=24,
        radius1=rim_r * 0.74,
        radius2=rim_r * 0.74,
        depth=0.032,
        matrix=rot_m,
    )
    create_mesh_obj(f"Rotor_{prefix}", bm_rot, mats["rotor"], parent=wheel_root)

    # 5. Non-spinning Brake Caliper & Knuckle (Hub_FL/FR/RL/RR — steers & bounces with wheel!)
    hub_root = bpy.data.objects.new(f"Hub_{prefix}", None)
    bpy.context.collection.objects.link(hub_root)
    hub_root.location = pos_bl
    hub_root.parent = parent

    cal_y = -rim_r * 0.58 if "F" in prefix else rim_r * 0.58
    make_beveled_box(
        f"Caliper_{prefix}",
        (0.085, 0.14, 0.22),
        (-sign * 0.02, cal_y, 0.04),
        caliper_mat,
        bevel=0.016,
        parent=hub_root,
    )

    # 6. Suspension Control Arm + Coil Strut (SuspArm_FL/FR/RL/RR)
    arm_root = bpy.data.objects.new(f"SuspArm_{prefix}", None)
    bpy.context.collection.objects.link(arm_root)
    # Pivot near chassis inner frame rail
    arm_root.location = (pos_bl[0] - sign * 0.42, pos_bl[1], pos_bl[2] + 0.02)
    arm_root.parent = parent
    make_beveled_box(
        f"ControlArm_{prefix}",
        (0.42, 0.16, 0.045),
        (sign * 0.20, 0, -0.02),
        mats["dark_alloy"],
        bevel=0.008,
        parent=arm_root,
    )
    # Vertical shock absorber damper body
    bm_shock = bmesh.new()
    bmesh.ops.create_cone(
        bm_shock,
        cap_ends=True,
        segments=10,
        radius1=0.042,
        radius2=0.048,
        depth=0.38,
        matrix=Matrix.Translation((sign * 0.26, 0, 0.22)),
    )
    create_mesh_obj(f"Shock_{prefix}", bm_shock, mats["satin_metal"], parent=arm_root)

    return wheel_root


def build_luxury_seat(name, loc, leather_mat, trim_mat, parent, scale_x=1.0):
    """Builds a multi-bolstered luxury SUV captain's seat with headrest & side bolsters."""
    seat_root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(seat_root)
    seat_root.location = loc
    seat_root.parent = parent

    # Base cushion
    make_beveled_box(f"{name}_Cushion", (0.54 * scale_x, 0.52, 0.14), (0, 0, 0.07), leather_mat, bevel=0.04, parent=seat_root)
    # Side thigh bolsters
    make_beveled_box(f"{name}_BolL", (0.11, 0.48, 0.16), (-0.24 * scale_x, 0.01, 0.11), leather_mat, bevel=0.035, parent=seat_root)
    make_beveled_box(f"{name}_BolR", (0.11, 0.48, 0.16), (0.24 * scale_x, 0.01, 0.11), leather_mat, bevel=0.035, parent=seat_root)
    # Reclined backrest
    make_beveled_box(
        f"{name}_Back",
        (0.52 * scale_x, 0.14, 0.64),
        (0, 0.24, 0.42),
        leather_mat,
        bevel=0.045,
        rot=(math.radians(-14), 0, 0),
        parent=seat_root,
    )
    # Backrest side bolsters
    for s in (-1, 1):
        make_beveled_box(
            f"{name}_BackBol_{s}",
            (0.10, 0.16, 0.52),
            (s * 0.24 * scale_x, 0.21, 0.40),
            leather_mat,
            bevel=0.03,
            rot=(math.radians(-14), 0, 0),
            parent=seat_root,
        )
    # Headrest & metallic posts
    make_beveled_box(
        f"{name}_Headrest",
        (0.26, 0.12, 0.21),
        (0, 0.31, 0.85),
        leather_mat,
        bevel=0.038,
        rot=(math.radians(-6), 0, 0),
        parent=seat_root,
    )
    for s in (-0.06, 0.06):
        make_beveled_box(f"{name}_Post_{s}", (0.016, 0.016, 0.14), (s, 0.31, 0.74), trim_mat, bevel=0.004, parent=seat_root)

    return seat_root


def build_steering_wheel(loc, leather_mat, metal_mat, badge_mat, parent, radius=0.188):
    """Builds a detailed 3-spoke luxury steering wheel tilted naturally toward driver."""
    sw_root = bpy.data.objects.new("SteeringWheel", None)
    bpy.context.collection.objects.link(sw_root)
    sw_root.location = loc
    # Tilted 22 degrees toward driver (in Blender +Y is toward rear/driver)
    sw_root.rotation_euler = (math.radians(-68), 0, 0)
    sw_root.parent = parent

    # Rim torus
    bm = bmesh.new()
    major_segs = 28
    minor_segs = 10
    tube_r = 0.019
    rings = []
    for i in range(major_segs):
        a = (i / major_segs) * math.tau
        ca, sa = math.cos(a), math.sin(a)
        ring = []
        for j in range(minor_segs):
            b = (j / minor_segs) * math.tau
            cb, sb = math.cos(b), math.sin(b)
            r = radius + cb * tube_r
            ring.append(bm.verts.new(Vector((ca * r, sa * r, sb * tube_r))))
        rings.append(ring)
    for i in range(major_segs):
        r0 = rings[i]
        r1 = rings[(i + 1) % major_segs]
        for j in range(minor_segs):
            jn = (j + 1) % minor_segs
            bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    create_mesh_obj("SW_Rim", bm, leather_mat, parent=sw_root)

    # Central airbag hub & emblem
    make_beveled_box("SW_Hub", (0.115, 0.105, 0.055), (0, -0.005, -0.01), leather_mat, bevel=0.022, parent=sw_root)
    make_beveled_box("SW_Emblem", (0.036, 0.024, 0.014), (0, -0.005, 0.018), badge_mat, bevel=0.004, parent=sw_root)

    # 3 Metallic Spokes (left, right, bottom)
    make_beveled_box("SW_SpokeL", (0.11, 0.032, 0.022), (-0.105, -0.005, -0.01), metal_mat, bevel=0.006, parent=sw_root)
    make_beveled_box("SW_SpokeR", (0.11, 0.032, 0.022), (0.105, -0.005, -0.01), metal_mat, bevel=0.006, parent=sw_root)
    make_beveled_box("SW_SpokeB", (0.044, 0.115, 0.022), (0, -0.105, -0.01), metal_mat, bevel=0.006, parent=sw_root)

    return sw_root


def apply_all_modifiers_and_export(root_obj, out_glb_lod0, out_glb_lod1=None):
    """Applies modifiers cleanly, generates LOD0 (Draco GLB) and optionally decimated LOD1 GLB."""
    bpy.context.view_layer.update()

    # Apply Subsurf & Bevel modifiers cleanly on all meshes
    for obj in list(bpy.data.objects):
        if obj.type == 'MESH' and obj.modifiers:
            bpy.context.view_layer.objects.active = obj
            for mod in list(obj.modifiers):
                try:
                    bpy.ops.object.modifier_apply(modifier=mod.name)
                except Exception as e:
                    print(f"Modifier apply warning on {obj.name}: {e}")

    tri_count_lod0 = sum(
        sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        for obj in bpy.data.objects
        if obj.type == 'MESH'
    )
    print(f"[Export] LOD0 total triangles: {tri_count_lod0:,}")

    # Export LOD0 with Draco compression (Three.js +Y up enabled by default in glTF exporter!)
    bpy.ops.export_scene.gltf(
        filepath=out_glb_lod0,
        export_format='GLB',
        export_yup=True,
        export_apply=True,
        export_texcoords=True,
        export_normals=True,
        export_materials='EXPORT',
        export_draco_mesh_compression_enable=True,
        export_draco_mesh_compression_level=6,
        export_draco_position_quantization=14,
        export_draco_normal_quantization=10,
        export_draco_texcoord_quantization=12,
    )

    if out_glb_lod1:
        # Apply gentle decimation on high-poly meshes for LOD1
        for obj in list(bpy.data.objects):
            if obj.type == 'MESH' and len(obj.data.polygons) > 400:
                dec = obj.modifiers.new("DecimateLOD1", 'DECIMATE')
                dec.ratio = 0.35
                bpy.context.view_layer.objects.active = obj
                try:
                    bpy.ops.object.modifier_apply(modifier=dec.name)
                except Exception:
                    pass
        tri_count_lod1 = sum(
            sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
            for obj in bpy.data.objects
            if obj.type == 'MESH'
        )
        print(f"[Export] LOD1 total triangles: {tri_count_lod1:,}")
        bpy.ops.export_scene.gltf(
            filepath=out_glb_lod1,
            export_format='GLB',
            export_yup=True,
            export_apply=True,
            export_texcoords=True,
            export_normals=True,
            export_materials='EXPORT',
            export_draco_mesh_compression_enable=True,
            export_draco_mesh_compression_level=6,
        )


def render_studio_turntable(out_png_path, cam_loc=(4.8, -5.6, 2.2), target=(0, 0, 1.05)):
    """Uses Colab's NVIDIA A100 Cycles CUDA GPU to render a crisp studio verification screenshot."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    prefs = bpy.context.preferences.addons['cycles'].preferences
    prefs.compute_device_type = 'CUDA'
    prefs.get_devices()
    for d in prefs.devices:
        d.use = (d.type == 'CUDA')
    scene.cycles.device = 'GPU'
    scene.cycles.samples = 32
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 720
    scene.render.filepath = out_png_path

    # Studio environment world
    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.14, 0.16, 0.20, 1.0)
    bg.inputs["Strength"].default_value = 1.2

    # Key & Rim area lights
    for lname, lloc, energy, size in [
        ("KeyLight", (6.0, -7.0, 6.5), 1800, 4.5),
        ("FillLight", (-6.0, -4.0, 4.0), 750, 5.0),
        ("RimLight", (0.0, 7.5, 4.5), 1100, 5.0),
    ]:
        ldata = bpy.data.lights.new(lname, type='AREA')
        ldata.energy = energy
        ldata.size = size
        lobj = bpy.data.objects.new(lname, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = lloc
        direction = Vector(target) - Vector(lloc)
        lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    # Studio floor plane
    bpy.ops.mesh.primitive_plane_add(size=32, location=(0, 0, 0.0))
    floor = bpy.context.active_object
    floor.data.materials.append(make_pbr_mat("StudioFloor", (0.12, 0.13, 0.15, 1.0), metallic=0.1, roughness=0.35))

    # Camera
    cdata = bpy.data.cameras.new("StudioCam")
    cdata.lens = 50
    cobj = bpy.data.objects.new("StudioCam", cdata)
    bpy.context.collection.objects.link(cobj)
    cobj.location = cam_loc
    cobj.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.camera = cobj

    bpy.ops.render.render(write_still=True)
