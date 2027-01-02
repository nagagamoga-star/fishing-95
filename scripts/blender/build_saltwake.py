"""Build Saltwake estuary models and export glTF. Original work for this project."""
import math
import os
import bpy
import bmesh
from mathutils import Vector

OUT = os.environ.get("SALTWAKE_OUT", "/workspace/src/adventure/public/assets/models")
os.makedirs(OUT, exist_ok=True)


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def mat(name, color, rough=0.55, metal=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (*color, 1)
    bsdf.inputs["Roughness"].default_value = rough
    if "Metallic" in bsdf.inputs:
        bsdf.inputs["Metallic"].default_value = metal
    return m


def assign(obj, material):
    obj.data.materials.clear()
    obj.data.materials.append(material)
    return obj


def smooth(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_smooth()
    obj.select_set(False)
    return obj


def export(name):
    path = os.path.join(OUT, name)
    bpy.ops.export_scene.gltf(
        filepath=path,
        export_format="GLB",
        export_apply=True,
        export_animations=True,
        export_skins=True,
    )
    print("exported", path)


def link_mesh(name, bm, material):
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign(obj, material)
    return smooth(obj)


def add_uv_sphere(name, loc, scale, material, segments=16):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segments, ring_count=max(8, segments // 2), location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    assign(obj, material)
    return smooth(obj)


def add_cyl(name, loc, radius, depth, material, rot=(0, 0, 0), verts=12):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=loc, rotation=rot)
    obj = bpy.context.active_object
    obj.name = name
    assign(obj, material)
    return smooth(obj)


def add_cube(name, loc, scale, material):
    bpy.ops.mesh.primitive_cube_add(location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    bpy.ops.object.transform_apply(scale=True)
    assign(obj, material)
    return obj


def apply_mods(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for mod in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=mod.name)
    obj.select_set(False)
    return obj


def skin_mesh(name, joints, edges, radii, material, subdiv=2):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(joints, edges, [])
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    skin = obj.modifiers.new("skin", "SKIN")
    skin.use_smooth_shade = True
    for i, radius in enumerate(radii):
        obj.data.skin_vertices[0].data[i].radius = (radius, radius)
    if subdiv:
        sub = obj.modifiers.new("sub", "SUBSURF")
        sub.levels = subdiv
        sub.render_levels = subdiv
    apply_mods(obj)
    assign(obj, material)
    return smooth(obj)


def loft(name, stations, segs, material, cap=True):
    """stations: list of (y, rx, rz, zoff). Length runs along Blender Y."""
    bm = bmesh.new()
    rings = []
    for y, rx, rz, zoff in stations:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ring.append(bm.verts.new((math.cos(a) * rx, y, math.sin(a) * rz + zoff)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            bm.faces.new((rings[i][s], rings[i][(s + 1) % segs], rings[i + 1][(s + 1) % segs], rings[i + 1][s]))
    if cap:
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link_mesh(name, bm, material)


def curve_tube(name, points, radius, material, taper=0.55):
    curve = bpy.data.curves.new(name, "CURVE")
    curve.dimensions = "3D"
    curve.resolution_u = 8
    curve.bevel_depth = radius
    curve.bevel_resolution = 3
    curve.use_fill_caps = True
    spline = curve.splines.new("BEZIER")
    spline.bezier_points.add(len(points) - 1)
    for i, point in enumerate(points):
        bp = spline.bezier_points[i]
        bp.co = point
        bp.handle_left_type = "AUTO"
        bp.handle_right_type = "AUTO"
        bp.radius = 1.0 - taper * (i / max(1, len(points) - 1))
    obj = bpy.data.objects.new(name, curve)
    bpy.context.collection.objects.link(obj)
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.convert(target="MESH")
    obj = bpy.context.active_object
    obj.name = name
    obj.select_set(False)
    assign(obj, material)
    return smooth(obj)


def leaf_card(name, loc, rot, size, material):
    bm = bmesh.new()
    outline = [
        (0.0, size * 0.55, 0.0),
        (size * 0.28, size * 0.12, 0.0),
        (size * 0.18, -size * 0.42, 0.0),
        (0.0, -size * 0.55, 0.0),
        (-size * 0.18, -size * 0.42, 0.0),
        (-size * 0.28, size * 0.12, 0.0),
    ]
    verts = [bm.verts.new(p) for p in outline]
    bm.faces.new(verts)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    assign(obj, material)
    return obj


def join_prefix(prefix, name):
    objs = [o for o in bpy.context.scene.objects if o.type == "MESH" and o.name.startswith(prefix)]
    if not objs:
        return None
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    if len(objs) > 1:
        bpy.ops.object.join()
    joined = bpy.context.active_object
    joined.name = name
    return joined


def fisher():
    reset()
    skin = mat("skin", (0.62, 0.42, 0.30), 0.48)
    shirt = mat("shirt", (0.16, 0.38, 0.46), 0.7)
    shorts = mat("shorts", (0.30, 0.26, 0.18), 0.78)
    shoe = mat("shoe", (0.10, 0.08, 0.06), 0.55)
    hat = mat("hat", (0.62, 0.48, 0.26), 0.82)
    vest = mat("vest", (0.28, 0.32, 0.18), 0.64)
    hair = mat("hair", (0.08, 0.05, 0.03), 0.7)
    eye = mat("eye", (0.04, 0.03, 0.025), 0.18)
    white = mat("white", (0.9, 0.88, 0.82), 0.28)
    lip = mat("lip", (0.42, 0.22, 0.18), 0.42)

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.active_object
    arm.name = "FisherRig"
    eb = arm.data.edit_bones
    root = eb[0]
    root.name = "hips"
    root.head = (0, 0, 0.92)
    root.tail = (0, 0, 1.05)

    def bone(name, parent, head, tail):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        b.parent = eb[parent]
        return b

    bone("spine", "hips", (0, 0, 1.05), (0, 0, 1.32))
    bone("chest", "spine", (0, 0, 1.32), (0, 0, 1.50))
    bone("neck", "chest", (0, 0, 1.50), (0, 0, 1.60))
    bone("head", "neck", (0, 0, 1.60), (0, 0, 1.80))
    bone("thigh.L", "hips", (0.09, 0, 0.92), (0.10, 0, 0.50))
    bone("shin.L", "thigh.L", (0.10, 0, 0.50), (0.10, 0, 0.10))
    bone("foot.L", "shin.L", (0.10, 0, 0.10), (0.10, -0.14, 0.04))
    bone("thigh.R", "hips", (-0.09, 0, 0.92), (-0.10, 0, 0.50))
    bone("shin.R", "thigh.R", (-0.10, 0, 0.50), (-0.10, 0, 0.10))
    bone("foot.R", "shin.R", (-0.10, 0, 0.10), (-0.10, -0.14, 0.04))
    bone("upper.L", "chest", (0.16, 0, 1.46), (0.34, -0.02, 1.22))
    bone("fore.L", "upper.L", (0.34, -0.02, 1.22), (0.40, -0.06, 0.98))
    bone("hand.L", "fore.L", (0.40, -0.06, 0.98), (0.42, -0.08, 0.90))
    bone("upper.R", "chest", (-0.16, 0, 1.46), (-0.30, -0.06, 1.20))
    bone("fore.R", "upper.R", (-0.30, -0.06, 1.20), (-0.24, -0.16, 0.98))
    bone("hand.R", "fore.R", (-0.24, -0.16, 0.98), (-0.20, -0.22, 0.90))
    bpy.ops.object.mode_set(mode="OBJECT")

    # Connected body. Indices match the joint list.
    joints = [
        (0.0, 0.00, 0.94),   # 0 hips
        (0.0, 0.01, 1.18),   # 1 belly
        (0.0, 0.00, 1.40),   # 2 chest
        (0.0, 0.00, 1.60),   # 3 neck
        (0.09, 0.00, 0.90),  # 4 thigh L
        (0.10, 0.00, 0.50),  # 5 knee L
        (0.10, 0.00, 0.12),  # 6 ankle L
        (0.10, -0.08, 0.05), # 7 toe L
        (-0.09, 0.00, 0.90), # 8 thigh R
        (-0.10, 0.00, 0.50), # 9 knee R
        (-0.10, 0.00, 0.12), # 10 ankle R
        (-0.10, -0.08, 0.05),# 11 toe R
        (0.16, 0.00, 1.46),  # 12 shoulder L
        (0.32, -0.02, 1.22), # 13 elbow L
        (0.38, -0.05, 1.00), # 14 wrist L
        (0.40, -0.07, 0.92), # 15 hand L
        (-0.16, 0.00, 1.46), # 16 shoulder R
        (-0.28, -0.05, 1.20),# 17 elbow R
        (-0.24, -0.14, 1.00),# 18 wrist R
        (-0.21, -0.18, 0.92),# 19 hand R
    ]
    edges = [
        (0, 1), (1, 2), (2, 3),
        (0, 4), (4, 5), (5, 6), (6, 7),
        (0, 8), (8, 9), (9, 10), (10, 11),
        (2, 12), (12, 13), (13, 14), (14, 15),
        (2, 16), (16, 17), (17, 18), (18, 19),
    ]
    radii = [
        0.12, 0.115, 0.125, 0.055,
        0.072, 0.052, 0.04, 0.034,
        0.072, 0.052, 0.04, 0.034,
        0.052, 0.04, 0.03, 0.028,
        0.052, 0.04, 0.03, 0.028,
    ]
    body = skin_mesh("body", joints, edges, radii, skin, subdiv=2)

    shirt_obj = add_uv_sphere("shirtmesh", (0, 0.0, 1.28), (0.195, 0.14, 0.26), shirt, 20)
    parts_shirt_sleeve_l = add_cyl("sleeveL", (0.22, -0.01, 1.34), 0.048, 0.16, shirt, rot=(0, math.radians(70), 0), verts=12)
    parts_shirt_sleeve_r = add_cyl("sleeveR", (-0.22, -0.02, 1.33), 0.048, 0.16, shirt, rot=(0, math.radians(-70), 0), verts=12)
    shorts_obj = add_uv_sphere("shortmesh", (0, 0.01, 0.90), (0.145, 0.11, 0.12), shorts, 16)
    short_l = add_cyl("shortL", (0.095, 0.0, 0.74), 0.078, 0.28, shorts, verts=12)
    short_r = add_cyl("shortR", (-0.095, 0.0, 0.74), 0.078, 0.28, shorts, verts=12)
    vest_obj = add_uv_sphere("vestmesh", (0, -0.03, 1.22), (0.20, 0.145, 0.12), vest, 16)

    parts = [body, shirt_obj, parts_shirt_sleeve_l, parts_shirt_sleeve_r, shorts_obj, short_l, short_r, vest_obj]
    parts.append(add_cube("pocketL", (0.07, -0.14, 1.24), (0.035, 0.012, 0.04), vest))
    parts.append(add_cube("pocketR", (-0.07, -0.14, 1.24), (0.035, 0.012, 0.04), vest))

    parts.append(add_cyl("neckmesh", (0, 0.0, 1.60), 0.048, 0.12, skin, verts=12))
    head = add_uv_sphere("headmesh", (0, -0.015, 1.72), (0.092, 0.104, 0.112), skin, 24)
    for v in head.data.vertices:
        if v.co.z < -0.02:
            v.co.y -= 0.01
            v.co.x *= 0.94
        if v.co.y < -0.05 and 0.0 < v.co.z < 0.05:
            v.co.y -= 0.008
    head.data.update()
    parts.append(head)
    parts.append(add_uv_sphere("nose", (0, -0.108, 1.71), (0.016, 0.026, 0.02), skin, 10))
    parts.append(add_uv_sphere("earL", (0.09, 0.0, 1.715), (0.014, 0.012, 0.026), skin, 8))
    parts.append(add_uv_sphere("earR", (-0.09, 0.0, 1.715), (0.014, 0.012, 0.026), skin, 8))
    parts.append(add_uv_sphere("eyeWL", (0.032, -0.098, 1.738), (0.018, 0.012, 0.014), white, 10))
    parts.append(add_uv_sphere("eyeWR", (-0.032, -0.098, 1.738), (0.018, 0.012, 0.014), white, 10))
    parts.append(add_uv_sphere("eyeL", (0.033, -0.108, 1.738), (0.009, 0.007, 0.009), eye, 8))
    parts.append(add_uv_sphere("eyeR", (-0.033, -0.108, 1.738), (0.009, 0.007, 0.009), eye, 8))
    parts.append(add_cube("browL", (0.034, -0.096, 1.758), (0.022, 0.006, 0.005), hair))
    parts.append(add_cube("browR", (-0.034, -0.096, 1.758), (0.022, 0.006, 0.005), hair))
    parts.append(add_cube("mouth", (0, -0.098, 1.668), (0.026, 0.006, 0.005), lip))
    parts.append(add_uv_sphere("hairmesh", (0, 0.01, 1.775), (0.09, 0.096, 0.048), hair, 14))

    # Soft hat: brim disc plus a rounded crown.
    parts.append(add_cyl("hatbrim", (0, -0.02, 1.83), 0.195, 0.016, hat, verts=28))
    crown = add_uv_sphere("hatcrown", (0, 0.0, 1.895), (0.105, 0.11, 0.07), hat, 18)
    parts.append(crown)
    parts.append(add_cyl("hatband", (0, 0.0, 1.855), 0.108, 0.02, vest, verts=20))

    shoe_l = add_uv_sphere("shoeL", (0.10, -0.05, 0.045), (0.046, 0.12, 0.034), shoe, 12)
    shoe_r = add_uv_sphere("shoeR", (-0.10, -0.05, 0.045), (0.046, 0.12, 0.034), shoe, 12)
    parts.extend((shoe_l, shoe_r))
    parts.append(add_uv_sphere("soleL", (0.10, -0.05, 0.018), (0.048, 0.125, 0.012), shoe, 10))
    parts.append(add_uv_sphere("soleR", (-0.10, -0.05, 0.018), (0.048, 0.125, 0.012), shoe, 10))

    bpy.ops.object.select_all(action="DESELECT")
    for p in parts:
        p.select_set(True)
    arm.select_set(True)
    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.parent_set(type="ARMATURE_AUTO")

    bpy.context.view_layer.objects.active = arm
    bpy.ops.object.mode_set(mode="POSE")
    pb = arm.pose.bones

    def key_rot(frame, name, xyz):
        pb[name].rotation_mode = "XYZ"
        pb[name].rotation_euler = xyz
        pb[name].keyframe_insert("rotation_euler", frame=frame)

    arm.animation_data_create()
    idle = bpy.data.actions.new("idle")
    arm.animation_data.action = idle
    for f, breath in ((1, 0.0), (20, 0.035), (40, 0.0)):
        key_rot(f, "spine", (breath, 0, 0))
        key_rot(f, "head", (0, 0.025 if f == 20 else 0, 0))
    idle.use_fake_user = True

    walk = bpy.data.actions.new("walk")
    arm.animation_data.action = walk
    for f, s in ((1, 1), (10, -1), (20, 1)):
        key_rot(f, "thigh.L", (0.42 * s, 0, 0))
        key_rot(f, "thigh.R", (-0.42 * s, 0, 0))
        key_rot(f, "shin.L", (0.22 if s < 0 else 0.04, 0, 0))
        key_rot(f, "shin.R", (0.22 if s > 0 else 0.04, 0, 0))
        key_rot(f, "upper.L", (-0.28 * s, 0, 0))
        key_rot(f, "upper.R", (0.28 * s, 0, 0))
    walk.use_fake_user = True

    cast = bpy.data.actions.new("cast")
    arm.animation_data.action = cast
    key_rot(1, "upper.R", (0, 0, 0))
    key_rot(8, "upper.R", (-1.05, 0, 0.25))
    key_rot(14, "upper.R", (0.55, 0, -0.15))
    key_rot(20, "upper.R", (0.12, 0, 0))
    cast.use_fake_user = True

    reel = bpy.data.actions.new("reel")
    arm.animation_data.action = reel
    for f, a in ((1, 0.0), (8, 0.32), (16, 0.0)):
        key_rot(f, "fore.L", (a, 0, 0))
        key_rot(f, "upper.R", (0.18, 0, 0))
    reel.use_fake_user = True

    twitch = bpy.data.actions.new("twitch")
    arm.animation_data.action = twitch
    key_rot(1, "fore.R", (0, 0, 0))
    key_rot(4, "fore.R", (-0.38, 0, 0))
    key_rot(8, "fore.R", (0, 0, 0))
    twitch.use_fake_user = True

    talk = bpy.data.actions.new("talk")
    arm.animation_data.action = talk
    key_rot(1, "head", (0, 0, 0))
    key_rot(10, "head", (0.08, 0.12, 0))
    key_rot(20, "head", (0, 0, 0))
    talk.use_fake_user = True

    kayak_act = bpy.data.actions.new("kayak")
    arm.animation_data.action = kayak_act
    key_rot(1, "thigh.L", (1.15, 0, 0))
    key_rot(1, "thigh.R", (1.15, 0, 0))
    key_rot(1, "spine", (0.12, 0, 0))
    key_rot(12, "upper.L", (0.35, 0, 0.25))
    key_rot(12, "upper.R", (-0.35, 0, -0.25))
    key_rot(24, "upper.L", (-0.35, 0, -0.25))
    key_rot(24, "upper.R", (0.35, 0, 0.25))
    kayak_act.use_fake_user = True

    arm.animation_data.action = idle
    bpy.ops.object.mode_set(mode="OBJECT")
    export("fisher.glb")


def kayak():
    reset()
    hull_m = mat("hull", (0.70, 0.22, 0.08), 0.32)
    dark = mat("deck", (0.04, 0.035, 0.03), 0.62)
    seat_m = mat("seat", (0.16, 0.14, 0.12), 0.62)
    pad = mat("paddle", (0.42, 0.28, 0.12), 0.5)
    metal = mat("metal", (0.42, 0.43, 0.45), 0.28, 0.7)
    wet = mat("wet", (0.48, 0.16, 0.07), 0.16)

    stations = []
    for i in range(29):
        t = i / 28
        y = -1.9 + t * 3.8
        pinch = math.sin(t * math.pi) ** 0.62
        rx = 0.045 + 0.30 * pinch
        rz = 0.04 + 0.145 * pinch
        zoff = 0.07 + 0.025 * math.sin(t * math.pi)
        stations.append((y, rx, rz, zoff))
    loft("hull", stations, 22, hull_m)

    # Deck follows the hull sheer so it sits on the boat.
    bm = bmesh.new()
    outer, inner = [], []
    for s in range(36):
        a = (s / 36) * math.tau
        y = math.sin(a) * 1.55
        t = (y + 1.9) / 3.8
        pinch = math.sin(max(0.0, min(1.0, t)) * math.pi) ** 0.62
        rx = 0.04 + 0.28 * pinch
        outer.append(bm.verts.new((math.cos(a) * rx, y, 0.20 + 0.03 * pinch)))
        inner.append(bm.verts.new((math.cos(a) * 0.15, math.sin(a) * 0.40 + 0.04, 0.205)))
    for s in range(36):
        bm.faces.new((outer[s], outer[(s + 1) % 36], inner[(s + 1) % 36], inner[s]))
    link_mesh("deck", bm, hull_m)

    # Cockpit well, open and dark so the seat reads from the bank.
    bm = bmesh.new()
    rings = []
    for scale, z in ((1.0, 0.20), (0.88, 0.02)):
        ring = []
        for s in range(24):
            a = (s / 24) * math.tau
            ring.append(bm.verts.new((math.cos(a) * 0.145 * scale, math.sin(a) * 0.38 * scale + 0.04, z)))
        rings.append(ring)
    for s in range(24):
        bm.faces.new((rings[0][s], rings[0][(s + 1) % 24], rings[1][(s + 1) % 24], rings[1][s]))
    bm.faces.new(list(reversed(rings[1])))
    link_mesh("cockpit", bm, dark)

    bm = bmesh.new()
    rings = []
    for rad, z in ((0.168, 0.20), (0.148, 0.27)):
        ring = []
        for s in range(24):
            a = (s / 24) * math.tau
            ring.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * 0.38 + 0.04, z)))
        rings.append(ring)
    for s in range(24):
        bm.faces.new((rings[0][s], rings[0][(s + 1) % 24], rings[1][(s + 1) % 24], rings[1][s]))
    link_mesh("coaming", bm, dark)

    # Dark opening so the cockpit reads from above even if the deck seam is tight.
    add_uv_sphere("opening", (0, 0.04, 0.30), (0.145, 0.36, 0.018), dark, 16)
    add_uv_sphere("seat", (0, -0.02, 0.315), (0.09, 0.11, 0.016), seat_m, 12)
    add_uv_sphere("backrest", (0, -0.16, 0.35), (0.085, 0.018, 0.055), seat_m, 10)
    add_cube("footL", (0.065, 0.28, 0.10), (0.028, 0.055, 0.01), dark)
    add_cube("footR", (-0.065, 0.28, 0.10), (0.028, 0.055, 0.01), dark)
    add_cyl("hatch", (0, -1.05, 0.20), 0.07, 0.018, dark, verts=16)
    add_cyl("hatchF", (0, 1.12, 0.185), 0.052, 0.016, dark, verts=14)

    # Wet sheer just under the deck edge.
    stripe = [(y, rx * 1.015, rz * 0.28, zoff - rz * 0.15) for y, rx, rz, zoff in stations]
    loft("wetline", stripe, 16, wet, cap=False)

    # Paddle laid across the cockpit, blades continuing the shaft.
    add_cyl("shaft", (0, 0.10, 0.28), 0.014, 1.9, pad, rot=(0, math.radians(90), 0), verts=10)
    for side, sign in (("A", 1), ("B", -1)):
        blade = add_uv_sphere(f"blade{side}", (sign * 1.12, 0.10, 0.28), (0.18, 0.055, 0.012), pad, 12)
        blade.scale.x = 1.0
    add_cyl("eye", (0, 1.82, 0.10), 0.012, 0.028, metal, verts=8)
    add_cyl("eyeB", (0, -1.82, 0.10), 0.012, 0.028, metal, verts=8)
    export("kayak.glb")


def mangrove(variant=0):
    reset()
    bark = mat("bark", (0.30, 0.20, 0.12), 0.9)
    leaf = mat("leaf", (0.14, 0.34, 0.13), 0.68)
    leaf2 = mat("leaf2", (0.24, 0.42, 0.16), 0.64)
    h = 3.3 + variant * 0.45
    trunk = curve_tube(
        "trunk",
        [
            (0.0, 0.0, 0.15),
            (0.04 * (variant - 1), 0.02, h * 0.28),
            (-0.03, 0.04 * variant, h * 0.55),
            (0.02, -0.02, h * 0.78),
        ],
        0.13 + variant * 0.015,
        bark,
        taper=0.45,
    )
    trunk.name = "trunk"

    for i in range(9):
        a = i * (math.tau / 9) + variant * 0.4
        reach = 0.85 + (i % 3) * 0.22
        curve_tube(
            f"root{i}",
            [
                (math.sin(a) * 0.08, math.cos(a) * 0.08, 0.85),
                (math.sin(a) * reach * 0.35, math.cos(a) * reach * 0.35, 0.62),
                (math.sin(a) * reach * 0.7, math.cos(a) * reach * 0.7, 0.28),
                (math.sin(a) * reach, math.cos(a) * reach, 0.02),
            ],
            0.038,
            bark,
            taper=0.62,
        )
        # A fork off the main prop root.
        curve_tube(
            f"fork{i}",
            [
                (math.sin(a) * reach * 0.55, math.cos(a) * reach * 0.55, 0.38),
                (math.sin(a + 0.35) * reach * 0.85, math.cos(a + 0.35) * reach * 0.8, 0.12),
                (math.sin(a + 0.4) * (reach + 0.18), math.cos(a + 0.4) * (reach + 0.1), 0.0),
            ],
            0.022,
            bark,
            taper=0.5,
        )

    tips = []
    for i in range(8):
        a = i * 0.78 + variant
        tip = (
            math.sin(a) * (0.55 + (i % 3) * 0.12),
            math.cos(a) * (0.5 + (i % 2) * 0.1),
            h * 0.72 + (i % 3) * 0.12,
        )
        curve_tube(
            f"branch{i}",
            [
                (0.0, 0.0, h * 0.62),
                (tip[0] * 0.45, tip[1] * 0.45, h * 0.68),
                tip,
            ],
            0.028,
            bark,
            taper=0.55,
        )
        tips.append(tip)

    leaf_i = 0
    for tip in tips:
        for k in range(28):
            ang = k * 2.399 + variant
            rad = 0.08 + (k % 7) * 0.045
            loc = (
                tip[0] + math.sin(ang) * rad,
                tip[1] + math.cos(ang) * rad * 0.9,
                tip[2] + ((k % 5) - 2) * 0.07,
            )
            rot = (0.4 + (k % 4) * 0.25, ang * 0.4, 0.5 * ((k % 3) - 1))
            leaf_card(f"leaf{leaf_i}", loc, rot, 0.16 + (k % 3) * 0.025, leaf if k % 3 else leaf2)
            leaf_i += 1
    # Fill the crown so the canopy reads from the spit.
    for k in range(80):
        ang = k * 2.399
        rad = 0.15 + (k % 9) * 0.07
        loc = (math.sin(ang) * rad, math.cos(ang) * rad * 0.9, h * 0.78 + (k % 6) * 0.08)
        leaf_card(f"leaf{leaf_i}", loc, (0.5, ang, 0.3), 0.15, leaf if k % 2 else leaf2)
        leaf_i += 1

    for i in range(46):
        a = i * 0.41 + variant
        rad = 0.55 + (i % 5) * 0.16
        add_cyl(
            f"peg{i}",
            (math.sin(a) * rad, math.cos(a) * rad, 0.11),
            0.012,
            0.22 + (i % 4) * 0.05,
            bark,
            verts=6,
        )

    join_prefix("root", "roots")
    join_prefix("fork", "forks")
    join_prefix("branch", "branches")
    join_prefix("peg", "pegs")
    join_prefix("leaf", "leaves")
    export(f"mangrove_{variant}.glb")


def fin(name, origin, outline, material, thickness=0.004):
    bm = bmesh.new()
    front, back = [], []
    for x, y, z in outline:
        front.append(bm.verts.new((origin[0] + x, origin[1] + y + thickness, origin[2] + z)))
        back.append(bm.verts.new((origin[0] + x, origin[1] + y - thickness, origin[2] + z)))
    bm.faces.new(front)
    bm.faces.new(list(reversed(back)))
    n = len(outline)
    for i in range(n):
        bm.faces.new((front[i], back[i], back[(i + 1) % n], front[(i + 1) % n]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return link_mesh(name, bm, material)


def fish(name, length, girth, color, kind="jack"):
    reset()
    jack = kind == "jack"
    barra = kind == "barra"
    flat = kind == "flathead"
    body_m = mat("body", color, 0.28)
    if jack:
        belly_col = (0.78, 0.46, 0.28)
    elif barra:
        belly_col = (0.86, 0.84, 0.74)
    elif flat:
        belly_col = (0.72, 0.64, 0.44)
    else:
        belly_col = (0.82, 0.8, 0.7)
    belly = mat("belly", belly_col, 0.34)
    eye = mat("eye", (0.03, 0.025, 0.02), 0.14)
    iris = mat("iris", (0.55, 0.38, 0.1) if jack else (0.42, 0.36, 0.14), 0.26)
    fin_col = (min(1, color[0] * 0.85), color[1] * 0.55, color[2] * 0.4)
    fin_m = mat("fin", fin_col, 0.36)
    back_m = mat("back", (color[0] * 0.45, color[1] * 0.4, color[2] * 0.35), 0.32)

    stations = []
    rings = 28
    for i in range(rings):
        t = i / (rings - 1)
        y = -length * 1.02 + t * length * 2.08
        if t < 0.1:
            w = 0.16 + t * 2.4
        elif t < 0.68:
            w = 0.7 + 0.3 * math.sin((t - 0.1) / 0.58 * math.pi)
        else:
            # Jack and bream keep a deeper head; barra tapers to a pointed snout.
            w = 0.92 - (t - 0.68) * (1.85 if barra else 1.05 if jack else 1.35)
        w = max(0.07, w)
        if jack:
            rx = girth * w * 0.52
            rz = girth * w * 1.22
        elif barra:
            rx = girth * w * 0.46
            rz = girth * w * 0.92
        elif flat:
            rx = girth * w * 1.35
            rz = girth * w * 0.38
        else:
            rx = girth * w * 0.7
            rz = girth * w * 0.95
        zoff = -girth * 0.02
        stations.append((y, rx, rz, zoff))
    loft("body", stations, 20, body_m)

    belly_st = [(y, rx * 0.7, rz * 0.32, zoff - rz * 0.48) for y, rx, rz, zoff in stations[3:-3]]
    loft("belly", belly_st, 12, belly)
    back_st = [(y, rx * 0.55, rz * 0.22, zoff + rz * 0.55) for y, rx, rz, zoff in stations[4:-4]]
    loft("back", back_st, 10, back_m)

    if barra:
        # Barramundi tail is rounded, not deeply forked.
        fin("tail", (0, -length * 0.96, 0), [
            (0, 0.02, 0),
            (0.004, -length * 0.16, girth * 0.42),
            (0.004, -length * 0.38, girth * 0.55),
            (0.004, -length * 0.42, 0),
            (0.004, -length * 0.38, -girth * 0.5),
            (0.004, -length * 0.16, -girth * 0.38),
        ], fin_m, 0.006)
    else:
        fin("tail", (0, -length * 0.96, 0), [
            (0, 0.02, 0),
            (0.004, -length * 0.1, girth * 0.16),
            (0.004, -length * 0.48, girth * 0.95),
            (0.004, -length * 0.26, girth * 0.18),
            (0.004, -length * 0.48, -girth * 0.88),
            (0.004, -length * 0.1, -girth * 0.14),
        ], fin_m, 0.006)

    fin("dorsal", (0, -length * 0.02, girth * (0.42 if flat else 0.85)), [
        (0, -length * 0.28, 0),
        (0, -length * 0.08, girth * (0.55 if jack else 0.38)),
        (0, length * 0.08, girth * 0.42),
        (0, length * 0.22, girth * 0.08),
        (0, length * 0.18, 0),
    ], fin_m, 0.005)
    fin("pectL", (girth * 0.55, length * 0.18, -girth * 0.02), [
        (0, 0, 0),
        (girth * 0.7, length * 0.02, -girth * 0.06),
        (girth * 0.42, -length * 0.18, -girth * 0.2),
        (0, -length * 0.08, -girth * 0.04),
    ], fin_m, 0.003)
    fin("pectR", (-girth * 0.55, length * 0.18, -girth * 0.02), [
        (0, 0, 0),
        (-girth * 0.7, length * 0.02, -girth * 0.06),
        (-girth * 0.42, -length * 0.18, -girth * 0.2),
        (0, -length * 0.08, -girth * 0.04),
    ], fin_m, 0.003)
    fin("anal", (0, -length * 0.32, -girth * 0.62), [
        (0, 0, 0),
        (0, -length * 0.14, -girth * 0.32),
        (0, -length * 0.26, 0),
    ], fin_m, 0.003)

    eye_r = max(0.018, girth * (0.26 if jack else 0.2))
    add_uv_sphere("eyeL", (girth * 0.42, length * 0.62, girth * 0.22), (eye_r * 0.5, eye_r, eye_r), iris, 12)
    add_uv_sphere("eyeR", (-girth * 0.42, length * 0.62, girth * 0.22), (eye_r * 0.5, eye_r, eye_r), iris, 12)
    add_uv_sphere("pupL", (girth * 0.5, length * 0.64, girth * 0.22), (eye_r * 0.2, eye_r * 0.4, eye_r * 0.4), eye, 8)
    add_uv_sphere("pupR", (-girth * 0.5, length * 0.64, girth * 0.22), (eye_r * 0.2, eye_r * 0.4, eye_r * 0.4), eye, 8)
    add_uv_sphere("gillL", (girth * 0.4, length * 0.4, 0.0), (0.01, length * 0.07, girth * 0.32), fin_m, 8)
    add_uv_sphere("gillR", (-girth * 0.4, length * 0.4, 0.0), (0.01, length * 0.07, girth * 0.32), fin_m, 8)

    if barra:
        stripe = mat("stripe", (0.28, 0.3, 0.22), 0.4)
        add_uv_sphere("latL", (girth * 0.38, 0.0, girth * 0.02), (0.01, length * 0.55, 0.012), stripe, 8)
        add_uv_sphere("latR", (-girth * 0.38, 0.0, girth * 0.02), (0.01, length * 0.55, 0.012), stripe, 8)
        for s in range(5):
            y = -length * 0.15 + s * length * 0.14
            add_uv_sphere(f"bar{s}", (girth * 0.36, y, girth * 0.08), (0.01, 0.014, girth * 0.28), stripe, 8)
            add_uv_sphere(f"barR{s}", (-girth * 0.36, y, girth * 0.08), (0.01, 0.014, girth * 0.28), stripe, 8)
    if jack:
        band = mat("band", (0.06, 0.035, 0.03), 0.38)
        # Dark band through the eye and onto the gill cover.
        add_uv_sphere("eyebandL", (girth * 0.28, length * 0.56, girth * 0.18), (0.012, 0.09, 0.07), band, 10)
        add_uv_sphere("eyebandR", (-girth * 0.28, length * 0.56, girth * 0.18), (0.012, 0.09, 0.07), band, 10)
        tooth = mat("tooth", (0.95, 0.93, 0.86), 0.2)
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.012, depth=0.055, location=(0.02, length * 1.0, -girth * 0.08), rotation=(math.radians(82), 0, 0))
        tL = bpy.context.active_object
        tL.name = "toothL"
        assign(tL, tooth)
        bpy.ops.mesh.primitive_cone_add(vertices=6, radius1=0.012, depth=0.055, location=(-0.02, length * 1.0, -girth * 0.08), rotation=(math.radians(82), 0, 0))
        tR = bpy.context.active_object
        tR.name = "toothR"
        assign(tR, tooth)
        add_uv_sphere("jaw", (0, length * 0.9, -girth * 0.16), (girth * 0.28, 0.05, 0.03), body_m, 10)
    if flat:
        body = bpy.data.objects["body"]
        for v in body.data.vertices:
            v.co.z *= 0.62
            if v.co.y > length * 0.35:
                v.co.x *= 1.2
        body.data.update()
    export(name)


def jetty():
    reset()
    wood = mat("wood", (0.42, 0.29, 0.16), 0.8)
    pile = mat("pile", (0.22, 0.15, 0.1), 0.88)
    rail = mat("rail", (0.34, 0.23, 0.13), 0.78)
    for i in range(14):
        plank = add_cube(f"plank{i}", ((i % 2) * 0.015, i * 0.62, 0.62), (1.15, 0.28, 0.04), wood)
        plank.rotation_euler[2] = 0.012 * ((i % 3) - 1)
        add_cyl(f"pileL{i}", (-1.02, i * 0.62, 0.02), 0.07, 1.5, pile, verts=10)
        add_cyl(f"pileR{i}", (1.02, i * 0.62, 0.02), 0.07, 1.5, pile, verts=10)
        add_cyl(f"postL{i}", (-1.08, i * 0.62, 0.95), 0.035, 0.7, rail, verts=8)
        add_cyl(f"postR{i}", (1.08, i * 0.62, 0.95), 0.035, 0.7, rail, verts=8)
    add_cube("railL", (-1.08, 4.0, 1.28), (0.035, 4.3, 0.035), rail)
    add_cube("railR", (1.08, 4.0, 1.28), (0.035, 4.3, 0.035), rail)
    export("jetty.glb")


def rod():
    reset()
    blank = mat("blank", (0.14, 0.11, 0.08), 0.32)
    grip = mat("grip", (0.38, 0.26, 0.14), 0.72)
    reel_m = mat("reel", (0.32, 0.34, 0.36), 0.26, 0.72)
    add_cyl("blank", (0, 0, 0.85), 0.011, 1.5, blank, verts=10)
    add_cyl("tip", (0, 0, 1.7), 0.005, 0.55, blank, verts=8)
    add_cyl("grip", (0, 0, 0.16), 0.02, 0.32, grip, verts=12)
    add_cyl("butt", (0, 0, 0.02), 0.022, 0.05, grip, verts=10)
    add_cyl("reel", (0.05, 0, 0.26), 0.045, 0.05, reel_m, rot=(0, math.radians(90), 0), verts=16)
    add_cyl("spool", (0.078, 0, 0.26), 0.032, 0.028, reel_m, rot=(0, math.radians(90), 0), verts=14)
    add_cyl("handle", (0.11, 0, 0.26), 0.007, 0.06, reel_m, rot=(0, math.radians(90), 0), verts=8)
    add_uv_sphere("knob", (0.145, 0, 0.26), (0.012, 0.012, 0.012), grip, 8)
    for i, z in enumerate((0.48, 0.78, 1.08, 1.38, 1.68, 1.95)):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.012, minor_radius=0.0025, major_segments=10, minor_segments=6, location=(0.014, 0, z), rotation=(0, math.radians(90), 0))
        guide = bpy.context.active_object
        guide.name = f"guide{i}"
        assign(guide, reel_m)
    export("rod.glb")


def rocks():
    reset()
    stone = mat("stone", (0.40, 0.36, 0.30), 0.88)
    wet = mat("wetstone", (0.22, 0.2, 0.16), 0.38)
    for i, (sx, sy, sz) in enumerate(((0.42, 0.28, 0.34), (0.3, 0.22, 0.26), (0.5, 0.24, 0.36))):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=1, location=(i * 1.3, 0, 0.12))
        obj = bpy.context.active_object
        obj.name = f"rock{i}"
        obj.scale = (sx, sy, sz)
        bpy.ops.object.transform_apply(scale=True)
        for v in obj.data.vertices:
            v.co.x += math.sin(v.co.y * 9 + i) * 0.04
            v.co.z += math.cos(v.co.x * 7 + i) * 0.03
            if v.co.z < 0:
                v.co.z *= 0.35
        obj.data.update()
        assign(obj, wet if i == 1 else stone)
        smooth(obj)
    export("rocks.glb")


def crab():
    reset()
    shell = mat("shell", (0.62, 0.22, 0.08), 0.42)
    dark = mat("claw", (0.38, 0.12, 0.05), 0.48)
    eye = mat("eye", (0.05, 0.04, 0.03), 0.2)
    body = add_uv_sphere("body", (0, 0, 0.045), (0.085, 0.062, 0.03), shell, 16)
    for v in body.data.vertices:
        if abs(v.co.x) > 0.04:
            v.co.z -= 0.004
    body.data.update()
    add_uv_sphere("clawL", (0.09, 0.035, 0.04), (0.038, 0.022, 0.016), dark, 10)
    add_uv_sphere("clawR", (-0.09, 0.035, 0.04), (0.038, 0.022, 0.016), dark, 10)
    add_uv_sphere("pinchL", (0.12, 0.05, 0.04), (0.016, 0.02, 0.01), dark, 8)
    add_uv_sphere("pinchR", (-0.12, 0.05, 0.04), (0.016, 0.02, 0.01), dark, 8)
    add_cyl("stalkL", (0.025, 0.05, 0.07), 0.004, 0.03, dark, verts=6)
    add_cyl("stalkR", (-0.025, 0.05, 0.07), 0.004, 0.03, dark, verts=6)
    add_uv_sphere("eyeL", (0.025, 0.05, 0.088), (0.008, 0.008, 0.008), eye, 8)
    add_uv_sphere("eyeR", (-0.025, 0.05, 0.088), (0.008, 0.008, 0.008), eye, 8)
    for i, y in enumerate((-0.03, -0.01, 0.01, 0.028)):
        curve_tube(f"legL{i}", [(0.05, y, 0.03), (0.09, y - 0.01, 0.02), (0.12, y - 0.015, 0.008)], 0.005, dark, taper=0.3)
        curve_tube(f"legR{i}", [(-0.05, y, 0.03), (-0.09, y - 0.01, 0.02), (-0.12, y - 0.015, 0.008)], 0.005, dark, taper=0.3)
    export("crab.glb")


if __name__ == "__main__":
    fisher()
    kayak()
    for v in range(3):
        mangrove(v)
    fish("jack.glb", 0.40, 0.13, (0.58, 0.16, 0.06), "jack")
    fish("barra.glb", 0.62, 0.13, (0.62, 0.60, 0.46), "barra")
    fish("bream.glb", 0.24, 0.1, (0.72, 0.68, 0.5), "bream")
    fish("minnow.glb", 0.09, 0.03, (0.62, 0.68, 0.7), "minnow")
    fish("flathead.glb", 0.34, 0.09, (0.5, 0.4, 0.24), "flathead")
    jetty()
    rod()
    rocks()
    crab()
    print("done")
