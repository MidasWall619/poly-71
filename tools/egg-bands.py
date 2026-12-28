# Usage: EGG_REF=<picture> python3 tools/egg-bands.py
#        EGG_REF=<picture> EGG_ICON=1 EGG_K=40 EGG_CRACK=0 python3 tools/egg-bands.py   (the app icon's strip, without the crack, into scratch/)
# Makes the colours of the "Form" in the top bar from the unwrapped spectrum Easter egg painting (not kept in the repo):
#   src/app/egg-spin.svg   the painting scrolling left to right along its bands, as if the egg were turning (the app
#                          while running); the painting is the egg's whole way round, so it repeats without a seam
#   src/app/egg-still.svg  the same at its starting place, the crack in the "o" (reduced motion, the still wordmark)
# Steps: the painting's engraved lines and zigzag are taken out (the crack too: it is drawn back as a wiggly line along its path); its red band is drawn taller and redder so the red
# at the F balances the violet and magenta at the m; the colours are bent so they flow around the white crack; the
# crack's path is traced from the painting and drawn back on as a thin white wiggly line; the result is one turn of the egg as a
# strip, which the SVG lays along the 33 degree tilt and slides along by one strip length per loop.
import cv2, numpy as np, math, os, base64
REF = os.environ.get('EGG_REF', 'egg-unwrapped.jpg')
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'src', 'app')
BOX_W, BOX_H = 50.78, 26.0        # the "Form" box in the top bar, px (Fredoka 22 px; letters on rows 5 to 21)
CX, CY = 22.0, 13.0                # where the crack's middle sits at the start: the middle of the "o"
TILT, TURN_S = 33.0, 16            # the bands' tilt (rising to the right), seconds per turn of the egg
K = int(os.environ.get('EGG_K', 6))  # strip pixels per px; EGG_ICON=1 with a big K makes the app icon's strip instead
CRACK = os.environ.get('EGG_CRACK', '1') != '0'  # EGG_CRACK=0: no crack, and the colours don't part (the app icon)
PUSH, SIG = (22.0 if CRACK else 0.0), 30.0  # how far the colours part around the crack, and how far that reaches (painting px)
RED_ROWS, RED_STRETCH = 23, 2.2    # the painting's top red band, and how much taller it is drawn
WIGGLES, SEED, SIZE = 4, 5, 4.0   # the crack: about how many waves along it, the seed for its randomness, how tall
UP, DOWN = 14.0, 16.0              # px from the crack to the top of the red, and to the bottom of the magenta

im = cv2.imread(REF)[13:245]; ph, pw = im.shape[:2]
hsv = cv2.cvtColor(im, cv2.COLOR_BGR2HSV); H, S, V = [hsv[..., i].astype(int) for i in range(3)]

# 1. the crack's path, traced from its white pixels column by column: the zigzag's corners
white = ((S < 60) & (V > 215)).astype(np.uint8); white[:95] = 0; white[140:] = 0; white[:, 400:] = 0
n, lab, st, _ = cv2.connectedComponentsWithStats(white); big = max(range(1, n), key=lambda i: st[i, 4]); cr = lab == big
xs = [x for x in range(pw) if cr[:, x].any()]
top = np.array([np.nonzero(cr[:, x])[0].min() for x in xs], float); bot = np.array([np.nonzero(cr[:, x])[0].max() for x in xs], float)
mid = cv2.GaussianBlur(((top + bot) / 2).reshape(1, -1), (0, 0), 1.2).ravel()
# the crack drawn as a wiggly line along that path: a sine with a second, faster one and a slowly wandering size
# laid on it, from a fixed random seed so every build draws the same line; it tapers to nothing at both ends
rng = np.random.default_rng(SEED)
xw = np.linspace(xs[0], xs[-1], 600)
centre = np.interp(xw, xs, cv2.GaussianBlur(mid.reshape(1, -1), (0, 0), 25).ravel())
half = np.full_like(xw, ((bot - top) / 2).mean())          # the traced crack's average half-height
t = (xw - xw[0]) / (xw[-1] - xw[0])
wander = 1 + 0.35 * np.sin(2 * np.pi * (1.3 * t + rng.random())) + 0.2 * np.sin(2 * np.pi * (2.9 * t + rng.random()))
f1, f2 = WIGGLES * (0.9 + 0.2 * rng.random()), WIGGLES * (2.2 + 0.6 * rng.random())
wave = np.sin(2 * np.pi * (f1 * t + rng.random())) + 0.25 * np.sin(2 * np.pi * (f2 * t + rng.random()))
wave += 0.4 * np.convolve(rng.standard_normal(len(t)), np.hanning(61) / np.hanning(61).sum(), "same")
taper = np.sin(np.pi * t) ** 0.3
P = np.c_[xw, centre + SIZE * half * wander * wave / 1.4 * taper]

