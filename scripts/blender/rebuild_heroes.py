"""Rebuild Saltwake hero models so fish, fisher, kayak and mangroves read at play distance."""
import math
import os
import sys

import bmesh
import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(__file__))
import build_saltwake as sw

OUT = sw.OUT


def paint(obj, color_fn):
    mesh = obj.data
    attr = mesh.color_attributes.get("Col") or mesh.color_attributes.new(name="Col", type="FLOAT_COLOR", domain="POINT")
    for i, vert in enumerate(mesh.vertices):
        attr.data[i].color = (*color_fn(vert.co), 1.0)
    mesh.color_attributes.active_color = attr
    mat = obj.data.materials[0]
    mat.use_nodes = True
    nodes = mat.node_tree.nodes
    links = mat.node_tree.links
    bsdf = nodes.get("Principled BSDF")
    attr_node = nodes.new("ShaderNodeVertexColor")
    attr_node.layer_name = "Col"
    links.new(attr_node.outputs["Color"], bsdf.inputs["Base Color"])
    return obj


def subdiv(obj, levels=1):
    mod = obj.modifiers.new("sub", "SUBSURF")
    mod.levels = levels
    mod.render_levels = levels
    sw.apply_mods(obj)
    return sw.smooth(obj)


def uv_smart(obj):
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.02)
    bpy.ops.object.mode_set(mode="OBJECT")
    obj.select_set(False)
    return obj


def jack_profile(t):
    """t=0 tail, t=1 snout. Deep, laterally compressed mangrove jack."""
    if t < 0.10:
        w = 0.045 + t * 0.35
        h = 0.10 + t * 0.7
    elif t < 0.55:
        u = (t - 0.10) / 0.45
        w = 0.08 + 0.07 * math.sin(u * math.pi)
        h = 0.22 + 0.78 * math.sin(u * math.pi * 0.92)
    elif t < 0.78:
        u = (t - 0.55) / 0.23
        w = 0.145 - u * 0.015
        h = 0.92 - u * 0.08
        h += 0.05 * math.sin(u * math.pi)
    else:
        u = (t - 0.78) / 0.22
        w = 0.13 - u * 0.055
        h = 0.84 - u * 0.42
    return max(0.035, w), max(0.07, h)


def barra_profile(t):
    """Long silver barra: slim peduncle, concave forehead, pointed snout."""
    if t < 0.12:
        w = 0.05 + t * 0.55
        h = 0.08 + t * 0.85
    elif t < 0.48:
        u = (t - 0.12) / 0.36
        w = 0.12 + 0.06 * math.sin(u * math.pi)
        h = 0.22 + 0.22 * math.sin(u * math.pi)
    elif t < 0.74:
        u = (t - 0.48) / 0.26
        w = 0.175 - u * 0.01
        h = 0.40 - u * 0.04
        h -= 0.07 * math.sin(u * math.pi)
    else:
        u = (t - 0.74) / 0.26
        w = 0.16 - u * 0.11
        h = 0.34 - u * 0.24
    return max(0.03, w), max(0.05, h)


def bream_profile(t):
    if t < 0.12:
        w, h = 0.10 + t * 1.2, 0.18 + t * 2.4
    elif t < 0.62:
        u = (t - 0.12) / 0.50
        w = 0.24 + 0.10 * math.sin(u * math.pi)
        h = 0.48 + 0.28 * math.sin(u * math.pi)
    else:
        u = (t - 0.62) / 0.38
        w = 0.32 - u * 0.18
        h = 0.70 - u * 0.42
    return max(0.04, w), max(0.07, h)


def minnow_profile(t):
    belly = math.sin(max(0.0, min(1.0, t)) * math.pi) ** 0.7
    return 0.05 + 0.10 * belly, 0.06 + 0.16 * belly


def flat_profile(t):
    belly = math.sin(max(0.0, min(1.0, (t - 0.05) / 0.9)) * math.pi) ** 0.55
    return 0.10 + 0.28 * belly, 0.04 + 0.08 * belly


PROFILES = {
    "jack": jack_profile,
    "barra": barra_profile,
    "bream": bream_profile,
    "minnow": minnow_profile,
    "flathead": flat_profile,
}


