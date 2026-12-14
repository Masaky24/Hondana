"""Yomu-Mihon logo: one geometry, written as SVG (UI) and rendered to a Windows .ico (build).

Usage:
  python make_icon.py --svg desktop/ui/icon.svg
  python make_icon.py --ico <target>/YomuMihon.ico    (needs Pillow)
"""
import argparse

SIZE = 256
TOP, BOTTOM = "#7b61ff", "#f2a7cf"      # background gradient, top-left to bottom-right
PAGE, PANEL, RIBBON = "#ffffff", "#d8cfff", "#4b2fc9"

# Cubic paths in a 256 unit box: (start, [(c1, c2, end), ...]); straight lines use c1=c2=start/end.
LEFT_PAGE = ((36, 92), [((66, 74), (100, 76), (124, 96)),
                        ((124, 96), (124, 200), (124, 200)),
                        ((100, 182), (66, 180), (36, 196)),
                        ((36, 196), (36, 92), (36, 92))])
RIGHT_PAGE = ((SIZE - 36, 92), [((SIZE - x, y) for x, y in seg) for seg in [
    ((66, 74), (100, 76), (124, 96)), ((124, 96), (124, 200), (124, 200)),
    ((100, 182), (66, 180), (36, 196)), ((36, 196), (36, 92), (36, 92))]])
RIGHT_PAGE = (RIGHT_PAGE[0], [tuple(seg) for seg in RIGHT_PAGE[1]])
PANELS = [(54, 106, 108, 140, 7), (54, 147, 78, 178, 6), (84, 147, 108, 178, 6)]
RIBBON_SHAPE = [(170, 58), (194, 58), (194, 138), (182, 127), (170, 138)]


def path_d(path):
    (x, y), segs = path
    d = f"M{x} {y}"
    for c1, c2, end in segs:
        d += f"C{c1[0]} {c1[1]} {c2[0]} {c2[1]} {end[0]} {end[1]}"
    return d + "Z"


def svg():
    panels = "".join(f'<rect x="{a}" y="{b}" width="{c - a}" height="{d - b}" rx="{r}" fill="{PANEL}"/>' for a, b, c, d, r in PANELS)
    ribbon = " ".join(f"{x},{y}" for x, y in RIBBON_SHAPE)
    return f'''<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {SIZE} {SIZE}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="{TOP}"/><stop offset="1" stop-color="{BOTTOM}"/></linearGradient></defs>
  <rect width="{SIZE}" height="{SIZE}" rx="60" fill="url(#g)"/>
  <path d="{path_d(LEFT_PAGE)}" fill="{PAGE}"/>
  <path d="{path_d(RIGHT_PAGE)}" fill="{PAGE}"/>
  {panels}
  <polygon points="{ribbon}" fill="{RIBBON}"/>
</svg>
'''


def sample(path, scale, steps=48):
    (x, y), segs = path
    points, start = [(x * scale, y * scale)], (x, y)
    for c1, c2, end in segs:
        for i in range(1, steps + 1):
            t = i / steps
            u = 1 - t
            px = u ** 3 * start[0] + 3 * u * u * t * c1[0] + 3 * u * t * t * c2[0] + t ** 3 * end[0]
            py = u ** 3 * start[1] + 3 * u * u * t * c1[1] + 3 * u * t * t * c2[1] + t ** 3 * end[1]
            points.append((px * scale, py * scale))
        start = end
    return points


def render(size):
    from PIL import Image, ImageChops, ImageDraw
    scale = 4 * size / SIZE
    big = round(size * 4)
    vertical = Image.linear_gradient("L").resize((big, big))
    horizontal = vertical.transpose(Image.Transpose.ROTATE_90)
    ramp = ImageChops.add(vertical, horizontal, scale=2)  # 0 at top-left, 255 at bottom-right
    background = Image.composite(Image.new("RGBA", (big, big), BOTTOM), Image.new("RGBA", (big, big), TOP), ramp)
    mask = Image.new("L", (big, big), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, big - 1, big - 1), radius=round(60 * scale), fill=255)
    image = Image.new("RGBA", (big, big), (0, 0, 0, 0))
    image.paste(background, (0, 0), mask)
    draw = ImageDraw.Draw(image)
    draw.polygon(sample(LEFT_PAGE, scale), fill=PAGE)
    draw.polygon(sample(RIGHT_PAGE, scale), fill=PAGE)
    for a, b, c, d, r in PANELS:
        draw.rounded_rectangle((a * scale, b * scale, c * scale, d * scale), radius=r * scale, fill=PANEL)
    draw.polygon([(x * scale, y * scale) for x, y in RIBBON_SHAPE], fill=RIBBON)
    return image.resize((size, size), Image.LANCZOS)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--svg")
    parser.add_argument("--ico")
    parser.add_argument("--png")
    args = parser.parse_args()
    if args.svg:
        with open(args.svg, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(svg())
    if args.ico:
        sizes = [16, 20, 24, 32, 40, 48, 64, 128, 256]
        images = [render(size) for size in sizes]
        images[-1].save(args.ico, format="ICO", sizes=[(s, s) for s in sizes], append_images=images[:-1])
    if args.png:
        render(512).save(args.png)


if __name__ == "__main__":
    main()