# 2. the colours without the lines
line = ((S < 110) & (V > 150)) | ((H >= 14) & (H <= 32) & (S < 170) & (V > 170) & (S > 60)) | (V < 45)
line = cv2.dilate(line.astype(np.uint8), np.ones((3, 3), np.uint8)) | cv2.dilate(cr.astype(np.uint8), np.ones((7, 7), np.uint8))
# (worked on three copies side by side so the left and right edges, which meet round the egg, join smoothly)
clean = cv2.inpaint(np.hstack([im] * 3), np.hstack([line] * 3), 6, cv2.INPAINT_TELEA); clean = cv2.medianBlur(clean, 9)
clean = cv2.GaussianBlur(clean, (0, 0), sigmaX=6, sigmaY=1.5)[:, pw:2 * pw]

# 3. the red band taller and redder (its orange-red moved to the egg's red at the very top)
red = cv2.resize(clean[:RED_ROWS], (pw, int(RED_ROWS * RED_STRETCH)), interpolation=cv2.INTER_LINEAR)
rh = cv2.cvtColor(red, cv2.COLOR_BGR2HSV); rh[..., 0] = np.where(rh[..., 0] < 20, (rh[..., 0].astype(int) * 0.25).astype(np.uint8), rh[..., 0])
red = cv2.cvtColor(rh, cv2.COLOR_HSV2BGR)
grow = red.shape[0] - RED_ROWS
clean = np.vstack([red, clean[RED_ROWS:]]).astype(np.float32); P = P + [0, grow]; ph = clean.shape[0]

# 4. flow around the crack: each side pushed away, strongest at the crack, a clean split along it, soft past its ends
cyc = np.interp(np.arange(pw), P[:, 0], P[:, 1])
yy, xx = np.mgrid[0:ph, 0:pw].astype(np.float32)
t = np.clip((xx - P[0, 0]) / (P[-1, 0] - P[0, 0]), 0, 1)       # 0 to 1 along the crack
reach = np.sin(np.pi * t) ** 0.8                                 # the parting is widest mid-crack and closes at its ends
side = -np.tanh((yy - cyc[None, :]) / 2.0)
warped = cv2.remap(clean, xx, (yy + side * PUSH * reach * np.exp(-((yy - cyc[None, :]) / SIG) ** 2)).astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)

