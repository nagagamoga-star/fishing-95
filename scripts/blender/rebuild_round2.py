"""Round-two hero rebuild: estuary fish, a clothed fisher, and open mangrove crowns."""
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


def shade(obj):
    return sw.smooth(obj)


def loft_fish(name, stations, segs, material):
    """stations: (y, half_width, half_height, z_center). Head toward +Y."""
    bm = bmesh.new()
    rings = []
    for y, hw, hh, zc in stations:
        ring = []
        for s in range(segs):
            a = (s / segs) * math.tau
            # Slightly flatter belly, fuller back.
            cz = math.sin(a)
            cx = math.cos(a)
            z = zc + cz * hh * (0.92 if cz < 0 else 1.0)
            ring.append(bm.verts.new((cx * hw, y, z)))
        rings.append(ring)
    for i in range(len(rings) - 1):
        for s in range(segs):
            bm.faces.new((rings[i][s], rings[i][(s + 1) % segs], rings[i + 1][(s + 1) % segs], rings[i + 1][s]))
    bm.faces.new(list(reversed(rings[0])))
    bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    return shade(sw.link_mesh(name, bm, material))


def jack_section(t, length):
    """Mangrove jack: deep, compressed, heavy jaw, narrow peduncle."""
    # half-height and half-width in metres for a ~46 cm fish
    keys = [
        (0.00, 0.003, 0.012, 0.000),
        (0.07, 0.006, 0.028, 0.000),
        (0.16, 0.011, 0.062, 0.004),
        (0.32, 0.016, 0.102, 0.008),
        (0.48, 0.017, 0.112, 0.006),
        (0.62, 0.016, 0.104, -0.002),
        (0.74, 0.014, 0.086, -0.012),
        (0.84, 0.012, 0.068, -0.020),
        (0.92, 0.010, 0.046, -0.028),
        (0.97, 0.008, 0.028, -0.032),
        (1.00, 0.005, 0.016, -0.034),
    ]
    return _sample(keys, t)


def barra_section(t, length):
    """Barramundi: long body, modest depth, concave forehead, pointed snout."""
    keys = [
        (0.00, 0.010, 0.022, 0.000),
        (0.10, 0.016, 0.034, 0.000),
        (0.28, 0.028, 0.058, 0.002),
        (0.48, 0.032, 0.070, 0.000),
        (0.64, 0.030, 0.066, -0.004),
        (0.76, 0.026, 0.052, -0.012),
        (0.86, 0.020, 0.040, -0.016),
        (0.94, 0.014, 0.028, -0.014),
        (1.00, 0.008, 0.016, -0.010),
    ]
    hw, hh, zc = _sample(keys, t)
    # Concave forehead: drop the top of the head behind the snout.
    if t > 0.72:
        hh *= 1.0 - 0.18 * math.sin((t - 0.72) / 0.28 * math.pi)
    return hw, hh, zc


def bream_section(t, length):
    keys = [
        (0.00, 0.008, 0.018, 0.0),
        (0.12, 0.016, 0.040, 0.0),
        (0.40, 0.028, 0.078, 0.004),
        (0.62, 0.026, 0.074, 0.0),
        (0.82, 0.018, 0.048, -0.006),
        (1.00, 0.010, 0.024, -0.008),
    ]
    return _sample(keys, t)


def minnow_section(t, length):
    keys = [
        (0.00, 0.003, 0.006, 0.0),
        (0.20, 0.007, 0.012, 0.0),
        (0.50, 0.009, 0.016, 0.0),
        (0.78, 0.007, 0.012, -0.001),
        (1.00, 0.003, 0.006, -0.001),
    ]
    return _sample(keys, t)


def flat_section(t, length):
    keys = [
        (0.00, 0.010, 0.008, 0.0),
        (0.18, 0.040, 0.016, 0.0),
        (0.48, 0.070, 0.022, 0.0),
        (0.74, 0.062, 0.018, 0.0),
        (1.00, 0.018, 0.010, 0.0),
    ]
    return _sample(keys, t)


def _sample(keys, t):
    t = max(0.0, min(1.0, t))
    for i in range(len(keys) - 1):
        t0, w0, h0, z0 = keys[i]
        t1, w1, h1, z1 = keys[i + 1]
        if t <= t1 or i == len(keys) - 2:
            u = 0 if t1 == t0 else (t - t0) / (t1 - t0)
            u = u * u * (3 - 2 * u)
            return (w0 + (w1 - w0) * u, h0 + (h1 - h0) * u, z0 + (z1 - z0) * u)
    return keys[-1][1:]


