"""Four structurally different Saltwake mangroves: prop-root, pneumatophore, leaning aerial-root, and sapling."""
import math
import os
import sys

import bpy

sys.path.insert(0, os.path.dirname(__file__))
import build_saltwake as sw
import rebuild_round3 as r3

OUT = sw.OUT


def bark_mat():
    return sw.mat("bark", (0.27, 0.16, 0.09), 0.9)


def leaves():
    if not os.path.exists(r3.LEAF_TEX):
        r3.write_leaf_texture()
    return (
        r3.leaf_material("leaf", (0.16, 0.40, 0.14)),
        r3.leaf_material("leaf2", (0.26, 0.46, 0.15)),
        r3.leaf_material("leaf3", (0.12, 0.32, 0.11)),
    )


def canopy(tips, mats, count, size, lift):
    n = 0
    for tip in tips:
        for k in range(count):
            ang = k * 2.399
            rad = 0.05 + (k % 7) * 0.05
            loc = (tip[0] + math.sin(ang) * rad, tip[1] + math.cos(ang) * rad, tip[2] + ((k % 5) - 2) * 0.05 + lift)
            r3.leaf_card(f"leaf{n}", loc, (0.4 + (k % 4) * 0.2, ang, 0.3 * ((k % 3) - 1)), (size + (k % 3) * 0.025) * 2.35, mats[k % 3])
            n += 1
    return n


def finish(variant_name):
    sw.join_prefix("root", "roots")
    sw.join_prefix("fork", "forks")
    sw.join_prefix("branch", "branches")
    sw.join_prefix("peg", "pegs")
    sw.join_prefix("air", "aerial")
    sw.join_prefix("stem", "stems")
    sw.join_prefix("leaf", "leaves")
    sw.export(variant_name)


def red_mangrove():
    """Rhizophora: trunk lifted on a cage of arching prop roots."""
    sw.reset()
    bark = bark_mat()
    mats = leaves()
    h = 4.6
    sw.curve_tube("trunk", [(0, 0, 1.35), (0.08, 0.04, 2.4), (-0.06, 0.02, 3.4), (0.04, -0.03, h)], 0.13, bark, taper=0.4)
    for i in range(11):
        a = i * math.tau / 11
        reach = 1.45 + (i % 3) * 0.22
        sw.curve_tube(
            f"root{i}",
            [
                (math.sin(a) * 0.10, math.cos(a) * 0.10, 1.62),
                (math.sin(a) * reach * 0.32, math.cos(a) * reach * 0.32, 1.12),
                (math.sin(a + 0.18) * reach * 0.72, math.cos(a + 0.18) * reach * 0.72, 0.48),
                (math.sin(a) * reach, math.cos(a) * reach, 0.0),
            ],
            0.055,
            bark,
            taper=0.42,
        )
    tips = []
    for i in range(8):
        a = i * 0.78
        tip = (math.sin(a) * 1.05, math.cos(a) * 0.95, 3.7 + (i % 3) * 0.18)
        sw.curve_tube(f"branch{i}", [(0, 0, 3.15), (tip[0] * 0.45, tip[1] * 0.45, 3.45), tip], 0.024, bark, taper=0.4)
        tips.append(tip)
    canopy(tips, mats, 48, 0.22, 0.0)
    # Fill the crown so the tree reads as a canopy from the spit, not a bare pole.
    fill = 0
    for k in range(260):
        ang = k * 2.399
        rad = 0.12 + (k % 11) * 0.09
        loc = (math.sin(ang) * rad, math.cos(ang) * rad * 0.92, 3.72 + (k % 7) * 0.08)
        r3.leaf_card(f"leaf{200 + fill}", loc, (0.55, ang, 0.2), 0.34, mats[k % 3])
        fill += 1
    finish("mangrove_0.glb")


def grey_mangrove():
    """Avicennia: several stems and a field of pencil pneumatophores, lower canopy."""
    sw.reset()
    bark = sw.mat("bark", (0.34, 0.26, 0.16), 0.86)
    mats = leaves()
    stems = [(-0.18, 0.05, 2.7), (0.16, -0.08, 3.1), (0.02, 0.16, 2.5), (-0.05, -0.14, 2.9)]
    for i, (x, y, h) in enumerate(stems):
        sw.curve_tube(f"stem{i}", [(x * 0.3, y * 0.3, 0.05), (x, y, h * 0.55), (x * 1.1, y * 0.8, h)], 0.07, bark, taper=0.45)
    for i in range(70):
        a = i * 0.51
        rad = 0.25 + (i % 9) * 0.16
        sw.add_cyl(f"peg{i}", (math.sin(a) * rad, math.cos(a) * rad, 0.14), 0.016, 0.26 + (i % 4) * 0.05, bark, verts=6)
    tips = [(x * 1.4, y * 1.4, h + 0.15) for x, y, h in stems]
    tips += [(0.7, 0.2, 2.8), (-0.6, -0.3, 2.6), (0.1, 0.8, 2.7)]
    canopy(tips, mats, 40, 0.20, 0.0)
    for k in range(180):
        ang = k * 2.399
        rad = 0.10 + (k % 10) * 0.08
        r3.leaf_card(f"leaf{200 + k}", (math.sin(ang) * rad, math.cos(ang) * rad, 2.48 + (k % 6) * 0.07), (0.5, ang, 0.2), 0.30, mats[k % 3])
    finish("mangrove_1.glb")