# 5. the strip: one turn of the egg along the bands, centred across them on the crack. Above the crack (red to
#    green) and below it (cyan to magenta) each get their own height, so that at the start red reaches into the F
#    as far as violet and magenta reach into the m. It is tall enough to cover the box at the tilt.
a = math.radians(TILT)
T = BOX_W * math.cos(a) + BOX_H * math.sin(a)          # one turn of the egg, px along the bands
sx = T / pw * K
# past the painting's top and bottom the strip carries on in each edge band's average colour (the edge rows
# themselves vary along the egg, and repeated they would make streaks)
EXT, FADE = 400, 12
topc = warped[:FADE].mean(axis=(0, 1)); botc = warped[-FADE:].mean(axis=(0, 1))
f = np.linspace(0, 1, FADE, dtype=np.float32)[:, None, None]
warped = warped.copy()
warped[:FADE] = warped[:FADE] * f + topc * (1 - f)              # the outermost rows ease into the average
warped[-FADE:] = warped[-FADE:] * f[::-1] + botc * (1 - f[::-1])
warped = np.vstack([np.broadcast_to(topc, (EXT, pw, 3)), warped, np.broadcast_to(botc, (EXT, pw, 3))]).astype(np.float32)
P = P + [0, EXT]; ph = warped.shape[0]
cx0, cy0 = P[:, 0].mean(), P[:, 1].mean()
sa, sb = UP * K / (cy0 - EXT), DOWN * K / (ph - EXT - cy0)
R = math.ceil(max(math.hypot(x - CX, y - CY) for x in (0, BOX_W) for y in (0, BOX_H))) + 1
LAP = 0.5                                              # px each tile overlaps the next, so no hairline shows between
SW, SH = round((T + LAP) * K), 2 * R * K
v, u = np.mgrid[0:SH, 0:SW].astype(np.float32)
mx = np.mod(u / sx + cx0, pw)                          # the strip starts at the crack's middle and wraps round the egg
my = np.where(v < SH / 2, cy0 + (v - SH / 2) / sa, cy0 + (v - SH / 2) / sb)
strip = cv2.remap(warped, mx.astype(np.float32), my.astype(np.float32), cv2.INTER_LINEAR, borderMode=cv2.BORDER_REPLICATE)
for shift in (0, pw) if CRACK else ():                 # the crack sits across the strip's start, so it is drawn twice:
    Q = np.c_[(P[:, 0] - cx0 + shift) * sx, SH / 2 + (P[:, 1] - cy0) * np.where(P[:, 1] < cy0, sa, sb)]   # its right half at the start, its left half at the end
    cv2.polylines(strip, [np.round(Q * 16).astype(np.int32)], False, (255, 255, 250), max(2, round(K / 3)), cv2.LINE_AA, shift=4)
if os.environ.get('EGG_ICON'):
    # the app icon's strip: a PNG for tools/icons/make.ts, with where the crack's middle is and the strip's length
    out = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'scratch')
    os.makedirs(out, exist_ok=True)
    cv2.imwrite(os.path.join(out, 'egg-strip.png'), np.clip(strip, 0, 255).astype(np.uint8))
    open(os.path.join(out, 'egg-strip.json'), 'w').write(f'{{"K": {K}, "T": {T:.4f}, "W": {SW}, "H": {SH}, "up": {UP}, "down": {DOWN}}}')
    raise SystemExit(0)
ok, webp = cv2.imencode('.webp', np.clip(strip, 0, 255).astype(np.uint8), [cv2.IMWRITE_WEBP_QUALITY, 88])
href = 'data:image/webp;base64,' + base64.b64encode(webp.tobytes()).decode()

def svg(moving):
    slide = (f'<animateTransform attributeName="transform" type="translate" from="0 0" to="{T:.4f} 0" '
             f'dur="{TURN_S}s" repeatCount="indefinite"/>') if moving else ''
    tiles = ''.join(f'<use href="#t" x="{CX + k * T:.4f}"/>' for k in (-2, -1, 0, 1))
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {BOX_W:g} {BOX_H:g}" preserveAspectRatio="none">'
            f'<defs><image id="t" href="{href}" y="{CY - R:g}" width="{T + LAP:.4f}" height="{2 * R}" preserveAspectRatio="none"/></defs>'
            f'<g transform="rotate({-TILT:g} {CX:g} {CY:g})"><g>{slide}{tiles}</g></g></svg>')
for name, moving in (('egg-spin.svg', True), ('egg-still.svg', False)):
    open(os.path.join(OUT, name), 'w').write(svg(moving))
print('strip', SW, 'x', SH, 'px,', len(webp), 'bytes')