SECTIONS = {
    "jack": jack_section,
    "barra": barra_section,
    "bream": bream_section,
    "minnow": minnow_section,
    "flathead": flat_section,
}

LENGTHS = {"jack": 0.46, "barra": 0.72, "bream": 0.28, "minnow": 0.11, "flathead": 0.40}


def fish_color(kind, co, length):
    t = (co.y + length * 0.5) / length
    up = co.z
    side = abs(co.x)
    if kind == "jack":
        back = (0.38, 0.12, 0.05)
        flank = (0.72, 0.28, 0.10)
        belly = (0.86, 0.62, 0.40)
        col = flank
        if up > 0.02:
            k = min(1.0, (up - 0.02) / 0.07)
            col = tuple(flank[i] * (1 - k) + back[i] * k for i in range(3))
        if up < -0.01:
            k = min(1.0, (-up) / 0.05)
            col = tuple(col[i] * (1 - k) + belly[i] * k for i in range(3))
        # Dark band through the eye, fading onto the gill plate.
        if 0.64 < t < 0.88:
            band = max(0.0, 1.0 - abs(t - 0.76) / 0.10)
            band *= 0.7 + 0.3 * min(1.0, side / 0.015)
            col = tuple(col[i] * (1 - band * 0.88) + 0.03 * band for i in range(3))
        scale = 0.035 * math.sin(co.y * 90) * math.sin(co.z * 70)
        return tuple(max(0.03, min(1.0, c + scale)) for c in col)
    if kind == "barra":
        back = (0.30, 0.38, 0.34)
        flank = (0.70, 0.74, 0.68)
        belly = (0.90, 0.90, 0.84)
        col = flank
        if up > 0.015:
            k = min(1.0, (up - 0.015) / 0.05)
            col = tuple(flank[i] * (1 - k) + back[i] * k for i in range(3))
        if up < -0.008:
            k = min(1.0, (-up) / 0.04)
            col = tuple(col[i] * (1 - k) + belly[i] * k for i in range(3))
        if abs(up) < 0.012 and side > 0.012:
            col = tuple(c * 0.62 for c in col)
        if abs(math.sin(co.y * 14)) > 0.86 and side > 0.01:
            col = tuple(c * 0.82 for c in col)
        return col
    if kind == "flathead":
        mott = 0.07 * math.sin(co.x * 40 + co.y * 22)
        return (0.46 + mott, 0.36 + mott * 0.6, 0.18)
    if kind == "minnow":
        return (0.28, 0.40, 0.36) if up > 0.004 else (0.70, 0.76, 0.72)
    # bream
    if up > 0.03:
        return (0.40, 0.38, 0.22)
    if up < -0.015:
        return (0.84, 0.80, 0.58)
    return (0.72, 0.66, 0.40)