def fish_color(kind, co, length, girth):
    t = (co.y + length) / (length * 2.05)
    side = abs(co.x) / max(0.001, girth)
    up = co.z / max(0.001, girth)
    if kind == "jack":
        back = (0.42, 0.12, 0.05)
        flank = (0.78, 0.28, 0.10)
        belly = (0.90, 0.58, 0.34)
        col = flank
        if up > 0.15:
            col = tuple(flank[i] * (1 - min(1, (up - 0.15) / 0.7)) + back[i] * min(1, (up - 0.15) / 0.7) for i in range(3))
        if up < -0.05:
            k = min(1, (-up - 0.05) / 0.45)
            col = tuple(col[i] * (1 - k) + belly[i] * k for i in range(3))
        # Dark band through the eye and onto the gill plate.
        if 0.58 < t < 0.90 and -0.22 < up < 0.55:
            band = 1.0 - abs((t - 0.74) / 0.16)
            band = max(0.0, band) * min(1.0, 0.55 + side)
            col = tuple(col[i] * (1 - band * 0.92) + 0.025 * band for i in range(3))
        # Scale shimmer
        shimmer = 0.04 * math.sin(co.y * 48.0) * math.sin(co.z * 40.0)
        return tuple(max(0.02, min(1.0, c + shimmer)) for c in col)
    if kind == "barra":
        back = (0.28, 0.36, 0.32)
        flank = (0.72, 0.76, 0.70)
        belly = (0.90, 0.90, 0.84)
        col = flank
        if up > 0.08:
            k = min(1, (up - 0.08) / 0.55)
            col = tuple(flank[i] * (1 - k) + back[i] * k for i in range(3))
        if up < -0.02:
            k = min(1, (-up) / 0.4)
            col = tuple(col[i] * (1 - k) + belly[i] * k for i in range(3))
        # Lateral stripe and faint bars.
        if abs(up) < 0.08 and side > 0.45:
            col = tuple(c * 0.55 for c in col)
        bar = abs(math.sin(co.y * 9.5))
        if bar > 0.82 and side > 0.4 and up > -0.1:
            col = tuple(c * 0.78 for c in col)
        shimmer = 0.05 * math.sin(co.y * 36.0) * math.cos(co.z * 32.0)
        return tuple(max(0.04, min(1.0, c + shimmer)) for c in col)
    if kind == "flathead":
        base = (0.42, 0.34, 0.18)
        mottling = 0.08 * math.sin(co.x * 28 + co.y * 17)
        return tuple(max(0.05, min(0.8, c + mottling)) for c in base)
    if kind == "minnow":
        back = (0.22, 0.32, 0.28)
        flank = (0.62, 0.70, 0.66)
        col = back if up > 0.05 else flank
        return col
    # bream
    back = (0.38, 0.36, 0.22)
    flank = (0.70, 0.66, 0.42)
    belly = (0.84, 0.80, 0.62)
    col = flank if up > -0.05 else belly
    if up > 0.2:
        col = back
    return col


