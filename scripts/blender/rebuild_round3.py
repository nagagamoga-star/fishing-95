"""Round-three heroes: a clothed MakeHuman fisher, readable estuary fish, and leafier mangroves."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import build_saltwake as sw
import rebuild_round2 as r2

OUT = sw.OUT
BASE = os.environ.get("MAKEHUMAN_BASE", "/tmp/saltwake-src/base.obj")
LEAF_TEX = os.path.join(os.path.dirname(OUT), "tex", "mangrove_leaf.png")


def mat(name, color, rough=0.55, metal=0.0):
    return sw.mat(name, color, rough, metal)


def duplicate(obj, name):
    dup = obj.copy()
    dup.data = obj.data.copy()
    dup.name = name
    bpy.context.collection.objects.link(dup)
    return dup


def delete_faces(obj, keep):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    doomed = [f for f in bm.faces if not keep(f.calc_center_median())]
    if doomed:
        bmesh.ops.delete(bm, geom=doomed, context="FACES")
    loose = [v for v in bm.verts if not v.link_faces]
    if loose:
        bmesh.ops.delete(bm, geom=loose, context="VERTS")
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def solidify(obj, thickness):
    mod = obj.modifiers.new("solid", "SOLIDIFY")
    mod.thickness = thickness
    mod.offset = 1.0
    sw.apply_mods(obj)
    return sw.smooth(obj)


def inflate(obj, amount):
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    bm.normal_update()
    for v in bm.verts:
        v.co += v.normal * amount
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def relax(obj, iterations=6, strength=0.4):
    """Smooth only the cut hem so the garment edge is a curve, not a torn stair-step."""
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    for _ in range(iterations):
        offsets = {}
        for v in bm.verts:
            if not v.is_boundary:
                continue
            nbrs = [e.other_vert(v) for e in v.link_edges if e.is_boundary]
            if len(nbrs) < 2:
                continue
            acc = nbrs[0].co + nbrs[1].co
            offsets[v] = ((acc * 0.5) - v.co) * strength
        for v, delta in offsets.items():
            v.co += delta
    bm.to_mesh(obj.data)
    bm.free()
    obj.data.update()
    return obj


def world_center(obj):
    corners = [obj.matrix_world @ Vector(c) for c in obj.bound_box]
    acc = Vector((0, 0, 0))
    for c in corners:
        acc += c
    return acc / 8.0


def import_human():
    bpy.ops.wm.obj_import(filepath=BASE, use_split_objects=True, use_split_groups=True)
    meshes = [o for o in bpy.data.objects if o.type == "MESH"]
    joints = {}
    body = None
    eyes = []
    teeth = []
    for o in meshes:
        name = o.name
        if name == "body" or name.startswith("body"):
            body = o
        elif name.startswith("joint-"):
            joints[name] = world_center(o)
        elif name in ("helper-l-eye", "helper-r-eye"):
            eyes.append(o)
        elif name in ("helper-upper-teeth", "helper-lower-teeth"):
            teeth.append(o)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o not in (body, *eyes, *teeth) and not o.name.startswith("joint-"):
            bpy.data.objects.remove(o, do_unlink=True)
    for o in [body, *eyes, *teeth]:
        o.scale = (0.1, 0.1, 0.1)
    bpy.context.view_layer.update()
    minz = min((o.matrix_world @ Vector(c)).z for o in (body, *eyes, *teeth) for c in o.bound_box)
    for o in (body, *eyes, *teeth):
        o.location.z -= minz
    # Joint helpers were measured before the body drop; shift them too.
    for key in list(joints):
        joints[key] = joints[key] * 0.1
        joints[key].z -= minz
    bpy.ops.object.select_all(action="DESELECT")
    for o in (body, *eyes, *teeth):
        o.select_set(True)
    bpy.context.view_layer.objects.active = body
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in list(bpy.data.objects):
        if o.type == "MESH" and o.name.startswith("joint-"):
            bpy.data.objects.remove(o, do_unlink=True)
    return body, eyes, teeth, joints


def garment(body, name, material, keep, thickness, grow):
    piece = duplicate(body, name)
    delete_faces(piece, keep)
    relax(piece)
    inflate(piece, grow)
    sw.assign(piece, material)
    solidify(piece, thickness)
    relax(piece, iterations=14, strength=0.42)
    return piece


def build_fisher():
    sw.reset()
    skin = mat("skin", (0.55, 0.36, 0.26), 0.48)
    shirt = mat("shirt", (0.22, 0.40, 0.46), 0.72)
    shorts = mat("shorts", (0.38, 0.32, 0.22), 0.78)
    shoe = mat("shoe", (0.12, 0.09, 0.07), 0.55)
    hat = mat("hat", (0.62, 0.48, 0.26), 0.82)
    vest = mat("vest", (0.28, 0.34, 0.18), 0.64)
    hair = mat("hair", (0.08, 0.05, 0.03), 0.7)
    eye_m = mat("eye", (0.12, 0.08, 0.05), 0.18)
    tooth = mat("tooth", (0.90, 0.88, 0.82), 0.22)
    bag = mat("bag", (0.24, 0.16, 0.09), 0.7)

    body, eyes, teeth, joints = import_human()
    sw.assign(body, skin)
    sw.smooth(body)
    for eye in eyes:
        sw.assign(eye, eye_m)
        sw.smooth(eye)
    for t in teeth:
        sw.assign(t, tooth)

    def shirt_keep(c):
        torso = 0.92 < c.z < 1.42 and abs(c.x) < 0.20
        sleeve = abs(c.x) > 0.15 and 1.14 < c.z < 1.42 and abs(c.y) < 0.12
        return torso or sleeve

    def shorts_keep(c):
        return 0.60 < c.z < 1.02 and abs(c.x) < 0.195 and c.y < 0.15

    def shoe_keep(c):
        return c.z < 0.078

    def vest_keep(c):
        # Open fishing vest over the shirt. Keep it off the arms so the shoulder seam stays clean.
        chest = 1.06 < c.z < 1.44 and abs(c.x) < 0.168
        armhole = abs(c.x) > 0.13 and c.z > 1.32
        return chest and not armhole

    shirt_obj = garment(body, "shirtmesh", shirt, shirt_keep, 0.012, 0.008)
    shorts_obj = garment(body, "shortmesh", shorts, shorts_keep, 0.010, 0.007)
    shoe_l = garment(body, "shoeL", shoe, lambda c: shoe_keep(c) and c.x > 0.01, 0.012, 0.006)
    shoe_r = garment(body, "shoeR", shoe, lambda c: shoe_keep(c) and c.x < -0.01, 0.012, 0.006)
    vest_obj = garment(body, "vestmesh", vest, vest_keep, 0.010, 0.016)

    head = joints.get("joint-head", Vector((0, 0, 1.58)))
    sw.add_uv_sphere("hairmesh", (head.x, head.y + 0.01, head.z + 0.04), (0.078, 0.086, 0.055), hair, 16)
    brim = sw.add_cyl("hatbrim", (head.x, head.y - 0.01, head.z + 0.07), 0.145, 0.012, hat, verts=28)
    crown = sw.add_uv_sphere("hatcrown", (head.x, head.y, head.z + 0.11), (0.082, 0.088, 0.048), hat, 18)
    band = sw.add_cyl("hatband", (head.x, head.y, head.z + 0.085), 0.086, 0.016, vest, verts=20)
    bag_obj = sw.add_cube("bag", (0.16, 0.02, 1.02), (0.045, 0.03, 0.065), bag)
    strap = sw.add_cyl("strap", (0.08, 0.0, 1.24), 0.008, 0.42, bag, rot=(0.4, 0.15, 0.2), verts=8)

    # Armature from MakeHuman joint markers, simplified to the bones the clips use.
    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.active_object
    arm.name = "FisherRig"
    eb = arm.data.edit_bones
    root = eb[0]
    pelvis = joints.get("joint-pelvis", Vector((0, 0, 0.92)))
    root.name = "hips"
    root.head = pelvis
    root.tail = pelvis + Vector((0, 0, 0.10))

    def bone(name, parent, head, tail):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        b.parent = eb[parent]
        return b

    spine = joints.get("joint-spine-2", pelvis + Vector((0, 0, 0.18)))
    chest = joints.get("joint-spine-4", pelvis + Vector((0, 0, 0.36)))
    neck = joints.get("joint-neck", chest + Vector((0, 0, 0.10)))
    bone("spine", "hips", root.tail, spine)
    bone("chest", "spine", spine, chest)
    bone("neck", "chest", chest, neck)
    bone("head", "neck", neck, joints.get("joint-head-2", neck + Vector((0, 0, 0.16))))
    for side, tag in (("L", "l"), ("R", "r")):
        hip = joints.get(f"joint-{tag}-upper-leg", Vector((0.09 if side == "L" else -0.09, 0, 0.88)))
        knee = joints.get(f"joint-{tag}-knee", hip + Vector((0, 0, -0.40)))
        ankle = joints.get(f"joint-{tag}-ankle", knee + Vector((0, 0, -0.40)))
        toe = joints.get(f"joint-{tag}-foot-2", ankle + Vector((0, -0.12, -0.04)))
        bone(f"thigh.{side}", "hips", hip, knee)
        bone(f"shin.{side}", f"thigh.{side}", knee, ankle)
        bone(f"foot.{side}", f"shin.{side}", ankle, toe)
        shoulder = joints.get(f"joint-{tag}-shoulder", chest + Vector((0.16 if side == "L" else -0.16, 0, 0)))
        elbow = joints.get(f"joint-{tag}-elbow", shoulder + Vector((0.12 if side == "L" else -0.12, 0, -0.22)))
        wrist = joints.get(f"joint-{tag}-hand", elbow + Vector((0.04 if side == "L" else -0.04, -0.02, -0.22)))
        hand = joints.get(f"joint-{tag}-hand-3", wrist + Vector((0, -0.04, -0.06)))
        bone(f"upper.{side}", "chest", shoulder, elbow)
        bone(f"fore.{side}", f"upper.{side}", elbow, wrist)
        bone(f"hand.{side}", f"fore.{side}", wrist, hand)
    bpy.ops.object.mode_set(mode="OBJECT")

    parts = [body, shirt_obj, shorts_obj, shoe_l, shoe_r, vest_obj, brim, crown, band, bag_obj, strap]
    parts += eyes + teeth
    hair_obj = bpy.data.objects.get("hairmesh")
    if hair_obj:
        parts.append(hair_obj)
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

    def arms_down(frame, swing=0.0, hold=True):
        # MakeHuman rest is a T-pose. Every clip keys both arms on every frame
        # so a missing key cannot interpolate back to the rest pose.
        # Hold pose keeps the right hand at the rod grip and the left hand near the reel.
        if hold:
            # Left hand comes across to the reel. Right hand stays on the grip.
            key_rot(frame, "upper.L", (-0.62 + swing * 0.12, 0.42, 0.48))
            key_rot(frame, "upper.R", (-0.72 - swing * 0.08, -0.08, -0.28))
            key_rot(frame, "fore.L", (-1.18, 0.18, 0.06))
            key_rot(frame, "fore.R", (-0.72, 0.0, 0.0))
            key_rot(frame, "hand.L", (0.12, 0.08, 0.0))
            key_rot(frame, "hand.R", (0.18, 0.12, 0.0))
        else:
            key_rot(frame, "upper.L", (0.08 + swing, 0.05, 1.22))
            key_rot(frame, "upper.R", (0.10 - swing, -0.04, -1.18))
            key_rot(frame, "fore.L", (0.22, 0.0, 0.08))
            key_rot(frame, "fore.R", (0.18, 0.0, -0.06))
            key_rot(frame, "hand.L", (0.04, 0.0, 0.0))
            key_rot(frame, "hand.R", (0.12, 0.0, 0.0))

    def plant_feet(frame):
        key_rot(frame, "thigh.L", (0.04, 0.0, 0.02))
        key_rot(frame, "thigh.R", (0.02, 0.0, -0.02))
        key_rot(frame, "shin.L", (0.05, 0.0, 0.0))
        key_rot(frame, "shin.R", (0.05, 0.0, 0.0))
        key_rot(frame, "foot.L", (0.0, 0.0, 0.0))
        key_rot(frame, "foot.R", (0.0, 0.0, 0.0))

    idle = bpy.data.actions.new("idle")
    arm.animation_data.action = idle
    for f, breath in ((1, 0.0), (16, 0.045), (32, 0.0), (48, -0.02)):
        key_rot(f, "spine", (breath, 0.02 if f == 16 else 0, 0))
        key_rot(f, "chest", (breath * 0.4, 0, 0))
        key_rot(f, "head", (0.02 if f == 32 else 0, 0.05 if f == 16 else -0.03 if f == 48 else 0, 0))
        arms_down(f, 0.03 if f == 16 else 0.0, hold=True)
        plant_feet(f)
        key_rot(f, "thigh.L", (0.05, 0.0, 0.03))
        key_rot(f, "thigh.R", (0.03, 0.0, -0.03))
    idle.use_fake_user = True

    walk = bpy.data.actions.new("walk")
    arm.animation_data.action = walk
    for f, s in ((1, 1), (8, 0), (16, -1), (24, 0), (32, 1)):
        stride = 0.55 * s
        key_rot(f, "thigh.L", (stride, 0, 0.02))
        key_rot(f, "thigh.R", (-stride, 0, -0.02))
        key_rot(f, "shin.L", (0.48 if s < 0 else 0.08 if s == 0 else 0.04, 0, 0))
        key_rot(f, "shin.R", (0.48 if s > 0 else 0.08 if s == 0 else 0.04, 0, 0))
        key_rot(f, "foot.L", (-0.16 if s > 0 else 0.12, 0, 0))
        key_rot(f, "foot.R", (-0.16 if s < 0 else 0.12, 0, 0))
        arms_down(f, 0.16 * s, hold=True)
        key_rot(f, "spine", (0.06, 0.05 * s, 0))
        key_rot(f, "chest", (0.02, 0.03 * s, 0))
        key_rot(f, "head", (0.0, -0.04 * s, 0))
    walk.use_fake_user = True

    cast = bpy.data.actions.new("cast")
    arm.animation_data.action = cast
    for f in (1, 6, 12, 18, 24):
        arms_down(f, 0.0, hold=True)
        plant_feet(f)
        key_rot(f, "spine", (0.0, 0.0, 0.0))
    # Load: rod arm rises behind the shoulder.
    key_rot(6, "upper.R", (-1.85, 0.22, -0.12))
    key_rot(6, "fore.R", (-0.28, 0.0, 0.0))
    key_rot(6, "hand.R", (-0.12, 0.08, 0.0))
    key_rot(6, "upper.L", (-1.05, 0.28, 0.42))
    key_rot(6, "fore.L", (-0.55, 0.08, 0.0))
    key_rot(6, "spine", (-0.12, 0.16, 0.0))
    key_rot(6, "chest", (-0.06, 0.08, 0.0))
    # Release: arm sweeps forward and down.
    key_rot(12, "upper.R", (-0.08, -0.12, -0.48))
    key_rot(12, "fore.R", (-0.42, 0.0, 0.0))
    key_rot(12, "hand.R", (0.16, 0.06, 0.0))
    key_rot(12, "upper.L", (-0.22, 0.20, 0.70))
    key_rot(12, "fore.L", (-0.88, 0.06, 0.0))
    key_rot(12, "spine", (0.10, -0.08, 0.0))
    key_rot(18, "upper.R", (-0.55, -0.06, -0.32))
    key_rot(18, "fore.R", (-0.68, 0.0, 0.0))
    key_rot(18, "spine", (0.04, 0.0, 0.0))
    cast.use_fake_user = True

    reel = bpy.data.actions.new("reel")
    arm.animation_data.action = reel
    for f, a in ((1, 0.0), (6, 0.55), (12, 1.0), (18, 0.45), (24, 0.0)):
        arms_down(f, 0.0, hold=True)
        plant_feet(f)
        # Right hand stays on the grip. Left hand turns the reel in a circle.
        key_rot(f, "upper.R", (-0.70, -0.08, -0.28))
        key_rot(f, "fore.R", (-0.74, 0.0, 0.0))
        key_rot(f, "hand.R", (0.18, 0.12, 0.0))
        key_rot(f, "upper.L", (-0.58, 0.38 + a * 0.08, 0.42))
        key_rot(f, "fore.L", (-1.22 + a * 0.28, 0.22, 0.10))
        key_rot(f, "hand.L", (0.08 + a * 0.55, 0.10, 0.12 * a))
        key_rot(f, "spine", (0.06, 0.05, 0.0))
    reel.use_fake_user = True

    twitch = bpy.data.actions.new("twitch")
    arm.animation_data.action = twitch
    for f in (1, 3, 6, 10):
        arms_down(f, 0.0, hold=True)
        plant_feet(f)
    key_rot(3, "fore.R", (-0.38, 0.0, 0.0))
    key_rot(3, "upper.R", (-1.05, -0.10, -0.22))
    key_rot(3, "hand.R", (-0.18, 0.22, 0.0))
    key_rot(3, "upper.L", (-0.78, 0.36, 0.44))
    key_rot(3, "fore.L", (-1.05, 0.12, 0.08))
    key_rot(3, "spine", (-0.04, 0.06, 0.0))
    key_rot(6, "upper.R", (-0.48, -0.04, -0.34))
    key_rot(6, "fore.R", (-0.82, 0.0, 0.0))
    key_rot(6, "hand.R", (0.10, 0.10, 0.0))
    twitch.use_fake_user = True

    talk = bpy.data.actions.new("talk")
    arm.animation_data.action = talk
    for f, nod in ((1, 0.0), (8, 0.12), (16, -0.04), (24, 0.0)):
        arms_down(f, 0.0, hold=True)
        plant_feet(f)
        key_rot(f, "head", (nod, 0.22 if f == 8 else -0.08 if f == 16 else 0, 0.04 if f == 8 else 0))
        key_rot(f, "chest", (0.0, 0.08 if f == 8 else 0, 0))
    key_rot(8, "upper.L", (-0.18, 0.28, 0.92))
    key_rot(8, "fore.L", (-0.42, 0.08, 0.04))
    key_rot(8, "hand.L", (0.16, 0.0, 0.0))
    key_rot(16, "upper.L", (-0.40, 0.34, 0.62))
    key_rot(16, "fore.L", (-0.95, 0.10, 0.06))
    talk.use_fake_user = True

    def sit_legs(frame):
        # Thighs forward and knees bent so the feet stay inside the cockpit,
        # near the foot braces, instead of reaching past the coaming.
        key_rot(frame, "thigh.L", (-1.78, 0.05, 0.10))
        key_rot(frame, "thigh.R", (-1.78, -0.05, -0.10))
        key_rot(frame, "shin.L", (1.12, 0, 0))
        key_rot(frame, "shin.R", (1.12, 0, 0))
        key_rot(frame, "foot.L", (-0.18, 0, 0))
        key_rot(frame, "foot.R", (-0.18, 0, 0))
        key_rot(frame, "spine", (0.10, 0, 0))
        key_rot(frame, "head", (0.04, 0, 0))

    def paddle_arms(frame, swing=0.0):
        # Both hands come forward onto the paddle shaft.
        key_rot(frame, "upper.L", (-0.95 + swing, 0.22, 0.55))
        key_rot(frame, "upper.R", (-0.95 - swing, -0.22, -0.55))
        key_rot(frame, "fore.L", (-0.85, 0.08, 0.04))
        key_rot(frame, "fore.R", (-0.85, -0.08, -0.04))
        key_rot(frame, "hand.L", (0.10, 0.06, 0.0))
        key_rot(frame, "hand.R", (0.10, -0.06, 0.0))

    kayak_enter = bpy.data.actions.new("kayak_enter")
    arm.animation_data.action = kayak_enter
    # Start already stepping down so the first kayak frame is not a standing pose
    # sunk through the hull. Sit by frame 8 and hold the seated paddle pose.
    key_rot(1, "thigh.L", (-0.42, 0.02, 0.06))
    key_rot(1, "thigh.R", (-0.18, -0.02, -0.06))
    key_rot(1, "shin.L", (0.62, 0, 0))
    key_rot(1, "shin.R", (0.28, 0, 0))
    key_rot(1, "foot.L", (-0.12, 0, 0))
    key_rot(1, "foot.R", (-0.06, 0, 0))
    key_rot(1, "spine", (0.14, 0.04, 0))
    key_rot(1, "head", (0.04, 0, 0))
    key_rot(1, "upper.L", (-0.42, 0.18, 0.78))
    key_rot(1, "upper.R", (-0.42, -0.18, -0.78))
    key_rot(1, "fore.L", (-0.48, 0, 0.06))
    key_rot(1, "fore.R", (-0.48, 0, -0.06))
    key_rot(1, "hand.L", (0.08, 0, 0))
    key_rot(1, "hand.R", (0.08, 0, 0))
    sit_legs(8)
    paddle_arms(8)
    sit_legs(16)
    paddle_arms(16)
    kayak_enter.use_fake_user = True

    kayak_act = bpy.data.actions.new("kayak")
    arm.animation_data.action = kayak_act
    for f, s in ((1, 1), (10, -1), (20, 1)):
        sit_legs(f)
        paddle_arms(f, 0.22 * s)
        key_rot(f, "spine", (0.12, 0.05 * s, 0))
    kayak_act.use_fake_user = True

    arm.animation_data.action = idle
    bpy.context.scene.frame_set(1)
    bpy.ops.object.mode_set(mode="OBJECT")
    sw.export("fisher.glb")


def fish_color(kind, co, length):
    t = (co.y + length * 0.5) / length
    up = co.z
    side = abs(co.x)
    if kind == "jack":
        back = (0.22, 0.05, 0.02)
        flank = (0.62, 0.16, 0.06)
        belly = (0.72, 0.38, 0.18)
        col = flank
        if up > 0.02:
            k = min(1.0, (up - 0.02) / 0.07)
            col = tuple(flank[i] * (1 - k) + back[i] * k for i in range(3))
        if up < -0.01:
            k = min(1.0, (-up) / 0.05)
            col = tuple(col[i] * (1 - k) + belly[i] * k for i in range(3))
        # Dark band through the eye, the mark that reads as a mangrove jack.
        if 0.68 < t < 0.96:
            band = max(0.0, 1.0 - abs(t - 0.82) / 0.07)
            band *= 0.55 + 0.45 * min(1.0, side / 0.005)
            band *= 1.0 - min(1.0, abs(up - 0.01) / 0.08) * 0.2
            col = tuple(col[i] * (1 - band * 0.92) + 0.015 * band for i in range(3))
        # Fine scale rows, not a checker.
        scale = 0.045 * math.sin(co.y * 92.0) * math.sin(co.z * 78.0 + co.x * 20.0)
        mottle = 0.025 * math.sin(co.y * 28.0 + co.z * 9.0) * math.sin(co.z * 18.0)
        return tuple(max(0.02, min(1.0, c + mottle + scale)) for c in col)
    return r2.fish_color(kind, co, length)


def build_fish(kind):
    sw.reset()
    length = r2.LENGTHS[kind]
    body_m = mat("body", (0.7, 0.3, 0.12), 0.26)
    fin_cols = {
        "jack": (0.55, 0.10, 0.04),
        "barra": (0.55, 0.54, 0.40),
        "bream": (0.64, 0.56, 0.30),
        "minnow": (0.50, 0.58, 0.54),
        "flathead": (0.42, 0.34, 0.18),
    }
    fin_m = mat("fin", fin_cols[kind], 0.34)
    eye = mat("eye", (0.02, 0.015, 0.01), 0.08)
    iris = mat("iris", (0.62, 0.38, 0.08) if kind == "jack" else (0.62, 0.52, 0.16), 0.16)
    white = mat("white", (0.92, 0.90, 0.84), 0.18)
    tooth = mat("tooth", (0.95, 0.93, 0.86), 0.14)
    mouth = mat("mouth", (0.28, 0.08, 0.05), 0.38)
    section = r2.SECTIONS[kind]
    stations = []
    rings = 56
    for i in range(rings):
        t = i / (rings - 1)
        y = -length * 0.5 + t * length
        hw, hh, zc = section(t, length)
        stations.append((y, hw, hh, zc))
    body = r2.loft_fish("body", stations, 36, body_m)
    if kind != "jack":
        mod = body.modifiers.new("sub", "SUBSURF")
        mod.levels = 1
        mod.render_levels = 1
        sw.apply_mods(body)
    r2.shade(body)
    r2.paint(body, lambda co: fish_color(kind, co, length))

    _, hh, zc = section(0.08, length)
    if kind == "jack":
        sw.fin("tail", (0, -length * 0.50, 0), [
            (0, 0.012, 0),
            (0.003, -length * 0.10, hh * 0.95),
            (0.003, -length * 0.28, hh * 2.05),
            (0.003, -length * 0.16, hh * 0.08),
            (0.003, -length * 0.28, -hh * 1.95),
            (0.003, -length * 0.10, -hh * 0.85),
        ], fin_m, 0.005)
    elif kind == "barra":
        sw.fin("tail", (0, -length * 0.50, zc), [
            (0, 0.012, 0),
            (0.003, -length * 0.09, hh * 1.2),
            (0.003, -length * 0.18, hh * 0.9),
            (0.003, -length * 0.20, 0),
            (0.003, -length * 0.18, -hh * 0.85),
            (0.003, -length * 0.09, -hh * 1.1),
        ], fin_m, 0.004)
    else:
        sw.fin("tail", (0, -length * 0.48, 0), [
            (0, 0.008, 0),
            (0.002, -length * 0.12, hh * 1.15),
            (0.002, -length * 0.18, 0),
            (0.002, -length * 0.12, -hh * 1.05),
        ], fin_m, 0.003)

    back_t = 0.48
    _, back_h, back_z = section(back_t, length)
    dorsal_y = -length * 0.5 + back_t * length
    if kind == "jack":
        sw.fin("dorsal", (0, dorsal_y, back_z + back_h * 0.72), [
            (0, -length * 0.22, 0),
            (0, -length * 0.18, 0.048),
            (0, -length * 0.13, 0.118),
            (0, -length * 0.08, 0.058),
            (0, -length * 0.03, 0.128),
            (0, 0.02, 0.062),
            (0, length * 0.06, 0.104),
            (0, length * 0.12, 0.050),
            (0, length * 0.18, 0),
        ], fin_m, 0.005)
    elif kind == "barra":
        sw.fin("dorsal", (0, length * 0.02, section(0.55, length)[1] * 0.55), [
            (0, -length * 0.09, 0),
            (0, -length * 0.03, 0.032),
            (0, length * 0.05, 0.038),
            (0, length * 0.09, 0),
        ], fin_m, 0.0025)
        sw.fin("dorsal2", (0, -length * 0.16, section(0.32, length)[1] * 0.5), [
            (0, -length * 0.07, 0),
            (0, -length * 0.01, 0.026),
            (0, length * 0.06, 0.018),
            (0, length * 0.08, 0),
        ], fin_m, 0.0025)
    else:
        sw.fin("dorsal", (0, dorsal_y, back_z + back_h * 0.75), [
            (0, -length * 0.12, 0),
            (0, 0, hh * 0.75),
            (0, length * 0.12, 0),
        ], fin_m, 0.0025)

    pec_t = 0.62
    pec_hw, pec_hh, pec_z = section(pec_t, length)
    pec_y = -length * 0.5 + pec_t * length
    for sign, name in ((1, "pectL"), (-1, "pectR")):
        sw.fin(name, (sign * pec_hw * 0.92, pec_y, pec_z - pec_hh * 0.12), [
            (0, 0, 0),
            (sign * pec_hw * 1.6, -length * 0.02, -pec_hh * 0.12),
            (sign * pec_hw * 0.9, -length * 0.14, -pec_hh * 0.5),
            (0, -length * 0.07, -pec_hh * 0.08),
        ], fin_m, 0.002)
    sw.fin("anal", (0, -length * 0.16, section(0.28, length)[2] - section(0.28, length)[1] * 0.72), [
        (0, 0, 0),
        (0, -length * 0.07, -0.032 if kind == "jack" else -0.018),
        (0, -length * 0.14, 0),
    ], fin_m, 0.002)

    eye_t = 0.80 if kind != "barra" else 0.76
    eye_hw, eye_hh, eye_zc = section(eye_t, length)
    eye_y = -length * 0.5 + eye_t * length
    eye_z = eye_zc + eye_hh * 0.22
    eye_r = 0.014 if kind == "jack" else 0.013 if kind != "minnow" else 0.006
    for sign in (1, -1):
        # Jack eye stays small and set into the head. A large white disc reads as a cartoon.
        white_r = 0.42 if kind == "jack" else 0.78
        iris_r = 0.34 if kind == "jack" else 0.58
        pup_r = 0.18 if kind == "jack" else 0.30
        sw.add_uv_sphere(f"white{sign}", (sign * (eye_hw * 0.96), eye_y, eye_z), (eye_r * 0.18, eye_r * white_r, eye_r * white_r), white, 12)
        sw.add_uv_sphere(f"iris{sign}", (sign * (eye_hw * 0.98 + eye_r * 0.10), eye_y, eye_z), (eye_r * 0.16, eye_r * iris_r, eye_r * iris_r), iris, 12)
        sw.add_uv_sphere(f"pup{sign}", (sign * (eye_hw * 1.00 + eye_r * 0.16), eye_y, eye_z), (eye_r * 0.10, eye_r * pup_r, eye_r * pup_r), eye, 8)
        ghw, ghh, gzc = section(0.66, length)
        gill_m = mat("gill", (0.32, 0.08, 0.04) if kind == "jack" else (0.40, 0.42, 0.38), 0.38)
        sw.add_uv_sphere(
            f"gill{sign}",
            (sign * ghw * 1.01, -length * 0.5 + 0.66 * length, gzc),
            (0.003, length * 0.022, ghh * 0.34),
            gill_m,
            8,
        )

    sn_hw, sn_hh, sn_z = section(0.97, length)
    sw.add_uv_sphere("mouth", (0, length * 0.498, sn_z - sn_hh * 0.28), (sn_hw * 0.62, length * 0.016, sn_hh * 0.14), mouth, 10)
    if kind == "jack":
        # Lower jaw projects past the snout, with two canines at the front of the mouth.
        sw.add_uv_sphere("jaw", (0, length * 0.455, sn_z - sn_hh * 0.42), (sn_hw * 0.85, length * 0.028, sn_hh * 0.22), body_m, 12)
        for sign, name in ((1, "toothL"), (-1, "toothR")):
            bpy.ops.mesh.primitive_cone_add(
                vertices=6,
                radius1=0.0024,
                depth=0.010,
                location=(sign * 0.0035, length * 0.486, sn_z - sn_hh * 0.08),
                rotation=(math.radians(78), 0, 0),
            )
            tooth_obj = bpy.context.active_object
            tooth_obj.name = name
            sw.assign(tooth_obj, tooth)
        # Gill plate edge so the head reads as a jack, not a smooth blob.
        gill_edge = mat("gillrim", (0.42, 0.12, 0.06), 0.4)
        for sign in (1, -1):
            ghw, ghh, gzc = section(0.70, length)
            sw.add_uv_sphere(f"gillrim{sign}", (sign * ghw * 0.98, -length * 0.5 + 0.70 * length, gzc), (0.0025, length * 0.018, ghh * 0.42), gill_edge, 8)
    sw.export(f"{kind}.glb")


def write_leaf_texture():
    os.makedirs(os.path.dirname(LEAF_TEX), exist_ok=True)
    img = bpy.data.images.new("mangrove_leaf", 256, 256, alpha=True)
    px = [0.0] * (256 * 256 * 4)
    for y in range(256):
        for x in range(256):
            u = (x + 0.5) / 256 * 2 - 1
            v = (y + 0.5) / 256 * 2 - 1
            # Pointed oval leaf.
            width = 0.42 * (1.0 - v * v) * (1.0 - 0.15 * v)
            inside = abs(u) < width and -0.92 < v < 0.95
            i = (y * 256 + x) * 4
            if not inside:
                px[i:i + 4] = [0, 0, 0, 0]
                continue
            vein = math.exp(-((u * 18) ** 2)) * 0.18
            edge = max(0.0, abs(u) / max(0.001, width) - 0.72) * 0.35
            g = 0.46 + 0.22 * (0.5 + 0.5 * v) - edge
            px[i] = 0.16 + vein
            px[i + 1] = min(0.78, g + vein)
            px[i + 2] = 0.12
            px[i + 3] = 1.0
    img.pixels = px
    img.filepath_raw = LEAF_TEX
    img.file_format = "PNG"
    img.save()
    return LEAF_TEX


def leaf_material(name, tint):
    m = mat(name, tint, 0.55)
    m.use_nodes = True
    nodes = m.node_tree.nodes
    links = m.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = bpy.data.images.load(LEAF_TEX)
    tex.image.alpha_mode = "STRAIGHT"
    links.new(tex.outputs["Color"], bsdf.inputs["Base Color"])
    if "Alpha" in bsdf.inputs:
        links.new(tex.outputs["Alpha"], bsdf.inputs["Alpha"])
    m.blend_method = "CLIP"
    if hasattr(m, "shadow_method"):
        m.shadow_method = "CLIP"
    m.use_backface_culling = False
    return m


def leaf_card(name, loc, rot, size, material):
    bm = bmesh.new()
    verts = [
        bm.verts.new((-size * 0.42, -size * 0.55, 0)),
        bm.verts.new((size * 0.42, -size * 0.55, 0)),
        bm.verts.new((size * 0.42, size * 0.55, 0)),
        bm.verts.new((-size * 0.42, size * 0.55, 0)),
    ]
    face = bm.faces.new(verts)
    uv = bm.loops.layers.uv.new("UVMap")
    uvs = [(0, 0), (1, 0), (1, 1), (0, 1)]
    for loop, coord in zip(face.loops, uvs):
        loop[uv].uv = coord
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    obj.location = loc
    obj.rotation_euler = rot
    bpy.context.collection.objects.link(obj)
    sw.assign(obj, material)
    return obj


def build_mangrove(variant=0):
    sw.reset()
    if not os.path.exists(LEAF_TEX):
        write_leaf_texture()
    bark = mat("bark", (0.28, 0.16, 0.09), 0.88)
    leaf = leaf_material("leaf", (0.18, 0.42, 0.16))
    leaf2 = leaf_material("leaf2", (0.28, 0.48, 0.16))
    leaf3 = leaf_material("leaf3", (0.14, 0.34, 0.12))
    h = 3.8 + variant * 0.65
    lean = (variant - 1) * 0.14
    trunk = sw.curve_tube(
        "trunk",
        [
            (0.0, 0.0, 0.12),
            (lean * 0.5, 0.05, h * 0.30),
            (-lean * 0.35, -0.04, h * 0.58),
            (lean * 0.2, 0.03, h * 0.86),
        ],
        0.17 + variant * 0.02,
        bark,
        taper=0.42,
    )
    trunk.name = "trunk"
    for i in range(12):
        a = i * (math.tau / 12) + variant * 0.35
        reach = 1.15 + (i % 4) * 0.2 + variant * 0.08
        sw.curve_tube(
            f"root{i}",
            [
                (math.sin(a) * 0.07, math.cos(a) * 0.07, 1.15),
                (math.sin(a) * reach * 0.30, math.cos(a) * reach * 0.30, 0.78),
                (math.sin(a + 0.2) * reach * 0.66, math.cos(a + 0.2) * reach * 0.66, 0.34),
                (math.sin(a) * reach, math.cos(a) * reach, 0.0),
            ],
            0.042,
            bark,
            taper=0.5,
        )
        sw.curve_tube(
            f"fork{i}",
            [
                (math.sin(a) * reach * 0.5, math.cos(a) * reach * 0.5, 0.42),
                (math.sin(a + 0.55) * (reach + 0.22), math.cos(a + 0.4) * (reach + 0.12), 0.0),
            ],
            0.02,
            bark,
            taper=0.4,
        )
    tips = []
    for i in range(10):
        a = i * 0.63 + variant * 0.4
        tip = (
            math.sin(a) * (0.95 + (i % 3) * 0.2),
            math.cos(a) * (0.85 + (i % 2) * 0.18),
            h * (0.70 + (i % 3) * 0.05),
        )
        sw.curve_tube(
            f"branch{i}",
            [(lean * 0.1, 0.0, h * 0.60), (tip[0] * 0.5, tip[1] * 0.5, h * 0.68), tip],
            0.026,
            bark,
            taper=0.45,
        )
        tips.append(tip)
    mats = (leaf, leaf2, leaf3)
    leaf_i = 0
    for tip in tips:
        for k in range(36):
            ang = k * 2.399 + variant
            rad = 0.06 + (k % 6) * 0.055
            loc = (
                tip[0] + math.sin(ang) * rad,
                tip[1] + math.cos(ang) * rad,
                tip[2] + ((k % 5) - 2) * 0.055,
            )
            rot = (0.35 + (k % 5) * 0.22, ang, 0.4 * ((k % 3) - 1))
            leaf_card(f"leaf{leaf_i}", loc, rot, 0.16 + (k % 3) * 0.03, mats[k % 3])
            leaf_i += 1
    for k in range(140):
        ang = k * 2.399
        rad = 0.12 + (k % 8) * 0.08
        loc = (math.sin(ang) * rad, math.cos(ang) * rad * 0.92, h * 0.76 + (k % 6) * 0.05)
        leaf_card(f"leaf{leaf_i}", loc, (0.5, ang, 0.25), 0.15, mats[k % 3])
        leaf_i += 1
    for i in range(48):
        a = i * 0.37 + variant
        rad = 0.42 + (i % 6) * 0.15
        sw.add_cyl(f"peg{i}", (math.sin(a) * rad, math.cos(a) * rad, 0.12), 0.011, 0.24 + (i % 3) * 0.05, bark, verts=5)
    sw.join_prefix("root", "roots")
    sw.join_prefix("fork", "forks")
    sw.join_prefix("branch", "branches")
    sw.join_prefix("peg", "pegs")
    sw.join_prefix("leaf", "leaves")
    sw.export(f"mangrove_{variant}.glb")


def preview(path, cam_loc, look, filepath):
    r2.preview(path, cam_loc, look, filepath)


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    os.makedirs("/tmp/saltwake-r3", exist_ok=True)
    if not only or "fisher" in only:
        build_fisher()
        preview(os.path.join(OUT, "fisher.glb"), (1.7, -2.5, 1.15), (0, 0, 0.95), "/tmp/saltwake-r3/fisher.png")
    if not only or "fish" in only:
        for kind in ("jack", "barra", "bream", "minnow", "flathead"):
            build_fish(kind)
        preview(os.path.join(OUT, "jack.glb"), (0.62, 0.02, 0.06), (0, 0.0, 0.0), "/tmp/saltwake-r3/jack_side.png")
        preview(os.path.join(OUT, "barra.glb"), (0.55, 0.0, 0.08), (0, 0.05, 0.0), "/tmp/saltwake-r3/barra.png")
    if not only or "mangrove" in only:
        write_leaf_texture()
        for v in range(3):
            build_mangrove(v)
        preview(os.path.join(OUT, "mangrove_1.glb"), (3.4, -4.4, 2.3), (0, 0, 1.9), "/tmp/saltwake-r3/mangrove.png")
    print("round3 done")