def build_fish(kind):
    sw.reset()
    length = LENGTHS[kind]
    body_m = sw.mat("body", (0.7, 0.3, 0.12), 0.28)
    fin_cols = {
        "jack": (0.62, 0.18, 0.08),
        "barra": (0.58, 0.56, 0.42),
        "bream": (0.64, 0.56, 0.30),
        "minnow": (0.50, 0.58, 0.54),
        "flathead": (0.42, 0.34, 0.18),
    }
    fin_m = sw.mat("fin", fin_cols[kind], 0.36)
    eye = sw.mat("eye", (0.015, 0.012, 0.01), 0.08)
    iris = sw.mat("iris", (0.55, 0.32, 0.08) if kind == "jack" else (0.62, 0.52, 0.16), 0.18)
    tooth = sw.mat("tooth", (0.94, 0.92, 0.86), 0.16)
    mouth = sw.mat("mouth", (0.22, 0.07, 0.05), 0.4)
    section = SECTIONS[kind]
    stations = []
    rings = 42
    for i in range(rings):
        t = i / (rings - 1)
        y = -length * 0.5 + t * length
        hw, hh, zc = section(t, length)
        stations.append((y, hw, hh, zc))
    body = loft_fish("body", stations, 28, body_m)
    # Subdivision softens the silhouette without turning the fish into a ball.
    mod = body.modifiers.new("sub", "SUBSURF")
    mod.levels = 1
    mod.render_levels = 1
    sw.apply_mods(body)
    shade(body)
    paint(body, lambda co: fish_color(kind, co, length))

    hw, hh, zc = section(0.08, length)
    if kind == "barra":
        sw.fin("tail", (0, -length * 0.50, zc), [
            (0, 0.01, 0),
            (0.002, -length * 0.08, hh * 1.15),
            (0.002, -length * 0.16, hh * 0.85),
            (0.002, -length * 0.18, 0),
            (0.002, -length * 0.16, -hh * 0.8),
            (0.002, -length * 0.08, -hh * 1.05),
        ], fin_m, 0.003)
    elif kind == "jack":
        sw.fin("tail", (0, -length * 0.50, 0), [
            (0, 0.008, 0),
            (0.002, -length * 0.07, hh * 0.7),
            (0.002, -length * 0.20, hh * 1.55),
            (0.002, -length * 0.13, hh * 0.15),
            (0.002, -length * 0.20, -hh * 1.45),
            (0.002, -length * 0.07, -hh * 0.55),
        ], fin_m, 0.003)
    else:
        sw.fin("tail", (0, -length * 0.48, 0), [
            (0, 0.006, 0),
            (0.002, -length * 0.10, hh * 1.1),
            (0.002, -length * 0.16, 0),
            (0.002, -length * 0.10, -hh * 1.0),
        ], fin_m, 0.002)

    # Dorsal sits on the back, not floating above it.
    back_t = 0.48
    _, back_h, back_z = section(back_t, length)
    dorsal_y = -length * 0.5 + back_t * length
    if kind == "jack":
        sw.fin("dorsal", (0, dorsal_y, back_z + back_h * 0.92), [
            (0, -length * 0.16, 0),
            (0, -length * 0.10, 0.028),
            (0, -length * 0.04, 0.055),
            (0, length * 0.04, 0.048),
            (0, length * 0.10, 0.022),
            (0, length * 0.12, 0),
        ], fin_m, 0.0025)
    elif kind == "barra":
        sw.fin("dorsal", (0, length * 0.02, section(0.55, length)[1] * 0.9), [
            (0, -length * 0.08, 0),
            (0, -length * 0.03, 0.028),
            (0, length * 0.04, 0.034),
            (0, length * 0.08, 0),
        ], fin_m, 0.002)
        sw.fin("dorsal2", (0, -length * 0.16, section(0.32, length)[1] * 0.85), [
            (0, -length * 0.06, 0),
            (0, -length * 0.01, 0.022),
            (0, length * 0.05, 0.016),
            (0, length * 0.07, 0),
        ], fin_m, 0.002)
    else:
        sw.fin("dorsal", (0, dorsal_y, back_z + back_h * 0.9), [
            (0, -length * 0.10, 0),
            (0, 0, hh * 0.7),
            (0, length * 0.10, 0),
        ], fin_m, 0.002)

    pec_t = 0.62
    pec_hw, pec_hh, pec_z = section(pec_t, length)
    pec_y = -length * 0.5 + pec_t * length
    for sign, name in ((1, "pectL"), (-1, "pectR")):
        sw.fin(name, (sign * pec_hw * 0.85, pec_y, pec_z - pec_hh * 0.15), [
            (0, 0, 0),
            (sign * pec_hw * 1.3, -length * 0.02, -pec_hh * 0.15),
            (sign * pec_hw * 0.7, -length * 0.12, -pec_hh * 0.45),
            (0, -length * 0.06, -pec_hh * 0.08),
        ], fin_m, 0.0018)
    sw.fin("anal", (0, -length * 0.18, section(0.28, length)[2] - section(0.28, length)[1] * 0.85), [
        (0, 0, 0),
        (0, -length * 0.06, -0.028 if kind == "jack" else -0.016),
        (0, -length * 0.12, 0),
    ], fin_m, 0.0018)

    eye_t = 0.78 if kind != "barra" else 0.74
    eye_hw, eye_hh, eye_zc = section(eye_t, length)
    eye_y = -length * 0.5 + eye_t * length
    eye_z = eye_zc + eye_hh * 0.28
    eye_r = 0.016 if kind == "jack" else 0.012 if kind != "minnow" else 0.005
    for sign in (1, -1):
        sw.add_uv_sphere(f"eye{sign}", (sign * eye_hw * 0.92, eye_y, eye_z), (eye_r * 0.45, eye_r, eye_r), iris, 12)
        sw.add_uv_sphere(f"pup{sign}", (sign * (eye_hw * 0.92 + eye_r * 0.28), eye_y + eye_r * 0.1, eye_z), (eye_r * 0.18, eye_r * 0.42, eye_r * 0.42), eye, 8)
        # Gill cover line
        ghw, ghh, gzc = section(0.66, length)
        gill_m = sw.mat("gill", (0.28, 0.10, 0.06) if kind == "jack" else (0.42, 0.44, 0.40), 0.4)
        sw.add_uv_sphere(
            f"gill{sign}",
            (sign * ghw * 0.98, -length * 0.5 + 0.66 * length, gzc),
            (0.0022, length * 0.018, ghh * 0.28),
            gill_m,
            8,
        )

    sn_hw, sn_hh, sn_z = section(0.98, length)
    sw.add_uv_sphere("mouth", (0, length * 0.49, sn_z - sn_hh * 0.15), (sn_hw * 0.7, length * 0.018, sn_hh * 0.28), mouth, 10)
    if kind == "jack":
        for sign, name in ((1, "toothL"), (-1, "toothR")):
            bpy.ops.mesh.primitive_cone_add(
                vertices=6,
                radius1=0.0055,
                depth=0.022,
                location=(sign * 0.007, length * 0.508, sn_z - 0.004),
                rotation=(math.radians(82), 0, 0),
            )
            tooth_obj = bpy.context.active_object
            tooth_obj.name = name
            sw.assign(tooth_obj, tooth)
        # Heavy lower jaw
        sw.add_uv_sphere("jaw", (0, length * 0.46, sn_z - sn_hh * 0.55), (sn_hw * 0.85, length * 0.03, sn_hh * 0.22), body_m, 10)
    sw.export(f"{kind}.glb")