def leaning_mangrove():
    """Old tree leaning over the channel, with aerial roots dropping from the limbs."""
    sw.reset()
    bark = bark_mat()
    mats = leaves()
    sw.curve_tube("trunk", [(0, 0, 0.1), (0.15, 0.05, 1.3), (0.55, -0.1, 2.4), (1.15, -0.05, 3.3)], 0.16, bark, taper=0.38)
    for i in range(6):
        a = -0.4 + i * 0.35
        sw.curve_tube(
            f"root{i}",
            [(0.05, 0, 0.7), (math.sin(a) * 0.4, math.cos(a) * 0.3, 0.35), (math.sin(a) * 0.9, math.cos(a) * 0.55, 0.0)],
            0.04,
            bark,
            taper=0.5,
        )
    tips = []
    for i in range(7):
        tip = (1.15 + math.sin(i) * 0.7, math.cos(i * 1.3) * 0.8, 3.15 + (i % 3) * 0.16)
        sw.curve_tube(f"branch{i}", [(0.7, 0, 2.6), ((0.7 + tip[0]) * 0.5, tip[1] * 0.4, 2.95), tip], 0.022, bark, taper=0.4)
        tips.append(tip)
        # Aerial roots hang from the outer limbs toward the water.
        sw.curve_tube(
            f"air{i}",
            [(tip[0], tip[1], tip[2] - 0.1), (tip[0] + 0.05, tip[1], tip[2] - 0.9), (tip[0] - 0.04, tip[1] + 0.03, 0.15)],
            0.018,
            bark,
            taper=0.55,
        )
    canopy(tips, mats, 42, 0.20, -0.05)
    for k in range(170):
        ang = k * 2.399
        rad = 0.1 + (k % 9) * 0.08
        r3.leaf_card(f"leaf{200 + k}", (1.05 + math.sin(ang) * rad, math.cos(ang) * rad, 3.08 + (k % 5) * 0.07), (0.45, ang, 0.25), 0.30, mats[k % 3])
    finish("mangrove_2.glb")


def sapling():
    """Young mangrove: thin stem, few roots, open crown."""
    sw.reset()
    bark = bark_mat()
    mats = leaves()
    sw.curve_tube("trunk", [(0, 0, 0.02), (0.03, 0.02, 0.9), (-0.02, 0.01, 1.7)], 0.045, bark, taper=0.5)
    for i in range(5):
        a = i * math.tau / 5
        sw.curve_tube(
            f"root{i}",
            [(0, 0, 0.35), (math.sin(a) * 0.18, math.cos(a) * 0.18, 0.16), (math.sin(a) * 0.38, math.cos(a) * 0.38, 0.0)],
            0.016,
            bark,
            taper=0.5,
        )
    tips = [(math.sin(i) * 0.35, math.cos(i) * 0.32, 1.65 + (i % 2) * 0.08) for i in range(5)]
    for i, tip in enumerate(tips):
        sw.curve_tube(f"branch{i}", [(0, 0, 1.35), tip], 0.012, bark, taper=0.5)
    canopy(tips, mats, 22, 0.14, 0.0)
    for k in range(40):
        ang = k * 2.399
        rad = 0.06 + (k % 5) * 0.05
        r3.leaf_card(f"leaf{80 + k}", (math.sin(ang) * rad, math.cos(ang) * rad, 1.62 + (k % 3) * 0.05), (0.4, ang, 0.2), 0.18, mats[k % 3])
    finish("mangrove_3.glb")


def preview(path, cam, look, dest):
    r3.preview(path, cam, look, dest)


if __name__ == "__main__":
    os.makedirs("/tmp/saltwake-r3", exist_ok=True)
    red_mangrove()
    grey_mangrove()
    leaning_mangrove()
    sapling()
    preview(os.path.join(OUT, "mangrove_0.glb"), (5.4, -6.2, 2.6), (0.1, 0, 2.3), "/tmp/saltwake-r3/mangrove0.png")
    preview(os.path.join(OUT, "mangrove_1.glb"), (4.6, -5.2, 2.0), (0, 0, 1.5), "/tmp/saltwake-r3/mangrove1.png")
    preview(os.path.join(OUT, "mangrove_2.glb"), (5.6, -5.0, 2.2), (0.7, 0, 1.7), "/tmp/saltwake-r3/mangrove2.png")
    preview(os.path.join(OUT, "mangrove_3.glb"), (2.4, -2.8, 1.2), (0, 0, 0.9), "/tmp/saltwake-r3/mangrove3.png")
    print("mangroves done")
