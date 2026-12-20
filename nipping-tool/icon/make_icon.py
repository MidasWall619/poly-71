"""Draws the Nipping Tool app icon (1024x1024) and the macOS .iconset sizes.
Run: python3 make_icon.py   (needs: pip install cairocffi)"""
import math, os
import cairocffi as cairo

HERE = os.path.dirname(os.path.abspath(__file__))


def rounded_rect(cr, x, y, w, h, r):
    cr.new_sub_path()
    cr.arc(x + w - r, y + r, r, -math.pi / 2, 0)
    cr.arc(x + w - r, y + h - r, r, 0, math.pi / 2)
    cr.arc(x + r, y + h - r, r, math.pi / 2, math.pi)
    cr.arc(x + r, y + r, r, math.pi, 3 * math.pi / 2)
    cr.close_path()


def draw(cr, S=1024):
    cr.scale(S / 1024, S / 1024)

    # --- macOS-style tile: 824pt square with ~185 radius, centered, soft shadow ---
    x0, y0, w = 100, 100, 824
    for i in range(14, 0, -1):
        cr.set_source_rgba(0, 0, 0, 0.018)
        rounded_rect(cr, x0 - i * 0.6, y0 + 10 + i * 0.9, w + i * 1.2, w, 185 + i)
        cr.fill()
    rounded_rect(cr, x0, y0, w, w, 185)
    g = cairo.LinearGradient(0, y0, 0, y0 + w)
    g.add_color_stop_rgb(0, 0.36, 0.30, 0.98)   # violet
    g.add_color_stop_rgb(1, 0.10, 0.55, 0.95)   # azure
    cr.set_source(g)
    cr.fill_preserve()
    cr.save()
    cr.clip()
    # glossy top light
    hl = cairo.RadialGradient(512, 40, 40, 512, 40, 700)
    hl.add_color_stop_rgba(0, 1, 1, 1, 0.28)
    hl.add_color_stop_rgba(1, 1, 1, 1, 0)
    cr.set_source(hl)
    cr.paint()
    cr.restore()

    # --- dashed selection marquee ---
    mx, my, mw, mh = 238, 250, 548, 400
    cr.set_line_width(26)
    cr.set_line_cap(cairo.LINE_CAP_ROUND)
    cr.set_dash([2, 52], 0)
    cr.set_source_rgba(1, 1, 1, 0.95)
    rounded_rect(cr, mx, my, mw, mh, 30)
    cr.stroke()
    cr.set_dash([], 0)
    # corner handles
    for cx, cy in [(mx, my), (mx + mw, my), (mx, my + mh), (mx + mw, my + mh)]:
        cr.arc(cx, cy, 24, 0, 2 * math.pi)
        cr.set_source_rgb(1, 1, 1)
        cr.fill()

    # --- scissors, cutting along the bottom edge of the marquee ---
    px, py = 655, 650             # pivot sits on the dotted line
    tip_dir = math.radians(-172)  # blades run left along the line
    spread = math.radians(12)
    coral = (1.0, 0.43, 0.30)

    def blade(angle, color, shadow):
        L, Wb = 300, 64
        ux, uy = math.cos(angle), math.sin(angle)
        nx, ny = -uy, ux
        cr.move_to(px + nx * Wb / 2, py + ny * Wb / 2)
        cr.curve_to(px + ux * L * 0.45 + nx * Wb * 0.60, py + uy * L * 0.45 + ny * Wb * 0.60,
                    px + ux * L * 0.85 + nx * Wb * 0.30, py + uy * L * 0.85 + ny * Wb * 0.30,
                    px + ux * L, py + uy * L)
        cr.curve_to(px + ux * L * 0.80 - nx * Wb * 0.05, py + uy * L * 0.80 - ny * Wb * 0.05,
                    px + ux * L * 0.40 - nx * Wb * 0.25, py + uy * L * 0.40 - ny * Wb * 0.25,
                    px - nx * Wb / 2, py - ny * Wb / 2)
        cr.close_path()
        if shadow:
            cr.fill()
            return
        bg = cairo.LinearGradient(px - nx * 30, py - ny * 30, px + nx * 30, py + ny * 30)
        bg.add_color_stop_rgb(0, *color[0])
        bg.add_color_stop_rgb(1, *color[1])
        cr.set_source(bg)
        cr.fill()

    def handle(angle, shadow):
        ux, uy = math.cos(angle), math.sin(angle)
        cr.set_line_cap(cairo.LINE_CAP_ROUND)
        cr.set_line_width(46)
        cr.move_to(px, py)
        cr.line_to(px + ux * 70, py + uy * 70)
        if not shadow: cr.set_source_rgb(*coral)
        cr.stroke()
        cr.save()
        cr.translate(px + ux * 150, py + uy * 150)
        cr.rotate(angle)
        cr.scale(1.3, 1.0)
        cr.arc(0, 0, 58, 0, 2 * math.pi)
        cr.restore()
        cr.set_line_width(40)
        if not shadow: cr.set_source_rgb(*coral)
        cr.stroke()

    steel_a = ((1.0, 1.0, 1.0), (0.80, 0.84, 0.93))
    steel_b = ((0.92, 0.94, 0.99), (0.68, 0.72, 0.84))
    back = tip_dir + math.pi

    def scissors(shadow):
        handle(back + spread * 2.4, shadow)
        handle(back - spread * 2.4, shadow)
        blade(tip_dir - spread, steel_b, shadow)
        blade(tip_dir + spread, steel_a, shadow)

    cr.save()
    cr.translate(6, 16)
    cr.set_source_rgba(0.05, 0.05, 0.3, 0.28)
    scissors(True)
    cr.restore()
    scissors(False)

    # pivot screw
    cr.arc(px, py, 24, 0, 2 * math.pi)
    cr.set_source_rgb(0.25, 0.22, 0.55)
    cr.fill()
    cr.arc(px, py, 10, 0, 2 * math.pi)
    cr.set_source_rgb(0.88, 0.90, 0.99)
    cr.fill()


def render(size, path):
    surf = cairo.ImageSurface(cairo.FORMAT_ARGB32, size, size)
    cr = cairo.Context(surf)
    cr.set_antialias(cairo.ANTIALIAS_BEST)
    draw(cr, size)
    surf.write_to_png(path)


if __name__ == "__main__":
    render(1024, os.path.join(HERE, "AppIcon-1024.png"))
    iconset = os.path.join(HERE, "AppIcon.iconset")
    os.makedirs(iconset, exist_ok=True)
    for base in (16, 32, 128, 256, 512):
        render(base, os.path.join(iconset, f"icon_{base}x{base}.png"))
        render(base * 2, os.path.join(iconset, f"icon_{base}x{base}@2x.png"))
    print("done")