def leaf_card(name, loc, rot, size, material):
    bm = bmesh.new()
    outline = [
        (0.0, size * 0.85, 0.0),
        (size * 0.32, size * 0.38, 0.0),
        (size * 0.40, -size * 0.05, 0.0),
        (size * 0.22, -size * 0.55, 0.0),
        (0.0, -size * 0.72, 0.0),
        (-size * 0.22, -size * 0.55, 0.0),
        (-size * 0.40, -size * 0.05, 0.0),
        (-size * 0.32, size * 0.38, 0.0),
    ]
    verts = [bm.verts.new(p) for p in outline]
    bm.faces.new(verts)
    for v in bm.verts:
        v.co.z += 0.018 * (1.0 - abs(v.co.x) / max(0.001, size * 0.35))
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
    bark = sw.mat("bark", (0.30, 0.18, 0.10), 0.9)
    leaf = sw.mat("leaf", (0.10, 0.28, 0.09), 0.58)
    leaf2 = sw.mat("leaf2", (0.18, 0.36, 0.12), 0.55)
    leaf3 = sw.mat("leaf3", (0.14, 0.24, 0.08), 0.62)
    h = 3.6 + variant * 0.7
    lean = (variant - 1) * 0.12
    trunk = sw.curve_tube(
        "trunk",
        [
            (0.0, 0.0, 0.15),
            (lean * 0.4, 0.04, h * 0.32),
            (-lean * 0.3, -0.03, h * 0.62),
            (lean * 0.2, 0.02, h * 0.88),
        ],
        0.16 + variant * 0.02,
        bark,
        taper=0.48,
    )
    trunk.name = "trunk"

    for i in range(9):
        a = i * (math.tau / 9) + variant * 0.4
        reach = 1.05 + (i % 3) * 0.22 + variant * 0.08
        sw.curve_tube(
            f"root{i}",
            [
                (math.sin(a) * 0.06, math.cos(a) * 0.06, 1.05),
                (math.sin(a) * reach * 0.28, math.cos(a) * reach * 0.28, 0.72),
                (math.sin(a + 0.18) * reach * 0.62, math.cos(a + 0.18) * reach * 0.62, 0.32),
                (math.sin(a) * reach, math.cos(a) * reach, 0.01),
            ],
            0.048,
            bark,
            taper=0.55,
        )
        sw.curve_tube(
            f"fork{i}",
            [
                (math.sin(a) * reach * 0.48, math.cos(a) * reach * 0.48, 0.40),
                (math.sin(a + 0.5) * (reach + 0.18), math.cos(a + 0.35) * (reach + 0.1), 0.0),
            ],
            0.022,
            bark,
            taper=0.45,
        )

    tips = []
    for i in range(8):
        a = i * 0.78 + variant * 0.5
        tip = (
            math.sin(a) * (0.85 + (i % 3) * 0.18),
            math.cos(a) * (0.75 + (i % 2) * 0.16),
            h * (0.72 + (i % 3) * 0.05),
        )
        sw.curve_tube(
            f"branch{i}",
            [(lean * 0.1, 0.0, h * 0.62), (tip[0] * 0.5, tip[1] * 0.5, h * 0.70), tip],
            0.028,
            bark,
            taper=0.5,
        )
        tips.append(tip)

    mats = (leaf, leaf2, leaf3)
    leaf_i = 0
    # Open crown: leaves sit on branch tips with gaps, so the tree does not become a green ball.
    for tip in tips:
        for k in range(22):
            ang = k * 2.399 + variant
            rad = 0.08 + (k % 5) * 0.07
            loc = (
                tip[0] + math.sin(ang) * rad,
                tip[1] + math.cos(ang) * rad,
                tip[2] + ((k % 4) - 1.5) * 0.07,
            )
            rot = (0.4 + (k % 4) * 0.25, ang, 0.5 * ((k % 3) - 1))
            leaf_card(f"leaf{leaf_i}", loc, rot, 0.22 + (k % 3) * 0.04, mats[k % 3])
            leaf_i += 1
    # A thinner inner fill so the crown still reads from the spit.
    for k in range(70):
        ang = k * 2.399
        rad = 0.15 + (k % 6) * 0.09
        loc = (math.sin(ang) * rad, math.cos(ang) * rad * 0.9, h * 0.78 + (k % 5) * 0.06)
        leaf_card(f"leaf{leaf_i}", loc, (0.55, ang, 0.3), 0.20, mats[k % 3])
        leaf_i += 1

    for i in range(40):
        a = i * 0.41 + variant
        rad = 0.45 + (i % 5) * 0.16
        sw.add_cyl(f"peg{i}", (math.sin(a) * rad, math.cos(a) * rad, 0.11), 0.012, 0.22 + (i % 3) * 0.05, bark, verts=5)

    sw.join_prefix("root", "roots")
    sw.join_prefix("fork", "forks")
    sw.join_prefix("branch", "branches")
    sw.join_prefix("peg", "pegs")
    sw.join_prefix("leaf", "leaves")
    sw.export(f"mangrove_{variant}.glb")


