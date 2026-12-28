"""Render the JustPlay app icons with Pillow. Run from the project root."""

from pathlib import Path
from PIL import Image, ImageDraw


def symbol(size, scale):
    mask = Image.new('L', (size, size))
    draw = ImageDraw.Draw(mask)

    def point(x, y):
        return tuple(round(size * (0.5 + scale * (v / 512 - 0.5))) for v in (x, y))

    def path(start, segments, fill):
        x, y = start
        points = [point(x, y)]
        for segment in segments:
            if len(segment) == 6:
                a, b, c, d, e, f = segment
                for i in range(1, 65):
                    t = i / 64
                    u = 1 - t
                    points.append(point(
                        u**3*x + 3*u*u*t*a + 3*u*t*t*c + t**3*e,
                        u**3*y + 3*u*u*t*b + 3*u*t*t*d + t**3*f,
                    ))
            x, y = segment[-2:]
            points.append(point(x, y))
        draw.polygon(points, fill)

    # A single eighth note with a play button cut out of its head.
    path((239, 325), [
        (239, 101), (239, 77, 260, 63, 283, 71),
        (388, 109), (409, 117, 421, 135, 421, 157),
        (421, 207), (421, 218, 412, 224, 402, 220),
        (304, 184), (304, 325),
    ], 255)
    draw.ellipse([point(80, 213), point(304, 437)], fill=255)
    path((160, 275), [
        (160, 264, 169, 259, 179, 265),
        (258, 314), (267, 320, 267, 330, 258, 336),
        (179, 385), (169, 391, 160, 386, 160, 375),
    ], 0)
    return mask


def render(name, size, maskable=False, rounded=True):
    side = 4 * size
    image = Image.new('RGB', (side, side))
    draw = ImageDraw.Draw(image)
    for y in range(side):
        t = y / (side - 1)
        draw.line((0, y, side, y), fill=(round(217 - 36*t), round(255 - 15*t), round(130 - 59*t)))
    image.paste('#16171b', mask=symbol(side, 0.8 if maskable else 1))
    if rounded:
        corners = Image.new('L', image.size)
        ImageDraw.Draw(corners).rounded_rectangle((0, 0, side-1, side-1), side * 0.225, fill=255)
        image.putalpha(corners)
    image.resize((size, size), Image.Resampling.LANCZOS).save(Path('public') / name, optimize=True)


if __name__ == '__main__':
    render('icon-192.png', 192)
    render('icon-512.png', 512)
    render('icon-mask.png', 512, maskable=True, rounded=False)
    render('apple-touch-icon.png', 180, rounded=False)
    render('favicon.png', 32)