def build_fish(filename, length, girth, kind):
    sw.reset()
    body_m = sw.mat("body", (0.6, 0.3, 0.15), 0.28)
    fin_cols = {
        "jack": (0.55, 0.16, 0.08),
        "barra": (0.55, 0.52, 0.40),
        "bream": (0.62, 0.56, 0.32),
        "minnow": (0.45, 0.55, 0.52),
        "flathead": (0.40, 0.32, 0.18),
    }
    fin_m = sw.mat("fin", fin_cols[kind], 0.38)
    eye = sw.mat("eye", (0.02, 0.018, 0.015), 0.12)
    iris = sw.mat("iris", (0.42, 0.28, 0.08) if kind == "jack" else (0.55, 0.48, 0.18), 0.22)
    tooth = sw.mat("tooth", (0.93, 0.91, 0.84), 0.18)
    mouth = sw.mat("mouth", (0.18, 0.06, 0.05), 0.45)
    profile = PROFILES[kind]
    stations = []
    rings = 36
    for i in range(rings):
        t = i / (rings - 1)
        y = -length + t * length * 2.02
        w, h = profile(t)
        stations.append((y, girth * w, girth * h, 0.0))
    body = sw.loft("body", stations, 28, body_m)
    subdiv(body, 1)

    # Shape the head: jack has a heavy jaw, barra a pointed snout.
    for v in body.data.vertices:
        t = (v.co.y + length) / (length * 2.02)
        if kind == "barra" and t > 0.72 and v.co.z > girth * 0.08:
            v.co.z -= girth * 0.04 * ((t - 0.72) / 0.28)
        if kind == "flathead":
            v.co.z *= 0.72
            if t > 0.55:
                v.co.x *= 1.15
    body.data.update()
    paint(body, lambda co: fish_color(kind, co, length, girth))

    # Tail
    if kind == "barra":
        sw.fin("tail", (0, -length * 0.98, 0), [
            (0, 0.01, 0),
            (0.003, -length * 0.10, girth * 0.28),
            (0.003, -length * 0.28, girth * 0.38),
            (0.003, -length * 0.34, 0),
            (0.003, -length * 0.28, -girth * 0.34),
            (0.003, -length * 0.10, -girth * 0.24),
        ], fin_m, 0.005)
    elif kind == "jack":
        sw.fin("tail", (0, -length * 0.98, 0), [
            (0, 0.01, 0),
            (0.004, -length * 0.12, girth * 0.28),
            (0.004, -length * 0.46, girth * 0.72),
            (0.004, -length * 0.30, girth * 0.12),
            (0.004, -length * 0.46, -girth * 0.66),
            (0.004, -length * 0.12, -girth * 0.22),
        ], fin_m, 0.006)
    else:
        sw.fin("tail", (0, -length * 0.96, 0), [
            (0, 0.01, 0),
            (0.003, -length * 0.12, girth * 0.22),
            (0.003, -length * 0.28, girth * 0.18),
            (0.003, -length * 0.22, 0),
            (0.003, -length * 0.28, -girth * 0.16),
            (0.003, -length * 0.12, -girth * 0.18),
        ], fin_m, 0.004)

    dorsal_h = girth * (0.95 if kind == "jack" else 0.62 if kind == "barra" else 0.38)
    sw.fin("dorsal", (0, length * 0.02, girth * (0.88 if kind != "flathead" else 0.18)), [
        (0, -length * 0.28, 0),
        (0, -length * 0.12, dorsal_h * 0.75),
        (0, length * 0.04, dorsal_h),
        (0, length * 0.20, dorsal_h * 0.42),
        (0, length * 0.24, 0),
    ], fin_m, 0.005)
    if kind == "barra":
        sw.fin("dorsal2", (0, -length * 0.28, girth * 0.42), [
            (0, -length * 0.12, 0),
            (0, -length * 0.04, girth * 0.28),
            (0, length * 0.08, girth * 0.22),
            (0, length * 0.10, 0),
        ], fin_m, 0.004)
    sw.fin("pectL", (girth * 0.28, length * 0.28, -girth * 0.02), [
        (0, 0, 0),
        (girth * 0.42, length * 0.02, -girth * 0.04),
        (girth * 0.28, -length * 0.16, -girth * 0.16),
        (0, -length * 0.06, -girth * 0.02),
    ], fin_m, 0.003)
    sw.fin("pectR", (-girth * 0.28, length * 0.28, -girth * 0.02), [
        (0, 0, 0),
        (-girth * 0.42, length * 0.02, -girth * 0.04),
        (-girth * 0.28, -length * 0.16, -girth * 0.16),
        (0, -length * 0.06, -girth * 0.02),
    ], fin_m, 0.003)
    sw.fin("anal", (0, -length * 0.28, -girth * 0.42), [
        (0, 0, 0),
        (0, -length * 0.10, -girth * 0.22),
        (0, -length * 0.20, 0),
    ], fin_m, 0.003)
    sw.fin("pelvicL", (girth * 0.08, length * 0.08, -girth * 0.38), [
        (0, 0, 0),
        (girth * 0.08, -length * 0.04, -girth * 0.16),
        (0, -length * 0.10, -girth * 0.04),
    ], fin_m, 0.002)
    sw.fin("pelvicR", (-girth * 0.08, length * 0.08, -girth * 0.38), [
        (0, 0, 0),
        (-girth * 0.08, -length * 0.04, -girth * 0.16),
        (0, -length * 0.10, -girth * 0.04),
    ], fin_m, 0.002)

    eye_y = length * (0.70 if kind != "barra" else 0.66)
    eye_z = girth * (0.16 if kind != "flathead" else 0.06)
    # Sit the eye on the outside of the head so it reads from the bank.
    head_t = (eye_y + length) / (length * 2.02)
    hw, hh = profile(max(0.0, min(1.0, head_t)))
    eye_x = girth * hw * 0.92
    eye_r = girth * (0.11 if kind == "jack" else 0.09)
    for side, sign in (("L", 1), ("R", -1)):
        sw.add_uv_sphere(f"eye{side}", (sign * eye_x, eye_y, eye_z), (eye_r * 0.38, eye_r, eye_r), iris, 14)
        sw.add_uv_sphere(f"pup{side}", (sign * (eye_x + eye_r * 0.22), eye_y + eye_r * 0.08, eye_z), (eye_r * 0.16, eye_r * 0.42, eye_r * 0.42), eye, 10)
        sw.add_uv_sphere(f"gill{side}", (sign * girth * hw * 0.85, length * 0.42, 0.0), (0.006, length * 0.045, girth * 0.16), fin_m, 8)

    # Mouth
    sw.add_uv_sphere("mouth", (0, length * 0.98, -girth * 0.04), (girth * 0.14, length * 0.04, girth * 0.045), mouth, 10)
    if kind == "jack":
        band = sw.mat("band", (0.05, 0.03, 0.025), 0.4)
        for side, sign in (("L", 1), ("R", -1)):
            sw.add_uv_sphere(f"eyeband{side}", (sign * eye_x * 0.72, eye_y - length * 0.02, eye_z), (0.008, length * 0.07, girth * 0.10), band, 10)
        for sign, name in ((1, "toothL"), (-1, "toothR")):
            bpy.ops.mesh.primitive_cone_add(
                vertices=6, radius1=girth * 0.038, depth=girth * 0.34,
                location=(sign * girth * 0.05, length * 1.06, -girth * 0.01),
                rotation=(math.radians(82), 0, 0),
            )
            tooth_obj = bpy.context.active_object
            tooth_obj.name = name
            sw.assign(tooth_obj, tooth)
        sw.add_uv_sphere("jaw", (0, length * 0.92, -girth * 0.12), (girth * 0.16, length * 0.05, girth * 0.04), body_m, 10)
    if kind == "barra":
        stripe = sw.mat("stripe", (0.22, 0.24, 0.18), 0.4)
        for side, sign in (("L", 1), ("R", -1)):
            sw.add_uv_sphere(f"lat{side}", (sign * girth * 0.20, 0.0, girth * 0.02), (0.008, length * 0.62, 0.012), stripe, 8)
    sw.export(filename)