def loft_z(name, stations, segs, material, cap_bottom=True, cap_top=False):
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
    return shade(sw.link_mesh(name, bm, material))


def build_fisher():
    sw.reset()
    skin = sw.mat("skin", (0.62, 0.42, 0.30), 0.52)
    shirt = sw.mat("shirt", (0.28, 0.42, 0.48), 0.74)
    shorts = sw.mat("shorts", (0.36, 0.32, 0.22), 0.8)
    shoe = sw.mat("shoe", (0.16, 0.12, 0.09), 0.58)
    hat = sw.mat("hat", (0.55, 0.44, 0.26), 0.84)
    vest = sw.mat("vest", (0.30, 0.34, 0.20), 0.66)
    hair = sw.mat("hair", (0.10, 0.06, 0.04), 0.7)
    eye = sw.mat("eye", (0.05, 0.035, 0.025), 0.16)
    white = sw.mat("white", (0.90, 0.88, 0.82), 0.2)
    lip = sw.mat("lip", (0.48, 0.26, 0.22), 0.4)
    bag = sw.mat("bag", (0.26, 0.18, 0.10), 0.72)

    bpy.ops.object.armature_add(enter_editmode=True, location=(0, 0, 0))
    arm = bpy.context.active_object
    arm.name = "FisherRig"
    eb = arm.data.edit_bones
    root = eb[0]
    root.name = "hips"
    root.head = (0, 0, 0.94)
    root.tail = (0, 0, 1.06)

    def bone(name, parent, head, tail):
        b = eb.new(name)
        b.head = head
        b.tail = tail
        b.parent = eb[parent]
        return b

    bone("spine", "hips", (0, 0, 1.06), (0, 0, 1.28))
    bone("chest", "spine", (0, 0, 1.28), (0, 0, 1.46))
    bone("neck", "chest", (0, 0, 1.46), (0, 0, 1.56))
    bone("head", "neck", (0, 0, 1.56), (0, 0, 1.74))
    bone("thigh.L", "hips", (0.09, 0, 0.94), (0.10, 0.01, 0.50))
    bone("shin.L", "thigh.L", (0.10, 0.01, 0.50), (0.10, 0.0, 0.08))
    bone("foot.L", "shin.L", (0.10, 0.0, 0.08), (0.10, -0.14, 0.03))
    bone("thigh.R", "hips", (-0.09, 0, 0.94), (-0.10, 0.01, 0.50))
    bone("shin.R", "thigh.R", (-0.10, 0.01, 0.50), (-0.10, 0.0, 0.08))
    bone("foot.R", "shin.R", (-0.10, 0.0, 0.08), (-0.10, -0.14, 0.03))
    bone("upper.L", "chest", (0.18, 0, 1.42), (0.30, -0.02, 1.16))
    bone("fore.L", "upper.L", (0.30, -0.02, 1.16), (0.32, -0.06, 0.92))
    bone("hand.L", "fore.L", (0.32, -0.06, 0.92), (0.33, -0.08, 0.84))
    bone("upper.R", "chest", (-0.18, 0, 1.42), (-0.28, -0.04, 1.16))
    bone("fore.R", "upper.R", (-0.28, -0.04, 1.16), (-0.26, -0.12, 0.92))
    bone("hand.R", "fore.R", (-0.26, -0.12, 0.92), (-0.24, -0.16, 0.84))
    bpy.ops.object.mode_set(mode="OBJECT")

    joints = [
        (0.0, 0.00, 0.96), (0.0, 0.01, 1.16), (0.0, 0.00, 1.36), (0.0, 0.00, 1.52),
        (0.09, 0.00, 0.92), (0.10, 0.01, 0.50), (0.10, 0.00, 0.10), (0.10, -0.10, 0.03),
        (-0.09, 0.00, 0.92), (-0.10, 0.01, 0.50), (-0.10, 0.00, 0.10), (-0.10, -0.10, 0.03),
        (0.18, 0.00, 1.42), (0.30, -0.02, 1.16), (0.32, -0.06, 0.92), (0.33, -0.08, 0.84),
        (-0.18, 0.00, 1.42), (-0.28, -0.04, 1.16), (-0.26, -0.12, 0.92), (-0.24, -0.16, 0.84),
    ]
    edges = [
        (0, 1), (1, 2), (2, 3),
        (0, 4), (4, 5), (5, 6), (6, 7),
        (0, 8), (8, 9), (9, 10), (10, 11),
        (2, 12), (12, 13), (13, 14), (14, 15),
        (2, 16), (16, 17), (17, 18), (18, 19),
    ]
    radii = [
        0.13, 0.115, 0.14, 0.048,
        0.078, 0.052, 0.038, 0.032,
        0.078, 0.052, 0.038, 0.032,
        0.050, 0.040, 0.032, 0.028,
        0.050, 0.040, 0.032, 0.028,
    ]
    body = sw.skin_mesh("body", joints, edges, radii, skin, subdiv=2)

    shirt_obj = loft_z("shirtmesh", [
        (1.00, 0.155, 0.112),
        (1.14, 0.162, 0.118),
        (1.28, 0.172, 0.122),
        (1.40, 0.180, 0.124),
        (1.48, 0.145, 0.100),
    ], 20, shirt, cap_bottom=True, cap_top=False)
    sleeve_l = sw.curve_tube("sleeveL", [(0.16, 0.0, 1.42), (0.24, -0.01, 1.28), (0.30, -0.03, 1.16)], 0.050, shirt, taper=0.12)
    sleeve_r = sw.curve_tube("sleeveR", [(-0.16, 0.0, 1.42), (-0.23, -0.02, 1.28), (-0.28, -0.06, 1.16)], 0.050, shirt, taper=0.12)
    collar = loft_z("collar", [(1.47, 0.062, 0.055), (1.53, 0.055, 0.050)], 14, shirt)

    shorts_obj = loft_z("shortmesh", [
        (0.72, 0.150, 0.108),
        (0.86, 0.162, 0.116),
        (0.98, 0.158, 0.112),
        (1.04, 0.150, 0.106),
    ], 16, shorts, cap_bottom=False, cap_top=True)
    leg_l = sw.add_cyl("shortL", (0.09, 0.0, 0.66), 0.072, 0.20, shorts, verts=12)
    leg_r = sw.add_cyl("shortR", (-0.09, 0.0, 0.66), 0.072, 0.20, shorts, verts=12)

    vest_obj = loft_z("vestmesh", [
        (1.14, 0.170, 0.126),
        (1.28, 0.178, 0.130),
        (1.42, 0.184, 0.128),
        (1.48, 0.148, 0.104),
    ], 16, vest, cap_bottom=True, cap_top=False)
    bm = bmesh.new()
    bm.from_mesh(vest_obj.data)
    cut = [f for f in bm.faces if f.calc_center_median().y < -0.02 and abs(f.calc_center_median().x) < 0.05]
    if cut:
        bmesh.ops.delete(bm, geom=cut, context="FACES")
    bm.to_mesh(vest_obj.data)
    bm.free()

    parts = [body, shirt_obj, sleeve_l, sleeve_r, collar, shorts_obj, leg_l, leg_r, vest_obj]
    parts.append(sw.add_cube("pocketL", (0.065, -0.140, 1.28), (0.032, 0.010, 0.036), vest))
    parts.append(sw.add_cube("pocketR", (-0.065, -0.140, 1.28), (0.032, 0.010, 0.036), vest))
    parts.append(sw.add_cube("bag", (0.16, 0.04, 1.04), (0.05, 0.034, 0.07), bag))
    parts.append(sw.add_cyl("strap", (0.07, 0.02, 1.26), 0.010, 0.38, bag, rot=(0.3, 0.2, 0.12), verts=8))

    parts.append(sw.add_cyl("neckmesh", (0, 0.0, 1.54), 0.042, 0.08, skin, verts=12))
    head = sw.add_uv_sphere("headmesh", (0, -0.008, 1.655), (0.078, 0.090, 0.100), skin, 24)
    for v in head.data.vertices:
        if v.co.z < -0.02:
            v.co.y -= 0.010
            v.co.x *= 0.92
        if v.co.y < -0.03 and -0.01 < v.co.z < 0.04:
            v.co.y -= 0.008
    head.data.update()
    parts.append(head)
    parts.append(sw.add_uv_sphere("nose", (0, -0.098, 1.648), (0.013, 0.022, 0.016), skin, 10))
    parts.append(sw.add_uv_sphere("earL", (0.078, 0.0, 1.655), (0.012, 0.010, 0.022), skin, 8))
    parts.append(sw.add_uv_sphere("earR", (-0.078, 0.0, 1.655), (0.012, 0.010, 0.022), skin, 8))
    parts.append(sw.add_uv_sphere("eyeWL", (0.026, -0.082, 1.672), (0.013, 0.007, 0.009), white, 10))
    parts.append(sw.add_uv_sphere("eyeWR", (-0.026, -0.082, 1.672), (0.013, 0.007, 0.009), white, 10))
    parts.append(sw.add_uv_sphere("eyeL", (0.028, -0.088, 1.672), (0.006, 0.004, 0.006), eye, 8))
    parts.append(sw.add_uv_sphere("eyeR", (-0.028, -0.088, 1.672), (0.006, 0.004, 0.006), eye, 8))
    parts.append(sw.add_cube("browL", (0.028, -0.084, 1.690), (0.020, 0.005, 0.004), hair))
    parts.append(sw.add_cube("browR", (-0.028, -0.084, 1.690), (0.020, 0.005, 0.004), hair))
    parts.append(sw.add_cube("mouth", (0, -0.086, 1.612), (0.022, 0.005, 0.004), lip))
    parts.append(sw.add_uv_sphere("hairmesh", (0, 0.012, 1.715), (0.074, 0.078, 0.032), hair, 14))

    for sign, hx in ((1, 0.33), (-1, -0.24)):
        hy = -0.08 if sign > 0 else -0.16
        parts.append(sw.add_uv_sphere(f"palm{sign}", (hx, hy, 0.86), (0.024, 0.016, 0.032), skin, 8))

    parts.append(sw.add_cyl("hatbrim", (0, -0.012, 1.742), 0.145, 0.010, hat, verts=24))
    parts.append(sw.add_uv_sphere("hatcrown", (0, 0.0, 1.790), (0.086, 0.090, 0.050), hat, 16))
    parts.append(sw.add_cyl("hatband", (0, 0.0, 1.758), 0.090, 0.014, vest, verts=18))

    parts.append(sw.add_uv_sphere("shoeL", (0.10, -0.06, 0.040), (0.042, 0.115, 0.030), shoe, 12))
    parts.append(sw.add_uv_sphere("shoeR", (-0.10, -0.06, 0.040), (0.042, 0.115, 0.030), shoe, 12))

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
    for f, breath in ((1, 0.0), (20, 0.03), (40, 0.0)):
        key_rot(f, "spine", (breath, 0, 0))
        key_rot(f, "head", (0, 0.02 if f == 20 else 0, 0))
    idle.use_fake_user = True

    walk = bpy.data.actions.new("walk")
    arm.animation_data.action = walk
    for f, s in ((1, 1), (10, -1), (20, 1)):
        key_rot(f, "thigh.L", (0.38 * s, 0, 0))
        key_rot(f, "thigh.R", (-0.38 * s, 0, 0))
        key_rot(f, "shin.L", (0.18 if s < 0 else 0.03, 0, 0))
        key_rot(f, "shin.R", (0.18 if s > 0 else 0.03, 0, 0))
        key_rot(f, "upper.L", (-0.24 * s, 0, 0))
        key_rot(f, "upper.R", (0.24 * s, 0, 0))
    walk.use_fake_user = True

    cast = bpy.data.actions.new("cast")
    arm.animation_data.action = cast
    key_rot(1, "upper.R", (0, 0, 0))
    key_rot(8, "upper.R", (-1.0, 0, 0.22))
    key_rot(14, "upper.R", (0.5, 0, -0.12))
    key_rot(20, "upper.R", (0.1, 0, 0))
    cast.use_fake_user = True

    reel = bpy.data.actions.new("reel")
    arm.animation_data.action = reel
    for f, a in ((1, 0.0), (8, 0.28), (16, 0.0)):
        key_rot(f, "fore.L", (a, 0, 0))
        key_rot(f, "upper.R", (0.16, 0, 0))
    reel.use_fake_user = True

    twitch = bpy.data.actions.new("twitch")
    arm.animation_data.action = twitch
    key_rot(1, "fore.R", (0, 0, 0))
    key_rot(4, "fore.R", (-0.34, 0, 0))
    key_rot(8, "fore.R", (0, 0, 0))
    twitch.use_fake_user = True

    talk = bpy.data.actions.new("talk")
    arm.animation_data.action = talk
    key_rot(1, "head", (0, 0, 0))
    key_rot(10, "head", (0.07, 0.1, 0))
    key_rot(20, "head", (0, 0, 0))
    talk.use_fake_user = True

    kayak_act = bpy.data.actions.new("kayak")
    arm.animation_data.action = kayak_act
    key_rot(1, "thigh.L", (1.1, 0, 0))
    key_rot(1, "thigh.R", (1.1, 0, 0))
    key_rot(1, "spine", (0.1, 0, 0))
    key_rot(12, "upper.L", (0.32, 0, 0.22))
    key_rot(12, "upper.R", (-0.32, 0, -0.22))
    key_rot(24, "upper.L", (-0.32, 0, -0.22))
    key_rot(24, "upper.R", (0.32, 0, 0.22))
    kayak_act.use_fake_user = True

    arm.animation_data.action = idle
    bpy.ops.object.mode_set(mode="OBJECT")
    sw.export("fisher.glb")


