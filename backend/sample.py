"""Writes a 1:100 sample flat with exactly known dimensions. Usage: python sample.py out.pdf"""
import sys

PT, OX, OY, H = 72 / 2.54, 8, 5, 595  # points per metre at 1:100, origin on the page in metres
# horizontal?, axis, start, end, thickness, gaps as (kind, centre, width), all in metres
WALLS = [
    (1, 0, 0, 10, .3, [("window", 3, 2), ("window", 8, 1.5)]),
    (1, 8, 0, 10, .3, [("door", 3, 1)]),
    (0, 0, 0, 8, .3, [("window", 2.5, 1.5)]),
    (0, 10, 0, 8, .3, [("window", 6, 1)]),
    (0, 6, 0, 8, .15, [("door", 2.5, .9), ("door", 6.5, .8)]),
    (1, 5, 0, 6, .15, [("door", 2, .9)]),
    (1, 4, 6, 10, .15, []),
]
LABELS = [("Wohnen", 2.5, 2.5), ("Küche", 4.3, 6.5), ("Schlafen", 8, 2), ("Bad", 8, 6.5)]


def sample_pdf(scale_text=True, turned_text=False, chain=False, labels=LABELS, dashed=()) -> bytes:
    ops = []

    def pt(horizontal, along, across):
        x, y = (along, across) if horizontal else (across, along)
        return (x + OX) * PT, H - (y + OY) * PT

    def rect(h, a, b, c, d):
        (x0, y0), (x1, y1) = pt(h, a, c), pt(h, b, d)
        ops.append(f"{x0:.3f} {y0:.3f} {x1 - x0:.3f} {y1 - y0:.3f} re f")

    def path(h, pts, curve=False):
        p = ["%.3f %.3f" % pt(h, *q) for q in pts]
        ops.append(f"{p[0]} m {' '.join(p[1:])} {'c' if curve else 'l'} S")

    ops.append("0.5 w")
    for h, axis, a, b, th, gaps in WALLS:
        pos = a - .15
        for kind, c, w in sorted(gaps, key=lambda g: g[1]):
            g0, g1 = c - w / 2, c + w / 2
            rect(h, pos, g0, axis - th / 2, axis + th / 2)
            pos = g1
            if kind == "window":
                for off in (-th / 2, 0, th / 2):
                    path(h, [(g0, axis + off), (g1, axis + off)])
            else:
                k = w * .5523
                path(h, [(g0, axis), (g0, axis - w)])
                path(h, [(g0, axis - w), (g0 + k, axis - w), (g1, axis - k), (g1, axis)], curve=True)
        rect(h, pos, b + .15, axis - th / 2, axis + th / 2)
    for x, y, w, h in dashed:  # roof windows, from the upper left corner
        (x0, y1), (x1, y0) = pt(1, x, y), pt(1, x + w, y + h)
        ops.append(f"[4 2] 0 d {x0:.3f} {y0:.3f} {x1 - x0:.3f} {y1 - y0:.3f} re S [] 0 d")
    labels = list(labels)
    if chain:  # dimension chain below the flat, slashes as ticks
        path(1, [(-.3, 9), (10.3, 9)])
        for x in (0, 2.5, 6, 10):
            path(1, [(x - .15, 9.15), (x + .15, 8.85)])
            path(1, [(x, 8.7), (x, 9.3)])
        labels += [("2,50", .95, 8.9), ("3,50", 3.95, 8.9), ("4,00", 7.7, 8.9)]
    for text, x, y in labels + ([("M 1:100", 0, 11)] if scale_text else []):
        px, py = pt(1, x, y)
        matrix = "0 1 -1 0" if turned_text else "1 0 0 1"
        ops.append(f"BT /F1 10 Tf {matrix} {px:.2f} {py:.2f} Tm ({text}) Tj ET")
    stream = "\n".join(ops).encode("cp1252")
    objs = [b"<</Type/Catalog/Pages 2 0 R>>", b"<</Type/Pages/Kids[3 0 R]/Count 1>>",
            b"<</Type/Page/Parent 2 0 R/MediaBox[0 0 842 595]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
            b"<</Length %d>>stream\n%s\nendstream" % (len(stream), stream),
            b"<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>"]
    out, offsets = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offsets.append(len(out))
        out += b"%d 0 obj%s endobj\n" % (i, o)
    xref = b"".join(b"%010d 00000 n \n" % o for o in offsets)
    return out + b"xref\n0 6\n0000000000 65535 f \n" + xref + b"trailer<</Size 6/Root 1 0 R>>\nstartxref\n%d\n%%%%EOF" % len(out)


if __name__ == "__main__":
    open(sys.argv[1], "wb").write(sample_pdf())
