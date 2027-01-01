"""Ships, boss and mothership for Blood Runner. Usage: blender -b --factory-startup --python-exit-code 1 -P build.py -- [name ...]"""
import math
import random
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Matrix

OUT = Path(__file__).parent / "out"
OUT.mkdir(exist_ok=True)
want = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
MATS: dict = {}


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    s = bpy.context.scene
    s.render.engine = "CYCLES"
    s.cycles.device = "CPU"
    s.cycles.samples = 48
    s.cycles.use_denoising = True
    s.render.film_transparent = True
    s.render.image_settings.color_mode = "RGBA"
    s.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("w")
    s.world = w
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (0.25, 0.35, 0.6, 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = 0.55
    for rot, color, power, angle in (((0.75, -0.55, 0), (1, 0.95, 0.85), 4.6, 0.03), ((-0.9, 0.9, 0), (0.3, 0.55, 1), 1.3, 0.2)):
        light = bpy.data.lights.new("sun", "SUN")
        light.energy, light.color, light.angle = power, color, angle
        o = bpy.data.objects.new("sun", light)
        o.rotation_euler = rot
        s.collection.objects.link(o)


def mat(name, color, metal=0.7, rough=0.35, glow=0.0, rust=0.0):
    if name in MATS:
        return MATS[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = (*color, 1)
    b.inputs["Metallic"].default_value = metal
    b.inputs["Roughness"].default_value = rough
    if glow:
        b.inputs["Emission Color"].default_value = (*color, 1)
        b.inputs["Emission Strength"].default_value = glow
    if rust:
        noise = nt.nodes.new("ShaderNodeTexNoise")
        noise.inputs["Scale"].default_value = 0.9
        noise.inputs["Detail"].default_value = 8
        ramp = nt.nodes.new("ShaderNodeValToRGB")
        ramp.color_ramp.elements[0].position = 0.5 - rust * 0.2
        ramp.color_ramp.elements[0].color = (*color, 1)
        ramp.color_ramp.elements[1].position = 0.62
        ramp.color_ramp.elements[1].color = (0.17, 0.045, 0.015, 1)
        coord = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(coord.outputs["Object"], noise.inputs["Vector"])
        nt.links.new(noise.outputs["Fac"], ramp.inputs["Fac"])
        nt.links.new(ramp.outputs["Color"], b.inputs["Base Color"])
    MATS[name] = m
    return m


def finish(bm, m, parent, bevel, smooth=False):
    me = bpy.data.meshes.new("m")
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    o = bpy.data.objects.new("o", me)
    me.materials.append(m)
    bpy.context.scene.collection.objects.link(o)
    o.parent = parent
    for p in me.polygons:
        p.use_smooth = smooth
    if bevel:
        mod = o.modifiers.new("b", "BEVEL")
        mod.width, mod.segments, mod.limit_method = bevel, 2, "ANGLE"
    return o


def prism(points, z0, z1, m, parent=None, top=0.85, bevel=0.06, mirror=False):
    """Polygon in the plane, pulled up and a little smaller at the top."""
    for sign in ((1, -1) if mirror else (1,)):
        bm = bmesh.new()
        cx = sum(p[0] for p in points) / len(points)
        cy = sum(p[1] for p in points) / len(points)
        low = [bm.verts.new((sign * x, y, z0)) for x, y in points]
        up = [bm.verts.new((sign * (cx + (x - cx) * top), cy + (y - cy) * top, z1)) for x, y in points]
        bm.faces.new(low)
        bm.faces.new(up)
        for i in range(len(points)):
            j = (i + 1) % len(points)
            bm.faces.new((low[i], low[j], up[j], up[i]))
        finish(bm, m, parent, bevel)


def box(x, y, w, h, z0, z1, m, parent=None, mirror=False, top=0.92):
    prism([(x - w / 2, y - h / 2), (x + w / 2, y - h / 2), (x + w / 2, y + h / 2), (x - w / 2, y + h / 2)], z0, z1, m, parent, top, 0.05, mirror)


def ball(x, y, z, sx, sy, sz, m, parent=None, mirror=False):
    for sign in ((1, -1) if mirror else (1,)):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=32, v_segments=16, radius=1, matrix=Matrix.Translation((sign * x, y, z)) @ Matrix.Diagonal((sx, sy, sz, 1)))
        finish(bm, m, parent, 0, True)


def tube(x, y, z, r, length, m, parent=None, mirror=False, r2=None, up=False):
    for sign in ((1, -1) if mirror else (1,)):
        bm = bmesh.new()
        turn = Matrix.Identity(4) if up else Matrix.Rotation(math.pi / 2, 4, "X")
        bmesh.ops.create_cone(bm, cap_ends=True, segments=24, radius1=r, radius2=r if r2 is None else r2, depth=length,
                              matrix=Matrix.Translation((sign * x, y, z)) @ turn)
        finish(bm, m, parent, 0.03)


def empty():
    e = bpy.data.objects.new("e", None)
    bpy.context.scene.collection.objects.link(e)
    return e


def shot(name, width, height, px_w, px_h):
    s = bpy.context.scene
    if not s.camera:
        cam = bpy.data.cameras.new("c")
        cam.type = "ORTHO"
        cam.clip_end = 500
        s.camera = bpy.data.objects.new("c", cam)
        s.camera.location = (0, 0, 100)
        s.collection.objects.link(s.camera)
    s.camera.data.ortho_scale = max(width, height)
    s.render.resolution_x, s.render.resolution_y = px_w, px_h
    s.render.filepath = str(OUT / f"{name}.png")
    bpy.ops.render.render(write_still=True)


def player():
    reset()
    r = empty()
    white, red, dark = mat("white", (0.75, 0.78, 0.84), 0.5, 0.28), mat("red", (0.62, 0.012, 0.03), 0.45, 0.25), mat("dark", (0.05, 0.06, 0.09))
    glass, fire = mat("glass", (0.02, 0.35, 0.75), 0.2, 0.05, 0.6), mat("fire", (0.2, 0.75, 1), 0, 0.5, 6)
    prism([(0, 3.1), (0.42, 1.6), (0.72, -0.6), (0.62, -2.2), (-0.62, -2.2), (-0.72, -0.6), (-0.42, 1.6)], -0.3, 0.62, white, r, 0.55)
    prism([(0.5, 1.0), (2.75, -1.15), (2.85, -2.1), (1.5, -1.75), (0.5, -1.9)], -0.18, 0.2, red, r, 0.9, mirror=True)
    prism([(0.95, 0.15), (1.5, -0.4), (1.5, -1.5), (0.95, -1.5)], 0.1, 0.4, white, r, 0.8, mirror=True)
    prism([(0.35, -1.0), (0.62, -1.9), (0.75, -2.7), (0.42, -2.3)], 0.3, 1.15, red, r, 0.7, mirror=True)
    ball(0, 0.75, 0.48, 0.3, 0.85, 0.34, glass, r)
    tube(2.72, -0.75, 0.1, 0.1, 1.9, dark, r, True)
    tube(0.9, 0.55, 0.12, 0.09, 1.3, dark, r, True)
    tube(0.42, -2.3, 0.15, 0.3, 0.7, dark, r, True)
    tube(0.42, -2.68, 0.15, 0.2, 0.08, fire, r, True)
    for i, a in enumerate((-36, -18, 0, 18, 36)):
        r.rotation_euler = (0, math.radians(a), 0)
        shot(f"player{i}", 6.4, 6.4, 192, 192)


def scout():
    reset()
    r = empty()
    rust, dark, eye = mat("rust", (0.55, 0.2, 0.05), 0.6, 0.45, rust=0.8), mat("dark", (0.06, 0.05, 0.05)), mat("eye", (1, 0.45, 0.05), 0, 0.5, 5)
    ball(0, 0, 0, 0.85, 0.85, 0.6, rust, r)
    for k in range(3):
        a = k * math.tau / 3
        c, s = math.cos(a), math.sin(a)
        prism([(c * x - s * y, s * x + c * y) for x, y in ((0.6, -0.5), (1.95, -0.15), (2.0, 0.75), (1.4, 0.35), (0.6, 0.5))], -0.15, 0.3, rust, r, 0.8)
    tube(0, 0, 0.5, 0.45, 0.3, dark, r, up=True)
    ball(0, 0, 0.62, 0.28, 0.28, 0.2, eye, r)
    for i in range(6):
        r.rotation_euler = (0, 0, -i * math.tau / 18)
        shot(f"scout{i}", 4.6, 4.6, 138, 138)


def fighter():
    reset()
    steel, rust, dark = mat("steel", (0.3, 0.33, 0.3), 0.7, 0.4, rust=0.35), mat("rust", (0.6, 0.24, 0.05), 0.6, 0.4, rust=0.7), mat("dark", (0.05, 0.05, 0.06))
    glow, glass = mat("glow", (1, 0.3, 0.04), 0, 0.5, 6), mat("glass", (0.9, 0.5, 0.05), 0.2, 0.1, 1.2)
    prism([(0, -2.3), (0.5, -1.2), (0.6, 1.5), (-0.6, 1.5), (-0.5, -1.2)], -0.2, 0.6, steel, None, 0.6)
    prism([(0.45, 0.6), (1.5, 1.2), (2.3, -1.9), (1.65, -0.8), (0.45, -0.7)], -0.15, 0.28, rust, mirror=True)
    ball(0, -0.7, 0.45, 0.27, 0.6, 0.28, glass)
    tube(1.45, 0.3, 0.2, 0.26, 1.5, dark, mirror=True)
    tube(0.3, 1.75, 0.15, 0.25, 0.5, dark, mirror=True)
    tube(0.3, 2.02, 0.15, 0.17, 0.08, glow, mirror=True)
    shot("fighter", 5.2, 5.2, 156, 156)


def heavy():
    reset()
    rust, steel, dark = mat("rust", (0.5, 0.2, 0.06), 0.6, 0.45, rust=0.8), mat("steel", (0.28, 0.3, 0.34), 0.8, 0.35), mat("dark", (0.04, 0.04, 0.05))
    glow = mat("glow", (1, 0.35, 0.05), 0, 0.5, 5)
    prism([(-1.2, -2.9), (1.2, -2.9), (2.3, -1.2), (2.3, 1.7), (1.3, 2.8), (-1.3, 2.8), (-2.3, 1.7), (-2.3, -1.2)], -0.5, 0.5, rust, None, 0.85)
    prism([(2.1, -1.8), (3.5, -1.0), (3.5, 1.3), (2.1, 1.9)], -0.3, 0.7, steel, None, 0.8, mirror=True)
    prism([(-0.8, -1.9), (0.8, -1.9), (1.1, 0.9), (-1.1, 0.9)], 0.4, 1.1, steel, None, 0.75)
    for y in (-0.6, 0.0, 0.6):
        box(2.8, y, 0.9, 0.24, 0.6, 0.8, dark, mirror=True)
        box(1.55, y + 0.3, 0.5, 0.2, 0.4, 0.62, dark, mirror=True)
    ball(0, -0.6, 1.05, 0.5, 0.5, 0.25, glow)
    tube(0.55, -2.9, 0.3, 0.2, 1.1, dark, mirror=True)
    tube(0.8, 2.75, 0.2, 0.42, 0.6, dark, mirror=True)
    tube(0.8, 3.08, 0.2, 0.3, 0.08, glow, mirror=True)
    shot("heavy", 7.6, 7.6, 228, 228)


def turret():
    reset()
    steel, dark, glow = mat("steel", (0.3, 0.34, 0.42), 0.7, 0.4, rust=0.25), mat("dark", (0.05, 0.05, 0.07)), mat("glow", (1, 0.3, 0.05), 0, 0.5, 5)
    prism([(2.1 * math.cos(a), 2.1 * math.sin(a)) for a in (math.tau * (i + 0.5) / 8 for i in range(8))], -0.5, 0.15, steel, None, 0.85)
    tube(0, 0, 0.2, 1.35, 0.3, dark, up=True)
    shot("turret", 5, 5, 150, 150)
    reset()
    steel, dark, glow = mat("rust", (0.55, 0.22, 0.05), 0.6, 0.4, rust=0.6), mat("dark", (0.05, 0.05, 0.07)), mat("glow", (1, 0.3, 0.05), 0, 0.5, 5)
    ball(0, 0, 0.3, 1.0, 1.0, 0.7, steel)
    tube(0.3, -1.3, 0.55, 0.16, 1.7, dark, mirror=True)
    ball(0, 0.15, 0.85, 0.3, 0.3, 0.2, glow)
    shot("gun", 5, 5, 150, 150)


def boss():
    for part in ("body", "claw"):
        reset()
        rust, deep = mat("rust", (0.72, 0.2, 0.03), 0.55, 0.38, rust=0.55), mat("deep", (0.35, 0.08, 0.02), 0.6, 0.45, rust=0.6)
        steel, dark, glow = mat("steel", (0.32, 0.34, 0.38), 0.85, 0.3), mat("dark", (0.04, 0.04, 0.05)), mat("glow", (1, 0.35, 0.05), 0, 0.5, 6)
        if part == "claw":
            tube(0, 2.0, 0.3, 0.45, 2.6, steel)
            ball(0, 0.5, 0.35, 0.8, 0.8, 0.6, deep)
            prism([(-0.9, 0.5), (-1.7, -1.0), (-1.3, -3.2), (-0.15, -3.9), (-0.55, -2.4), (-0.3, -1.1), (0.3, -0.2)], 0, 1.0, rust, None, 0.8, 0.12)
            prism([(0.9, 0.5), (1.6, -0.8), (1.5, -2.6), (0.5, -3.5), (0.7, -2.2), (0.35, -1.2), (-0.1, -0.2)], 0, 0.9, rust, None, 0.8, 0.12)
            tube(0, 0.1, 0.9, 0.35, 0.5, steel, up=True)
            shot("claw", 9, 9, 234, 234)
            continue
        for i, (y, a) in enumerate(((1.9, 0.5), (0.9, 0.2), (-0.2, -0.1))):
            d = (math.cos(a), math.sin(a))
            n = (-d[1], d[0])
            p0, p1 = (4.2, y), (4.2 + d[0] * 3.3, y + d[1] * 3.3)
            p2 = (p1[0] + 1.1, p1[1] - 1.9)
            prism([(p0[0] + n[0] * 0.4, p0[1] + n[1] * 0.4), (p1[0] + n[0] * 0.3, p1[1] + n[1] * 0.3), (p1[0] - n[0] * 0.3, p1[1] - n[1] * 0.3), (p0[0] - n[0] * 0.4, p0[1] - n[1] * 0.4)], -0.4, 0.3, deep, None, 0.9, mirror=True)
            prism([(p1[0] - 0.3, p1[1] + 0.3), (p1[0] + 0.35, p1[1] + 0.2), p2, (p2[0] - 0.25, p2[1] + 0.1)], -0.4, 0.15, steel, None, 0.9, mirror=True)
            ball(p1[0], p1[1], 0, 0.42, 0.42, 0.35, steel, mirror=True)
        ball(0, 0.4, 0, 5.4, 3.5, 1.5, rust)
        prism([(-2.9, 2.5), (2.9, 2.5), (3.6, 0.6), (2.2, -1.3), (-2.2, -1.3), (-3.6, 0.6)], 1.0, 1.75, deep, None, 0.8, 0.12)
        for x in (0.9, 2.1):
            box(x, 1.3, 0.75, 1.3, 1.6, 1.95, dark, mirror=True)
            box(x, 1.3, 0.5, 0.95, 1.9, 2.0, glow, mirror=True)
        for k in range(7):
            a = math.radians(200 + k * 23.3)
            ball(4.5 * math.cos(a), 0.4 + 2.8 * math.sin(a), 0.85, 0.2, 0.2, 0.18, steel)
        tube(1.25, -3.1, 0.9, 0.28, 1.6, steel, mirror=True)
        ball(1.25, -3.9, 1.0, 0.72, 0.72, 0.62, mat("eye", (0.85, 0.85, 0.8), 0.1, 0.15), mirror=True)
        ball(1.25, -4.2, 1.45, 0.34, 0.34, 0.25, glow, mirror=True)
        tube(0, -2.9, 0.5, 0.6, 1.5, dark)
        tube(0, -3.6, 0.5, 0.42, 0.15, glow)
        shot("boss", 19, 19, 494, 494)


def ground():
    """The huge mothership to fly across. Space is left above and below so that it can repeat."""
    reset()
    rng = random.Random(5)
    hull, plate, deep = mat("hull", (0.1, 0.13, 0.2), 0.55, 0.5), mat("plate", (0.17, 0.21, 0.3), 0.6, 0.45, rust=0.12), mat("deep", (0.03, 0.035, 0.06), 0.4, 0.6)
    light, rust, lamp, cool = mat("light", (0.32, 0.37, 0.48), 0.6, 0.4), mat("rust", (0.38, 0.14, 0.05), 0.5, 0.5, rust=0.8), mat("lamp", (1, 0.4, 0.06), 0, 0.5, 5), mat("cool", (0.1, 0.6, 1), 0, 0.5, 4)
    side = [(10, 88), (15, 80), (15, 62), (21, 55), (21, 30), (17, 24), (17, 6), (22, -2), (22, -34), (16, -42), (16, -60), (19, -66), (19, -82), (8, -90)]
    prism(side + [(-x, y) for x, y in reversed(side)], -3, 0, hull, None, 0.985, 0.25)

    def half(y):
        for (x1, y1), (x2, y2) in zip(side, side[1:]):
            if y2 <= y <= y1:
                return x1 + (x2 - x1) * (y1 - y) / (y1 - y2)
        return 0

    y = 84.0
    while y > -86:
        h = rng.choice((4, 6, 6, 8))
        limit = min(half(y), half(y - h)) - 1.2
        x = 1.6
        while x < limit - 1:
            w = min(rng.choice((2.5, 4, 5.5, 7)), limit - x)
            if w > 1 and rng.random() < 0.9:
                z = rng.choice((0.4, 0.7, 1.1, 1.8))
                box(x + w / 2, y - h / 2, w - 0.35, h - 0.35, 0, z, rng.choice((plate, plate, plate, light, hull, rust)), mirror=True, top=0.95)
                kind = rng.random()
                cx, cy = x + w / 2, y - h / 2
                if kind < 0.25 and w > 2.4:
                    for k in range(int(h / 1.1)):
                        box(cx, y - 0.8 - k * 1.1, w * 0.65, 0.45, z - 0.1, z + 0.3, deep, mirror=True)
                elif kind < 0.42 and w > 2.4:
                    r = min(w, h) * 0.3
                    tube(cx, cy, z + 0.4, r, 0.9, light, mirror=True, up=True)
                    tube(cx, cy, z + 0.75, r * 0.65, 0.4, deep, mirror=True, up=True)
                elif kind < 0.58 and w > 2.4:
                    ball(cx, cy, z, min(w, h) * 0.3, min(w, h) * 0.3, 1.3, light, mirror=True)
                elif kind < 0.75:
                    tube(cx, cy, z + 0.35, 0.35, h * 0.75, light, mirror=True)
                    tube(cx + 0.9, cy, z + 0.35, 0.35, h * 0.75, rust, mirror=True) if w > 3 else None
                elif kind < 0.9:
                    for k in range(3):
                        box(cx - w * 0.25 + k * w * 0.25, cy, 0.4, 0.4, z, z + 0.25, rng.choice((lamp, cool)), mirror=True)
            x += w
        y -= h
    box(0, -2, 2.4, 168, -0.2, 0.15, deep)
    for k in range(40):
        box(0, 80 - k * 4.2, 0.6, 0.9, 0.1, 0.35, cool if k % 4 else lamp)
    for cy in (46, -18, -74):
        prism([(-6, cy - 7), (6, cy - 7), (8, cy), (5, cy + 8), (-5, cy + 8), (-8, cy)], 0, 3.2, light, None, 0.75, 0.25)
        prism([(-3, cy - 4), (3, cy - 4), (3.5, cy + 3), (-3.5, cy + 3)], 3, 5, plate, None, 0.75, 0.2)
        box(0, cy - 3.6, 3.6, 0.5, 4.2, 4.7, lamp)
        tube(5.2, cy + 1, 3.0, 0.8, 7, rust, mirror=True)
    shot("ground", 48, 192, 768, 3072)


JOBS = {"player": player, "scout": scout, "fighter": fighter, "heavy": heavy, "turret": turret, "boss": boss, "ground": ground}
for name in want or JOBS:
    JOBS[name]()