def preview(path, cam_loc, look, filepath):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=path)
    cam = bpy.data.cameras.new("cam")
    cam_o = bpy.data.objects.new("cam", cam)
    bpy.context.collection.objects.link(cam_o)
    bpy.context.scene.camera = cam_o
    cam_o.location = cam_loc
    direction = Vector(look) - Vector(cam_loc)
    cam_o.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    light = bpy.data.lights.new("sun", "SUN")
    light.energy = 3.2
    lo = bpy.data.objects.new("sun", light)
    bpy.context.collection.objects.link(lo)
    lo.rotation_euler = (math.radians(48), 0, math.radians(35))
    world = bpy.data.worlds.new("w")
    bpy.context.scene.world = world
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0.62, 0.68, 0.72, 1)
    bpy.context.scene.render.engine = "BLENDER_EEVEE"
    bpy.context.scene.render.resolution_x = 800
    bpy.context.scene.render.resolution_y = 520
    bpy.context.scene.render.filepath = filepath
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    only = sys.argv[sys.argv.index("--") + 1 :] if "--" in sys.argv else []
    os.makedirs("/tmp/saltwake-v7", exist_ok=True)
    if not only or "fish" in only:
        for kind in ("jack", "barra", "bream", "minnow", "flathead"):
            build_fish(kind)
        preview(os.path.join(OUT, "jack.glb"), (0.55, 0.15, 0.12), (0, 0.05, 0.0), "/tmp/saltwake-v7/jack.png")
        preview(os.path.join(OUT, "barra.glb"), (0.7, 0.1, 0.1), (0, 0.0, 0.0), "/tmp/saltwake-v7/barra.png")
    if not only or "fisher" in only:
        build_fisher()
        preview(os.path.join(OUT, "fisher.glb"), (1.6, -2.4, 1.2), (0, 0, 0.95), "/tmp/saltwake-v7/fisher.png")
    if not only or "mangrove" in only:
        for v in range(3):
            build_mangrove(v)
        preview(os.path.join(OUT, "mangrove_1.glb"), (3.2, -4.2, 2.2), (0, 0, 1.8), "/tmp/saltwake-v7/mangrove.png")
    print("round2 done")
