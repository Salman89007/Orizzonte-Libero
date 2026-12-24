"""
Shared Blender 4.2 LTS Automotive Surfacing & Export Library (V2 Showroom Grade) for Orizzonte Libero.
Verified Coordinate Convention (Blender -> glTF export_yup=True -> Three.js):
  - Blender +X -> Three.js +X (Right)
  - Blender +Y -> Three.js -Z (Forward)
  - Blender +Z -> Three.js +Y (Up)
Right-handed tumblehome rule around +Y (Forward):
  - Positive Y-rotation tilts +Z (top) toward +X (right).
  - Therefore LEFT side (side = -1) leans INWARD (+X) with POSITIVE angle: (-side * angle_rad)!
  - And RIGHT side (side = +1) leans INWARD (-X) with NEGATIVE angle: (-side * angle_rad)!
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix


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
    if "Transmission Weight" in bsdf.inputs and transmission > 0.0:
        bsdf.inputs["Transmission Weight"].default_value = transmission
    if emission_color is not None and "Emission Color" in bsdf.inputs:
        bsdf.inputs["Emission Color"].default_value = emission_color
        bsdf.inputs["Emission Strength"].default_value = emission_strength
    return mat


def create_common_materials(paint_rgba=(0.06, 0.07, 0.09, 1.0), interior_leather=(0.11, 0.11, 0.12, 1.0)):
    return {
        "paint": make_pbr_mat("CarPaint_Main", paint_rgba, metallic=0.86, roughness=0.15, coat_weight=1.0, coat_roughness=0.04),
        "black_gloss": make_pbr_mat("Trim_GlossBlack", (0.018, 0.020, 0.025, 1.0), metallic=0.22, roughness=0.09, coat_weight=0.9),
        "black_matte": make_pbr_mat("Trim_MattePlastic", (0.042, 0.044, 0.048, 1.0), metallic=0.04, roughness=0.75),
        "chrome": make_pbr_mat("Chrome_Polished", (0.94, 0.96, 0.98, 1.0), metallic=0.99, roughness=0.05),
        "satin_metal": make_pbr_mat("Metal_SatinAlloy", (0.76, 0.79, 0.83, 1.0), metallic=0.92, roughness=0.20),
        "dark_alloy": make_pbr_mat("Metal_DarkAlloy", (0.14, 0.16, 0.19, 1.0), metallic=0.88, roughness=0.20),
        "rubber": make_pbr_mat("Tire_Rubber", (0.036, 0.038, 0.042, 1.0), metallic=0.02, roughness=0.86),
        "rotor": make_pbr_mat("Brake_Rotor", (0.64, 0.66, 0.70, 1.0), metallic=0.95, roughness=0.28),
        "caliper_red": make_pbr_mat("Brake_CaliperRed", (0.76, 0.05, 0.04, 1.0), metallic=0.48, roughness=0.22, coat_weight=0.9),
        "caliper_silver": make_pbr_mat("Brake_CaliperSilver", (0.62, 0.65, 0.70, 1.0), metallic=0.86, roughness=0.24),
        "glass_clear": make_pbr_mat("Glass_Windshield", (0.08, 0.14, 0.19, 1.0), metallic=0.06, roughness=0.04, alpha=0.34, transmission=0.76),
        "glass_tint": make_pbr_mat("Glass_TintPrivacy", (0.03, 0.05, 0.07, 1.0), metallic=0.08, roughness=0.04, alpha=0.76, transmission=0.24),
        "leather": make_pbr_mat("Interior_Leather", interior_leather, metallic=0.03, roughness=0.55),
        "leather_dark": make_pbr_mat("Interior_DashLeather", (0.05, 0.054, 0.062, 1.0), metallic=0.03, roughness=0.58),
        "wood": make_pbr_mat("Interior_Wood", (0.21, 0.115, 0.06, 1.0), metallic=0.04, roughness=0.26, coat_weight=0.52),
        "carpet": make_pbr_mat("Interior_Carpet", (0.035, 0.038, 0.044, 1.0), metallic=0.0, roughness=0.95),
        "headliner": make_pbr_mat("Interior_Headliner", (0.22, 0.21, 0.20, 1.0), metallic=0.0, roughness=0.88),
        "screen": make_pbr_mat("Interior_OLED_Screen", (0.04, 0.07, 0.11, 1.0), metallic=0.05, roughness=0.12, emission_color=(0.28, 0.52, 0.85, 1.0), emission_strength=1.1),
        "headlight": make_pbr_mat("Mat_Headlight", (0.95, 0.98, 1.0, 1.0), metallic=0.1, roughness=0.06, emission_color=(0.95, 0.98, 1.0, 1.0), emission_strength=2.2),
        "drl": make_pbr_mat("Mat_DRL", (0.98, 0.99, 1.0, 1.0), metallic=0.05, roughness=0.06, emission_color=(1.0, 1.0, 1.0, 1.0), emission_strength=3.0),
        "taillight": make_pbr_mat("Mat_Taillight", (0.62, 0.02, 0.02, 1.0), metallic=0.08, roughness=0.10, emission_color=(0.96, 0.05, 0.04, 1.0), emission_strength=2.2),
        "brake": make_pbr_mat("Mat_Brake", (0.72, 0.03, 0.02, 1.0), metallic=0.08, roughness=0.10, emission_color=(1.0, 0.07, 0.04, 1.0), emission_strength=0.45),
        "reverse": make_pbr_mat("Mat_Reverse", (0.88, 0.90, 0.94, 1.0), metallic=0.1, roughness=0.10, emission_color=(1.0, 1.0, 1.0, 1.0), emission_strength=0.0),
        "ind_l": make_pbr_mat("Mat_Ind_L", (0.88, 0.44, 0.02, 1.0), metallic=0.05, roughness=0.12, emission_color=(1.0, 0.56, 0.0, 1.0), emission_strength=0.0),
        "ind_r": make_pbr_mat("Mat_Ind_R", (0.88, 0.44, 0.02, 1.0), metallic=0.05, roughness=0.12, emission_color=(1.0, 0.56, 0.0, 1.0), emission_strength=0.0),
        "gold": make_pbr_mat("Badge_Gold", (0.86, 0.68, 0.25, 1.0), metallic=0.94, roughness=0.15),
        "red_badge": make_pbr_mat("Badge_Red", (0.74, 0.05, 0.05, 1.0), metallic=0.35, roughness=0.20),
        "blue_badge": make_pbr_mat("Badge_Blue", (0.05, 0.18, 0.58, 1.0), metallic=0.35, roughness=0.20),
    }


def smooth_shade(obj, sharp_angle_deg=38.0):
    mesh = obj.data
    if not isinstance(mesh, bpy.types.Mesh):
        return
    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    if sharp_angle_deg < 179.0 and len(mesh.polygons) > 8:
        es = obj.modifiers.new("SmoothAngle", 'EDGE_SPLIT')
        es.split_angle = math.radians(sharp_angle_deg)
        es.use_edge_angle = True
    mesh.update()


def apply_modifiers_now(obj):
    if obj.type != 'MESH' or not obj.modifiers:
        return
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print(f"Modifier apply warning on {obj.name}/{mod.name}: {e}")


def carve_wheel_wells(target_obj, wheel_centers, well_radius, well_depth=0.92):
    """
    Applies crisp concentric cylindrical Boolean wheel-well cutouts out of body panels
    BEFORE adding flared wheel-arch lips so tires NEVER intersect body sheet metal!
    wheel_centers: list of (x_outer_center, y_axle, z_center)
    """
    apply_modifiers_now(target_obj)
    for idx, (cx, cy, cz) in enumerate(wheel_centers):
        bm_c = bmesh.new()
        bmesh.ops.create_cone(
            bm_c,
            cap_ends=True,
            segments=32,
            radius1=well_radius,
            radius2=well_radius,
            depth=well_depth,
            matrix=Matrix.Translation((cx, cy, cz)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y'),
        )
        # Also extend cutter slightly straight down below axle so lower rocker edge opens cleanly
        bmesh.ops.create_cube(
            bm_c,
            size=1.0,
            matrix=Matrix.Translation((cx, cy, cz - well_radius * 0.65))
            @ Matrix.Diagonal((well_depth, well_radius * 1.98, well_radius * 1.3, 1.0)),
        )
        mesh_c = bpy.data.meshes.new(f"_CutWellMesh_{idx}")
        bm_c.to_mesh(mesh_c)
        bm_c.free()
        cutter = bpy.data.objects.new(f"_CutWell_{idx}", mesh_c)
        bpy.context.collection.objects.link(cutter)

        bm_mod = target_obj.modifiers.new(f"CutWell_{idx}", 'BOOLEAN')
        bm_mod.operation = 'DIFFERENCE'
        bm_mod.solver = 'EXACT'
        bm_mod.object = cutter
        apply_modifiers_now(target_obj)

        bpy.data.objects.remove(cutter, do_unlink=True)
        bpy.data.meshes.remove(mesh_c)

    # Re-apply clean auto-smooth angle split after boolean
    smooth_shade(target_obj, 42.0)


def create_mesh_obj(name, bm, mat, parent=None, location=(0, 0, 0), rotation=(0, 0, 0), sharp_angle=40.0):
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
    smooth_shade(obj, sharp_angle)
    return obj


def make_beveled_box(name, size, loc, mat, bevel=0.02, segments=2, rot=(0, 0, 0), parent=None):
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
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj(name, bm, mat, parent=parent, location=loc, rotation=rot, sharp_angle=44.0)


def make_lofted_shell(name, rings, mat, closed_caps=True, subsurf_levels=1, parent=None, uv_planar=False, crease_ends=True):
    """
    Lofts a smooth automotive Class-A surface across cross-section rings.
    When `crease_ends=True`, duplicates the first & last rings tightly (1.2cm inset) so Subsurf
    NEVER shrinks panel ends into rounded pillows — keeping crisp flush shut-lines!
    """
    work_rings = list(rings)
    if crease_ends and len(work_rings) >= 2 and subsurf_levels > 0:
        def interp_ring(r_a, r_b, t):
            return [
                (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t)
                for a, b in zip(r_a, r_b)
            ]
        r_start_guard = interp_ring(work_rings[0], work_rings[1], 0.06)
        r_end_guard = interp_ring(work_rings[-1], work_rings[-2], 0.06)
        work_rings = [work_rings[0], r_start_guard] + work_rings[1:-1] + [r_end_guard, work_rings[-1]]

    bm = bmesh.new()
    n_rings = len(work_rings)
    n_pts = len(work_rings[0])
    vert_rings = []
    for r in work_rings:
        vert_rings.append([bm.verts.new(Vector(p)) for p in r])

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

    obj = create_mesh_obj(name, bm, mat, parent=parent, sharp_angle=46.0)
    if subsurf_levels > 0:
        sub = obj.modifiers.new("Subsurf", 'SUBSURF')
        sub.levels = subsurf_levels
        sub.render_levels = subsurf_levels
        bpy.context.view_layer.objects.active = obj
        try:
            bpy.ops.object.modifier_move_to_index(modifier=sub.name, index=0)
        except Exception:
            pass
    return obj


def make_wheel_arch_flare(name, side, ay, az, r_in, r_out, x_in, x_out, mat, parent, flat_top=0.96):
    """Creates a clean closed beveled wheel-arch eyebrow flare framing the Boolean-cut wheel well."""
    bm = bmesh.new()
    segs = 18
    rings = []
    for k in range(segs + 1):
        ang = math.radians(-8 + (k / segs) * 196)
        ca, sa = math.cos(ang), math.sin(ang)
        cy_in = ay + ca * r_in
        cz_in = az + sa * r_in * flat_top
        cy_out = ay + ca * r_out
        cz_out = az + sa * r_out * flat_top
        rings.append([
            bm.verts.new(Vector((side * x_in, cy_in, cz_in))),
            bm.verts.new(Vector((side * x_out, cy_in, cz_in))),
            bm.verts.new(Vector((side * (x_out - 0.015), cy_out, cz_out))),
            bm.verts.new(Vector((side * (x_in - 0.01), cy_out, cz_out))),
        ])
    for k in range(segs):
        r0, r1 = rings[k], rings[k + 1]
        for j in range(4):
            jn = (j + 1) % 4
            bm.faces.new((r0[j], r0[jn], r1[jn], r1[j]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return create_mesh_obj(name, bm, mat, parent=parent, sharp_angle=44.0)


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
    wheel_root = bpy.data.objects.new(f"Wheel_{prefix}", None)
    bpy.context.collection.objects.link(wheel_root)
    wheel_root.location = pos_bl
    wheel_root.parent = parent

    rim_r = radius * 0.70
    half_w = width * 0.5
    sign = -1.0 if is_left else 1.0

    # 1. Sculpted Tire Profile with deep shoulder & tread grooves
    tire_profile = [
        (-half_w * 0.86, rim_r * 0.96),
        (-half_w * 0.98, rim_r + (radius - rim_r) * 0.28),
        (-half_w * 1.00, rim_r + (radius - rim_r) * 0.72),
        (-half_w * 0.89, radius * 0.992),
        (-half_w * 0.45, radius),
        (0.0, radius * 1.003),
        (half_w * 0.45, radius),
        (half_w * 0.89, radius * 0.992),
        (half_w * 1.00, rim_r + (radius - rim_r) * 0.72),
        (half_w * 0.98, rim_r + (radius - rim_r) * 0.28),
        (half_w * 0.86, rim_r * 0.96),
    ]
    segs = 36
    bm_tire = bmesh.new()
    rings = []
    for s in range(segs):
        ang = (s / segs) * math.tau
        ca, sa = math.cos(ang), math.sin(ang)
        tread_bump = 0.0045 if (s % 2 == 0) else -0.0025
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
    create_mesh_obj(f"Tire_{prefix}", bm_tire, mats["rubber"], parent=wheel_root, sharp_angle=65.0)

    # 2. Deep Alloy Rim Barrel & Bright Machined Lip
    bm_rim = bmesh.new()
    rim_profile = [
        (-half_w * 0.85, rim_r * 0.98),
        (-half_w * 0.85, rim_r * 0.86),
        (half_w * 0.85, rim_r * 0.86),
        (half_w * 0.85, rim_r * 0.98),
        (half_w * 0.93, rim_r * 1.02),
        (half_w * 0.93, rim_r * 0.92),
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
    create_mesh_obj(f"RimBarrel_{prefix}", bm_rim, mats["dark_alloy"], parent=wheel_root, sharp_angle=45.0)

    # 3. Sculpted Machined Alloy Spokes + Center Hub + 6 Chrome Lug Nuts
    bm_spokes = bmesh.new()
    hub_r = rim_r * 0.27
    outer_r = rim_r * 0.95
    out_x = sign * half_w * 0.82
    in_x = sign * half_w * 0.46

    for i in range(spoke_count):
        base_ang = (i / spoke_count) * math.tau
        if spoke_style == "split_v":
            offsets = [-0.105, 0.105]
            w_spoke = 0.023
        else:
            offsets = [0.0]
            w_spoke = 0.026
        for off in offsets:
            a0 = base_ang + off * 0.40
            a1 = base_ang + off * 1.20
            p_in = Vector((in_x, math.cos(a0) * hub_r, math.sin(a0) * hub_r))
            p_out = Vector((out_x, math.cos(a1) * outer_r, math.sin(a1) * outer_r))
            mid = (p_in + p_out) * 0.5
            mid.x = sign * half_w * 0.74
            d = p_out - p_in
            length = d.length
            ang_yz = math.atan2(d.z, d.y)
            mat_xform = (
                Matrix.Translation(mid)
                @ Matrix.Rotation(ang_yz, 4, 'X')
                @ Matrix.Diagonal((0.030, length, w_spoke, 1.0))
            )
            bmesh.ops.create_cube(bm_spokes, size=1.0, matrix=mat_xform)

    cap_mat = Matrix.Translation((sign * half_w * 0.75, 0, 0)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
    bmesh.ops.create_cone(
        bm_spokes,
        cap_ends=True,
        cap_tris=False,
        segments=20,
        radius1=hub_r,
        radius2=hub_r * 0.86,
        depth=0.055,
        matrix=cap_mat,
    )
    # 6 sculpted lug nuts around hub
    for ln in range(6):
        la = (ln / 6) * math.tau
        l_mat = Matrix.Translation((sign * half_w * 0.80, math.cos(la) * hub_r * 0.62, math.sin(la) * hub_r * 0.62)) @ Matrix.Rotation(math.pi * 0.5, 4, 'Y')
        bmesh.ops.create_cone(bm_spokes, cap_ends=True, segments=6, radius1=0.011, radius2=0.011, depth=0.024, matrix=l_mat)

    bmesh.ops.recalc_face_normals(bm_spokes, faces=bm_spokes.faces)
    create_mesh_obj(f"Spokes_{prefix}", bm_spokes, mats["satin_metal"], parent=wheel_root, sharp_angle=35.0)

    # 4. Vented Brake Rotor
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

    # 5. Brake Caliper & Knuckle (Hub_FL/FR/RL/RR)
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

    # 6. Visible Forged Suspension Control Arm & Strut (SuspArm_FL/FR/RL/RR)
    arm_root = bpy.data.objects.new(f"SuspArm_{prefix}", None)
    bpy.context.collection.objects.link(arm_root)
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
    seat_root = bpy.data.objects.new(name, None)
    bpy.context.collection.objects.link(seat_root)
    seat_root.location = loc
    seat_root.parent = parent

    make_beveled_box(f"{name}_Cushion", (0.54 * scale_x, 0.52, 0.14), (0, 0, 0.07), leather_mat, bevel=0.04, parent=seat_root)
    make_beveled_box(f"{name}_BolL", (0.11, 0.48, 0.16), (-0.24 * scale_x, -0.01, 0.11), leather_mat, bevel=0.035, parent=seat_root)
    make_beveled_box(f"{name}_BolR", (0.11, 0.48, 0.16), (0.24 * scale_x, -0.01, 0.11), leather_mat, bevel=0.035, parent=seat_root)
    make_beveled_box(
        f"{name}_Back",
        (0.52 * scale_x, 0.14, 0.64),
        (0, -0.24, 0.42),
        leather_mat,
        bevel=0.045,
        rot=(math.radians(14), 0, 0),
        parent=seat_root,
    )
    for s in (-1, 1):
        make_beveled_box(
            f"{name}_BackBol_{s}",
            (0.10, 0.16, 0.52),
            (s * 0.24 * scale_x, -0.21, 0.40),
            leather_mat,
            bevel=0.03,
            rot=(math.radians(14), 0, 0),
            parent=seat_root,
        )
    make_beveled_box(
        f"{name}_Headrest",
        (0.26, 0.12, 0.21),
        (0, -0.31, 0.85),
        leather_mat,
        bevel=0.038,
        rot=(math.radians(6), 0, 0),
        parent=seat_root,
    )
    for s in (-0.06, 0.06):
        make_beveled_box(f"{name}_Post_{s}", (0.016, 0.016, 0.14), (s, -0.31, 0.74), trim_mat, bevel=0.004, parent=seat_root)
    return seat_root


def build_steering_wheel(loc, leather_mat, metal_mat, badge_mat, parent, radius=0.188):
    sw_root = bpy.data.objects.new("SteeringWheel", None)
    bpy.context.collection.objects.link(sw_root)
    sw_root.location = loc
    sw_root.rotation_euler = (math.radians(68), 0, 0)
    sw_root.parent = parent

    bm = bmesh.new()
    major_segs = 32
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
    create_mesh_obj("SW_Rim", bm, leather_mat, parent=sw_root, sharp_angle=60.0)

    make_beveled_box("SW_Hub", (0.115, 0.105, 0.055), (0, -0.005, 0.01), leather_mat, bevel=0.022, parent=sw_root)
    make_beveled_box("SW_Emblem", (0.036, 0.024, 0.014), (0, -0.005, 0.04), badge_mat, bevel=0.004, parent=sw_root)
    make_beveled_box("SW_SpokeL", (0.11, 0.032, 0.022), (-0.105, -0.005, 0.005), metal_mat, bevel=0.006, parent=sw_root)
    make_beveled_box("SW_SpokeR", (0.11, 0.032, 0.022), (0.105, -0.005, 0.005), metal_mat, bevel=0.006, parent=sw_root)
    make_beveled_box("SW_SpokeB", (0.044, 0.115, 0.022), (0, -0.105, 0.005), metal_mat, bevel=0.006, parent=sw_root)
    return sw_root


def optimize_and_join_meshes(root_obj):
    bpy.context.view_layer.update()

    for obj in list(bpy.data.objects):
        if obj.type == 'MESH' and obj.modifiers:
            apply_modifiers_now(obj)

    RIG_PREFIXES = ("Wheel_", "Hub_", "SuspArm_", "SteeringWheel", "Door_", "Mirror_")

    def is_rig_root(obj):
        return any(obj.name.startswith(p) for p in RIG_PREFIXES)

    def join_mesh_list(meshes, target_name):
        if not meshes:
            return None
        if len(meshes) == 1:
            meshes[0].name = target_name
            return meshes[0]
        bpy.ops.object.select_all(action='DESELECT')
        for m in meshes:
            m.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        bpy.ops.object.join()
        joined = bpy.context.view_layer.objects.active
        joined.name = target_name
        return joined

    rig_empties = [o for o in bpy.data.objects if o.type == 'EMPTY' and is_rig_root(o)]
    for obj in rig_empties:
        direct_meshes = [c for c in list(obj.children) if c.type == 'MESH']
        if len(direct_meshes) > 1:
            join_mesh_list(direct_meshes, f"{obj.name}_Mesh")

    static_meshes = [
        c for c in list(root_obj.children)
        if c.type == 'MESH' and not c.name.startswith("Interior_Display")
    ]
    if len(static_meshes) > 1:
        join_mesh_list(static_meshes, "Chassis_Static")

    bpy.context.view_layer.update()


def apply_all_modifiers_and_export(root_obj, out_glb_lod0, out_glb_lod1=None):
    optimize_and_join_meshes(root_obj)

    tri_count_lod0 = sum(
        sum(max(1, len(p.vertices) - 2) for p in obj.data.polygons)
        for obj in bpy.data.objects
        if obj.type == 'MESH'
    )
    mesh_count = sum(1 for obj in bpy.data.objects if obj.type == 'MESH')
    print(f"[Export] LOD0 meshes: {mesh_count}, total triangles: {tri_count_lod0:,}")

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
        for obj in list(bpy.data.objects):
            if obj.type == 'MESH' and len(obj.data.polygons) > 300:
                dec = obj.modifiers.new("DecimateLOD1", 'DECIMATE')
                dec.ratio = 0.38
                apply_modifiers_now(obj)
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


def render_studio_turntable(out_png_path, cam_loc=(4.9, 5.7, 2.1), target=(0, 0, 1.02), cockpit_eye=(-0.46, 0.14, 1.46)):
    """Renders Front 3/4, Rear 3/4, and Driver Cockpit interior views on Colab GPU Cycles."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    try:
        prefs = bpy.context.preferences.addons['cycles'].preferences
        prefs.compute_device_type = 'CUDA'
        prefs.get_devices()
        has_gpu = False
        for d in prefs.devices:
            if d.type == 'CUDA':
                d.use = True
                has_gpu = True
            else:
                d.use = False
        scene.cycles.device = 'GPU' if has_gpu else 'CPU'
    except Exception:
        scene.cycles.device = 'CPU'

    scene.cycles.samples = 24
    scene.cycles.use_denoising = True
    scene.render.resolution_x = 960
    scene.render.resolution_y = 540

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    world.use_nodes = True
    bg = world.node_tree.nodes.get("Background")
    bg.inputs["Color"].default_value = (0.20, 0.23, 0.28, 1.0)
    bg.inputs["Strength"].default_value = 1.55

    for lname, lloc, energy, size in [
        ("KeyLight", (6.5, 7.2, 6.5), 2500, 4.5),
        ("FillLight", (-6.5, 4.5, 4.2), 1200, 5.0),
        ("RimLight", (-5.5, -7.8, 5.2), 2100, 5.0),
        ("TopSoft", (0.0, 0.0, 8.0), 1400, 6.0),
    ]:
        ldata = bpy.data.lights.new(lname, type='AREA')
        ldata.energy = energy
        ldata.size = size
        lobj = bpy.data.objects.new(lname, ldata)
        bpy.context.collection.objects.link(lobj)
        lobj.location = lloc
        direction = Vector(target) - Vector(lloc)
        lobj.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    bpy.ops.mesh.primitive_plane_add(size=36, location=(0, 0, 0.0))
    floor = bpy.context.active_object
    floor.data.materials.append(make_pbr_mat("StudioFloor", (0.14, 0.15, 0.17, 1.0), metallic=0.1, roughness=0.30))

    cdata = bpy.data.cameras.new("StudioCam")
    cdata.lens = 48
    cobj = bpy.data.objects.new("StudioCam", cdata)
    bpy.context.collection.objects.link(cobj)
    scene.camera = cobj

    # 1. Front 3/4
    cobj.location = cam_loc
    cobj.rotation_euler = (Vector(target) - Vector(cam_loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = out_png_path
    bpy.ops.render.render(write_still=True)

    # 2. Rear 3/4
    rear_path = out_png_path.replace(".png", "_rear.png")
    rear_loc = (-cam_loc[0], -cam_loc[1], cam_loc[2] + 0.08)
    cobj.location = rear_loc
    cobj.rotation_euler = (Vector(target) - Vector(rear_loc)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = rear_path
    bpy.ops.render.render(write_still=True)

    # 3. Cockpit Interior Driver POV!
    cockpit_path = out_png_path.replace(".png", "_cockpit.png")
    cdata.lens = 24
    cobj.location = cockpit_eye
    look_pt = (cockpit_eye[0] + 0.12, cockpit_eye[1] + 2.2, cockpit_eye[2] - 0.34)
    cobj.rotation_euler = (Vector(look_pt) - Vector(cockpit_eye)).to_track_quat('-Z', 'Y').to_euler()
    scene.render.filepath = cockpit_path
    bpy.ops.render.render(write_still=True)