def loft_z(name, stations, segs, material, cap_bottom=True, cap_top=False):
    """stations: (z, rx, ry). Character stands on Blender Z, facing -Y."""
    bm = bmesh.new()
    rings = []
    for z, rx, ry in stations:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            ring.append(bm.verts.new((math.cos(a) * rx, math.sin(a) * ry, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            bm.faces.new((rings[i][s], rings[i][(s + 1) % segs], rings[i + 1][(s + 1) % segs], rings[i + 1][s]))
    if cap_bottom:
        bm.faces.new(list(reversed(rings[0])))
    if cap_top:
        bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return sw.smooth(sw.link_mesh(name, bm, material))


def add_hand(prefix, loc, sign, skin):
    parts = []
    palm = sw.add_uv_sphere(f"{prefix}palm", loc, (0.028, 0.018, 0.036), skin, 10)
    parts.append(palm)
    for i, dx in enumerate((-0.016, -0.005, 0.006, 0.016)):
        finger = sw.add_cyl(
            f"{prefix}f{i}",
            (loc[0] + dx * sign, loc[1] - 0.012, loc[2] - 0.038),
            0.0065,
            0.034,
            skin,
            verts=6,
        )
        parts.append(finger)
    thumb = sw.add_cyl(
        f"{prefix}thumb",
        (loc[0] + 0.026 * sign, loc[1] - 0.004, loc[2] - 0.006),
        0.007,
        0.028,
        skin,
        rot=(0.4, 0, 0.7 * sign),
        verts=6,
    )
    parts.append(thumb)
    return parts


def build_fisher():
    sw.reset()
    skin = sw.mat("skin", (0.55, 0.36, 0.24), 0.48)
    shirt = sw.mat("shirt", (0.22, 0.40, 0.46), 0.72)
    shorts = sw.mat("shorts", (0.30, 0.26, 0.18), 0.78)
    shoe = sw.mat("shoe", (0.14, 0.10, 0.07), 0.55)
    sole = sw.mat("sole", (0.08, 0.07, 0.06), 0.7)
    hat = sw.mat("hat", (0.62, 0.48, 0.26), 0.82)
    vest = sw.mat("vest", (0.28, 0.32, 0.18), 0.64)
    hair = sw.mat("hair", (0.08, 0.05, 0.03), 0.72)
    eye = sw.mat("eye", (0.06, 0.04, 0.03), 0.18)
    white = sw.mat("white", (0.92, 0.90, 0.84), 0.22)
    lip = sw.mat("lip", (0.46, 0.24, 0.20), 0.42)
    bag = sw.mat("bag", (0.24, 0.17, 0.10), 0.7)
    iris = sw.mat("iris", (0.22, 0.16, 0.08), 0.2)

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
    bone("upper.L", "chest", (0.18, 0, 1.46), (0.36, -0.02, 1.20))
    bone("fore.L", "upper.L", (0.36, -0.02, 1.20), (0.42, -0.06, 0.96))
    bone("hand.L", "fore.L", (0.42, -0.06, 0.96), (0.44, -0.08, 0.88))
    bone("upper.R", "chest", (-0.18, 0, 1.46), (-0.32, -0.06, 1.18))
    bone("fore.R", "upper.R", (-0.32, -0.06, 1.18), (-0.26, -0.16, 0.96))
    bone("hand.R", "fore.R", (-0.26, -0.16, 0.96), (-0.22, -0.22, 0.88))
    bpy.ops.object.mode_set(mode="OBJECT")

    joints = [
        (0.0, 0.00, 0.94), (0.0, 0.01, 1.18), (0.0, 0.00, 1.40), (0.0, 0.00, 1.58),
        (0.09, 0.00, 0.90), (0.10, 0.00, 0.50), (0.10, 0.00, 0.12), (0.10, -0.10, 0.04),
        (-0.09, 0.00, 0.90), (-0.10, 0.00, 0.50), (-0.10, 0.00, 0.12), (-0.10, -0.10, 0.04),
        (0.18, 0.00, 1.46), (0.34, -0.02, 1.20), (0.40, -0.05, 0.98), (0.43, -0.07, 0.90),
        (-0.18, 0.00, 1.46), (-0.30, -0.05, 1.18), (-0.26, -0.14, 0.98), (-0.23, -0.18, 0.90),
    ]
    edges = [
        (0, 1), (1, 2), (2, 3),
        (0, 4), (4, 5), (5, 6), (6, 7),
        (0, 8), (8, 9), (9, 10), (10, 11),
        (2, 12), (12, 13), (13, 14), (14, 15),
        (2, 16), (16, 17), (17, 18), (18, 19),
    ]
    radii = [
        0.125, 0.12, 0.135, 0.05,
        0.075, 0.055, 0.042, 0.036,
        0.075, 0.055, 0.042, 0.036,
        0.055, 0.042, 0.032, 0.03,
        0.055, 0.042, 0.032, 0.03,
    ]
    body = sw.skin_mesh("body", joints, edges, radii, skin, subdiv=2)

    shirt_obj = loft_z("shirtmesh", [
        (0.98, 0.162, 0.116),
        (1.12, 0.168, 0.120),
        (1.28, 0.176, 0.124),
        (1.42, 0.188, 0.128),
        (1.52, 0.150, 0.106),
    ], 18, shirt, cap_bottom=True, cap_top=False)
    sleeve_l = sw.curve_tube("sleeveL", [(0.16, 0.0, 1.46), (0.28, -0.01, 1.32), (0.36, -0.03, 1.18)], 0.052, shirt, taper=0.18)
    sleeve_r = sw.curve_tube("sleeveR", [(-0.16, 0.0, 1.46), (-0.26, -0.03, 1.30), (-0.32, -0.08, 1.16)], 0.052, shirt, taper=0.18)
    collar = loft_z("collar", [(1.50, 0.07, 0.06), (1.56, 0.062, 0.055)], 14, shirt, cap_bottom=False, cap_top=False)

    shorts_obj = loft_z("shortmesh", [
        (0.78, 0.158, 0.114),
        (0.90, 0.168, 0.120),
        (1.02, 0.164, 0.116),
        (1.08, 0.156, 0.110),
    ], 16, shorts, cap_bottom=False, cap_top=True)
    leg_l = sw.add_cyl("shortL", (0.085, 0.0, 0.70), 0.078, 0.22, shorts, verts=12)
    leg_r = sw.add_cyl("shortR", (-0.085, 0.0, 0.70), 0.078, 0.22, shorts, verts=12)

    vest_obj = loft_z("vestmesh", [
        (1.12, 0.176, 0.128),
        (1.28, 0.184, 0.132),
        (1.44, 0.190, 0.130),
        (1.50, 0.150, 0.108),
    ], 16, vest, cap_bottom=True, cap_top=False)
    bm = bmesh.new()
    bm.from_mesh(vest_obj.data)
    cut = [f for f in bm.faces if f.calc_center_median().y < -0.02 and abs(f.calc_center_median().x) < 0.055]
    if cut:
        bmesh.ops.delete(bm, geom=cut, context="FACES")
    bm.to_mesh(vest_obj.data)
    bm.free()
    vest_obj.data.update()

    parts = [body, shirt_obj, sleeve_l, sleeve_r, collar, shorts_obj, leg_l, leg_r, vest_obj]
    parts.append(sw.add_cube("pocketL", (0.07, -0.145, 1.28), (0.034, 0.012, 0.040), vest))
    parts.append(sw.add_cube("pocketR", (-0.07, -0.145, 1.28), (0.034, 0.012, 0.040), vest))
    parts.append(sw.add_cube("bag", (0.17, 0.05, 1.06), (0.055, 0.038, 0.075), bag))
    parts.append(sw.add_cyl("strap", (0.08, 0.02, 1.28), 0.012, 0.40, bag, rot=(0.35, 0.25, 0.15), verts=8))

    parts.append(sw.add_cyl("neckmesh", (0, 0.0, 1.58), 0.046, 0.10, skin, verts=12))
    head = sw.add_uv_sphere("headmesh", (0, -0.01, 1.71), (0.090, 0.102, 0.110), skin, 28)
    for v in head.data.vertices:
        if v.co.z < -0.02:
            v.co.y -= 0.014
            v.co.x *= 0.90
        if v.co.y < -0.04 and -0.02 < v.co.z < 0.05:
            v.co.y -= 0.012
        if v.co.z > 0.04:
            v.co.z *= 0.96
    head.data.update()
    parts.append(head)
    parts.append(sw.add_uv_sphere("nose", (0, -0.112, 1.698), (0.016, 0.028, 0.020), skin, 12))
    parts.append(sw.add_uv_sphere("earL", (0.090, 0.0, 1.708), (0.014, 0.012, 0.026), skin, 10))
    parts.append(sw.add_uv_sphere("earR", (-0.090, 0.0, 1.708), (0.014, 0.012, 0.026), skin, 10))
    parts.append(sw.add_uv_sphere("eyeWL", (0.030, -0.094, 1.728), (0.016, 0.009, 0.011), white, 12))
    parts.append(sw.add_uv_sphere("eyeWR", (-0.030, -0.094, 1.728), (0.016, 0.009, 0.011), white, 12))
    parts.append(sw.add_uv_sphere("irisL", (0.031, -0.102, 1.728), (0.008, 0.005, 0.008), iris, 10))
    parts.append(sw.add_uv_sphere("irisR", (-0.031, -0.102, 1.728), (0.008, 0.005, 0.008), iris, 10))
    parts.append(sw.add_uv_sphere("eyeL", (0.034, -0.112, 1.730), (0.005, 0.004, 0.005), eye, 8))
    parts.append(sw.add_uv_sphere("eyeR", (-0.034, -0.112, 1.730), (0.005, 0.004, 0.005), eye, 8))
    parts.append(sw.add_cube("browL", (0.034, -0.098, 1.750), (0.024, 0.006, 0.005), hair))
    parts.append(sw.add_cube("browR", (-0.034, -0.098, 1.750), (0.024, 0.006, 0.005), hair))
    parts.append(sw.add_cube("mouth", (0, -0.100, 1.658), (0.026, 0.006, 0.005), lip))
    parts.append(sw.add_uv_sphere("hairmesh", (0, 0.018, 1.772), (0.084, 0.088, 0.038), hair, 16))
    parts.append(sw.add_uv_sphere("sideburnL", (0.078, -0.01, 1.735), (0.016, 0.03, 0.04), hair, 8))
    parts.append(sw.add_uv_sphere("sideburnR", (-0.078, -0.01, 1.735), (0.016, 0.03, 0.04), hair, 8))

    parts.extend(add_hand("handL", (0.44, -0.08, 0.90), 1, skin))
    parts.extend(add_hand("handR", (-0.23, -0.20, 0.90), -1, skin))

    parts.append(sw.add_cyl("hatbrim", (0, -0.015, 1.792), 0.162, 0.012, hat, verts=28))
    parts.append(sw.add_uv_sphere("hatcrown", (0, 0.0, 1.848), (0.096, 0.100, 0.058), hat, 18))
    parts.append(sw.add_cyl("hatband", (0, 0.0, 1.812), 0.100, 0.016, vest, verts=20))

    shoe_l = sw.add_uv_sphere("shoeL", (0.10, -0.07, 0.046), (0.046, 0.125, 0.034), shoe, 14)
    shoe_r = sw.add_uv_sphere("shoeR", (-0.10, -0.07, 0.046), (0.046, 0.125, 0.034), shoe, 14)
    parts.extend((shoe_l, shoe_r))
    parts.append(sw.add_uv_sphere("soleL", (0.10, -0.07, 0.016), (0.048, 0.128, 0.012), sole, 10))
    parts.append(sw.add_uv_sphere("soleR", (-0.10, -0.07, 0.016), (0.048, 0.128, 0.012), sole, 10))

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
    sw.export("fisher.glb")


def build_kayak():
    sw.reset()
    hull_m = sw.mat("hull", (0.62, 0.18, 0.07), 0.28)
    deck_m = sw.mat("deck", (0.55, 0.16, 0.06), 0.34)
    dark = sw.mat("well", (0.10, 0.12, 0.11), 0.55)
    seat_m = sw.mat("seat", (0.18, 0.14, 0.10), 0.58)
    pad = sw.mat("paddle", (0.46, 0.30, 0.12), 0.48)
    metal = sw.mat("metal", (0.45, 0.46, 0.48), 0.26, 0.72)
    wet = sw.mat("wet", (0.42, 0.12, 0.05), 0.14)
    cord = sw.mat("cord", (0.12, 0.12, 0.1), 0.6)

    stations = []
    for i in range(33):
        t = i / 32
        y = -1.95 + t * 3.9
        pinch = math.sin(t * math.pi) ** 0.58
        rx = 0.04 + 0.31 * pinch
        rz = 0.035 + 0.15 * pinch
        zoff = 0.06 + 0.03 * math.sin(t * math.pi)
        stations.append((y, rx, rz, zoff))
    hull = sw.loft("hull", stations, 24, hull_m)
    subdiv(hull, 1)
    # Open the deck so the cockpit well is visible instead of the closed hull top.
    bm = bmesh.new()
    bm.from_mesh(hull.data)
    cut = []
    for face in bm.faces:
        c = face.calc_center_median()
        if (c.x / 0.16) ** 2 + ((c.y - 0.02) / 0.42) ** 2 < 1.0 and c.z > 0.05:
            cut.append(face)
    bmesh.ops.delete(bm, geom=cut, context="FACES")
    bm.to_mesh(hull.data)
    bm.free()
    hull.data.update()

    # Deck ring with a real cockpit opening.
    bm = bmesh.new()
    outer, inner = [], []
    for s in range(40):
        a = (s / 40) * math.tau
        y = math.sin(a) * 1.62
        t = (y + 1.95) / 3.9
        pinch = math.sin(max(0.0, min(1.0, t)) * math.pi) ** 0.58
        rx = 0.035 + 0.29 * pinch
        outer.append(bm.verts.new((math.cos(a) * rx, y, 0.205 + 0.025 * pinch)))
        inner.append(bm.verts.new((math.cos(a) * 0.155, math.sin(a) * 0.42 + 0.02, 0.21)))
    for s in range(40):
        bm.faces.new((outer[s], outer[(s + 1) % 40], inner[(s + 1) % 40], inner[s]))
    sw.link_mesh("deck", bm, deck_m)

    # Open well: walls down into the hull, floor visible.
    bm = bmesh.new()
    rings = []
    for scale, z in ((1.0, 0.21), (0.92, 0.08), (0.78, -0.02)):
        ring = []
        for s in range(28):
            a = (s / 28) * math.tau
            ring.append(bm.verts.new((math.cos(a) * 0.15 * scale, math.sin(a) * 0.40 * scale + 0.02, z)))
        rings.append(ring)
    for r in range(2):
        for s in range(28):
            bm.faces.new((rings[r][s], rings[r][(s + 1) % 28], rings[r + 1][(s + 1) % 28], rings[r + 1][s]))
    bm.faces.new(list(reversed(rings[-1])))
    sw.link_mesh("cockpit", bm, dark)

    bm = bmesh.new()
    rings = []
    for rad, z in ((0.172, 0.205), (0.158, 0.255), (0.168, 0.275)):
        ring = []
        for s in range(28):
            a = (s / 28) * math.tau
            ring.append(bm.verts.new((math.cos(a) * rad, math.sin(a) * 0.42 + 0.02, z)))
        rings.append(ring)
    for r in range(2):
        for s in range(28):
            bm.faces.new((rings[r][s], rings[r][(s + 1) % 28], rings[r + 1][(s + 1) % 28], rings[r + 1][s]))
    sw.link_mesh("coaming", bm, dark)

    sw.add_uv_sphere("seat", (0, -0.02, 0.08), (0.12, 0.16, 0.035), seat_m, 14)
    sw.add_uv_sphere("backrest", (0, -0.20, 0.18), (0.10, 0.03, 0.11), seat_m, 12)
    sw.add_cube("footL", (0.07, 0.28, 0.04), (0.035, 0.07, 0.016), seat_m)
    sw.add_cube("footR", (-0.07, 0.28, 0.04), (0.035, 0.07, 0.016), seat_m)
    sw.add_cyl("hatch", (0, -1.08, 0.20), 0.075, 0.02, dark, verts=16)
    sw.add_cyl("hatchF", (0, 1.15, 0.185), 0.055, 0.016, dark, verts=14)
    sw.add_cyl("cord", (0, 0.7, 0.22), 0.006, 0.7, cord, rot=(math.radians(90), 0, 0), verts=8)

    stripe = [(y, rx * 1.02, rz * 0.22, zoff - rz * 0.05) for y, rx, rz, zoff in stations]
    sw.loft("wetline", stripe, 16, wet, cap=False)

    # Paddle with broad blades, laid across the cockpit so both faces read from the bank.
    blade_m = sw.mat("blade", (0.28, 0.16, 0.07), 0.42)
    sw.add_cyl("shaft", (0, 0.08, 0.34), 0.018, 2.15, pad, rot=(0, math.radians(90), 0), verts=12)
    for side, sign in (("A", 1), ("B", -1)):
        blade = sw.add_uv_sphere(f"blade{side}", (sign * 1.22, 0.08, 0.34), (0.32, 0.13, 0.018), blade_m, 16)
        blade.scale = (1.0, 1.0, 1.0)
        sw.add_cyl(f"ferrule{side}", (sign * 0.98, 0.08, 0.34), 0.022, 0.08, metal, rot=(0, math.radians(90), 0), verts=8)
    sw.add_cyl("eye", (0, 1.86, 0.10), 0.012, 0.028, metal, verts=8)
    sw.add_cyl("eyeB", (0, -1.86, 0.10), 0.012, 0.028, metal, verts=8)
    sw.export("kayak.glb")


def leaf_mesh(name, loc, rot, size, material):
    bm = bmesh.new()
    outline = [
        (0.0, size * 0.72, 0.0),
        (size * 0.28, size * 0.34, 0.0),
        (size * 0.38, -size * 0.02, 0.0),
        (size * 0.22, -size * 0.46, 0.0),
        (0.0, -size * 0.62, 0.0),
        (-size * 0.22, -size * 0.46, 0.0),
        (-size * 0.38, -size * 0.02, 0.0),
        (-size * 0.28, size * 0.34, 0.0),
    ]
    verts = [bm.verts.new(p) for p in outline]
    bm.faces.new(verts)
    # Slight cup so leaves catch light.
    for v in bm.verts:
        v.co.z += 0.012 * (1.0 - abs(v.co.x) / max(0.001, size * 0.3))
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
    bark = sw.mat("bark", (0.28, 0.18, 0.10), 0.88)
    leaf = sw.mat("leaf", (0.12, 0.32, 0.12), 0.62)
    leaf2 = sw.mat("leaf2", (0.22, 0.40, 0.14), 0.58)
    leaf3 = sw.mat("leaf3", (0.18, 0.28, 0.10), 0.66)
    h = 3.4 + variant * 0.5
    trunk = sw.curve_tube(
        "trunk",
        [
            (0.0, 0.0, 0.2),
            (0.06 * (variant - 1), 0.03, h * 0.28),
            (-0.05, 0.05 * variant, h * 0.55),
            (0.03, -0.03, h * 0.80),
        ],
        0.145 + variant * 0.018,
        bark,
        taper=0.42,
    )
    trunk.name = "trunk"
    uv_smart(trunk)

    for i in range(11):
        a = i * (math.tau / 11) + variant * 0.35
        reach = 0.95 + (i % 4) * 0.18
        root = sw.curve_tube(
            f"root{i}",
            [
                (math.sin(a) * 0.08, math.cos(a) * 0.08, 0.95),
                (math.sin(a) * reach * 0.32, math.cos(a) * reach * 0.32, 0.68),
                (math.sin(a + 0.12) * reach * 0.68, math.cos(a + 0.12) * reach * 0.68, 0.30),
                (math.sin(a) * reach, math.cos(a) * reach, 0.02),
            ],
            0.042,
            bark,
            taper=0.6,
        )
        uv_smart(root)
        sw.curve_tube(
            f"fork{i}",
            [
                (math.sin(a) * reach * 0.5, math.cos(a) * reach * 0.5, 0.42),
                (math.sin(a + 0.4) * reach * 0.82, math.cos(a + 0.4) * reach * 0.78, 0.14),
                (math.sin(a + 0.45) * (reach + 0.22), math.cos(a + 0.45) * (reach + 0.12), 0.0),
            ],
            0.02,
            bark,
            taper=0.5,
        )

    tips = []
    for i in range(10):
        a = i * 0.62 + variant
        tip = (
            math.sin(a) * (0.62 + (i % 3) * 0.14),
            math.cos(a) * (0.55 + (i % 2) * 0.12),
            h * 0.70 + (i % 3) * 0.14,
        )
        sw.curve_tube(
            f"branch{i}",
            [(0.0, 0.0, h * 0.60), (tip[0] * 0.45, tip[1] * 0.45, h * 0.68), tip],
            0.03,
            bark,
            taper=0.55,
        )
        tips.append(tip)

    leaf_i = 0
    mats = (leaf, leaf2, leaf3)
    for tip in tips:
        for k in range(36):
            ang = k * 2.399 + variant
            rad = 0.06 + (k % 8) * 0.05
            loc = (
                tip[0] + math.sin(ang) * rad,
                tip[1] + math.cos(ang) * rad * 0.9,
                tip[2] + ((k % 5) - 2) * 0.08,
            )
            rot = (0.35 + (k % 5) * 0.22, ang * 0.35, 0.45 * ((k % 3) - 1))
            leaf_mesh(f"leaf{leaf_i}", loc, rot, 0.26 + (k % 3) * 0.04, mats[k % 3])
            leaf_i += 1
    for k in range(120):
        ang = k * 2.399
        rad = 0.12 + (k % 11) * 0.07
        loc = (math.sin(ang) * rad, math.cos(ang) * rad * 0.92, h * 0.76 + (k % 7) * 0.07)
        leaf_mesh(f"leaf{leaf_i}", loc, (0.45, ang, 0.28), 0.24, mats[k % 3])
        leaf_i += 1

    for i in range(56):
        a = i * 0.37 + variant
        rad = 0.5 + (i % 6) * 0.15
        sw.add_cyl(f"peg{i}", (math.sin(a) * rad, math.cos(a) * rad, 0.12), 0.011, 0.24 + (i % 4) * 0.05, bark, verts=6)

    sw.join_prefix("root", "roots")
    sw.join_prefix("fork", "forks")
    sw.join_prefix("branch", "branches")
    sw.join_prefix("peg", "pegs")
    sw.join_prefix("leaf", "leaves")
    sw.export(f"mangrove_{variant}.glb")


def build_rod():
    sw.reset()
    blank = sw.mat("blank", (0.16, 0.12, 0.08), 0.28)
    grip = sw.mat("grip", (0.42, 0.28, 0.14), 0.7)
    reel_m = sw.mat("reel", (0.38, 0.40, 0.42), 0.24, 0.78)
    line = sw.mat("spool", (0.72, 0.74, 0.70), 0.4)
    sw.add_cyl("blank", (0, 0, 0.92), 0.010, 1.55, blank, verts=10)
    sw.add_cyl("tip", (0, 0, 1.78), 0.0045, 0.52, blank, verts=8)
    sw.add_cyl("grip", (0, 0, 0.18), 0.018, 0.30, grip, verts=12)
    sw.add_cyl("butt", (0, 0, 0.03), 0.020, 0.05, grip, verts=10)
    sw.add_cyl("seat", (0.0, 0, 0.34), 0.016, 0.06, reel_m, verts=10)
    sw.add_cyl("reel", (0.055, 0, 0.30), 0.038, 0.046, reel_m, rot=(0, math.radians(90), 0), verts=16)
    sw.add_cyl("spool", (0.082, 0, 0.30), 0.028, 0.030, line, rot=(0, math.radians(90), 0), verts=14)
    sw.add_cyl("handle", (0.12, 0.0, 0.30), 0.006, 0.055, reel_m, rot=(0, math.radians(90), 0), verts=8)
    sw.add_uv_sphere("knob", (0.155, 0, 0.30), (0.012, 0.012, 0.012), grip, 8)
    for i, z in enumerate((0.52, 0.82, 1.12, 1.42, 1.72, 1.98)):
        bpy.ops.mesh.primitive_torus_add(
            major_radius=0.011 - i * 0.0006,
            minor_radius=0.0022,
            major_segments=10,
            minor_segments=6,
            location=(0.013, 0, z),
            rotation=(0, math.radians(90), 0),
        )
        guide = bpy.context.active_object
        guide.name = f"guide{i}"
        sw.assign(guide, reel_m)
    sw.export("rod.glb")


def build_crab():
    sw.reset()
    shell = sw.mat("shell", (0.55, 0.18, 0.07), 0.38)
    dark = sw.mat("claw", (0.32, 0.10, 0.04), 0.45)
    eye = sw.mat("eye", (0.04, 0.03, 0.025), 0.18)
    body = sw.add_uv_sphere("body", (0, 0, 0.04), (0.09, 0.065, 0.028), shell, 18)
    for v in body.data.vertices:
        if abs(v.co.x) > 0.035:
            v.co.z -= 0.005
        v.co.z += 0.004 * math.sin(v.co.x * 40) * math.cos(v.co.y * 36)
    body.data.update()
    # Claws with a pincer gap.
    sw.add_uv_sphere("clawL", (0.095, 0.03, 0.038), (0.04, 0.024, 0.016), dark, 10)
    sw.add_uv_sphere("clawR", (-0.095, 0.03, 0.038), (0.04, 0.024, 0.016), dark, 10)
    sw.add_uv_sphere("pinchL", (0.13, 0.048, 0.042), (0.018, 0.022, 0.01), dark, 8)
    sw.add_uv_sphere("pinchR", (-0.13, 0.048, 0.042), (0.018, 0.022, 0.01), dark, 8)
    sw.add_cyl("stalkL", (0.022, 0.048, 0.068), 0.0035, 0.028, dark, verts=6)
    sw.add_cyl("stalkR", (-0.022, 0.048, 0.068), 0.0035, 0.028, dark, verts=6)
    sw.add_uv_sphere("eyeL", (0.022, 0.048, 0.086), (0.007, 0.007, 0.007), eye, 8)
    sw.add_uv_sphere("eyeR", (-0.022, 0.048, 0.086), (0.007, 0.007, 0.007), eye, 8)
    for i, y in enumerate((-0.032, -0.012, 0.01, 0.03)):
        sw.curve_tube(f"legL{i}", [(0.05, y, 0.028), (0.095, y - 0.012, 0.018), (0.13, y - 0.02, 0.006)], 0.0045, dark, taper=0.35)
        sw.curve_tube(f"legR{i}", [(-0.05, y, 0.028), (-0.095, y - 0.012, 0.018), (-0.13, y - 0.02, 0.006)], 0.0045, dark, taper=0.35)
    sw.export("crab.glb")


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
    if not only or "fisher" in only:
        build_fisher()
    if not only or "kayak" in only:
        build_kayak()
    if not only or "mangrove" in only:
        for v in range(3):
            build_mangrove(v)
    if not only or "fish" in only:
        build_fish("jack.glb", 0.42, 0.15, "jack")
        build_fish("barra.glb", 0.68, 0.16, "barra")
        build_fish("bream.glb", 0.26, 0.11, "bream")
        build_fish("minnow.glb", 0.10, 0.035, "minnow")
        build_fish("flathead.glb", 0.36, 0.10, "flathead")
    if not only or "crab" in only:
        build_crab()
    if not only or "rod" in only:
        build_rod()
    print("heroes done")
