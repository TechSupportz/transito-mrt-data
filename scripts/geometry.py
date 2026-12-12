"""Recover curved track between GTFS stops from Poppler SVG linework."""

import math
import re
import subprocess
import xml.etree.ElementTree as ET
from collections import defaultdict


def strokes(pdf, lines):
    """Yield each track stroke in the artwork with its line and printed colour."""
    svg = subprocess.check_output(["pdftocairo", "-svg", str(pdf), "-"])
    root = ET.fromstring(svg)
    scale = 405.468 / float(root.get("viewBox").split()[-1])
    for node in root.findall(".//{*}path"):
        width = float(node.get("stroke-width", "0")) * scale
        if not (0.43 < width < 0.47 or 1.04 < width < 1.07):
            continue
        rgb = [float(v) * 2.55 for v in re.findall(r"([\d.]+)%", node.get("stroke"))]
        line = min(lines, key=lambda k: math.dist(rgb, bytes.fromhex(lines[k][1])))
        # Print shades differ a little from the feed's; white casings belong to no line.
        if math.dist(rgb, bytes.fromhex(lines[line][1])) > 90:
            continue
        yield node, line, "%02X%02X%02X" % tuple(round(v) for v in rgb), scale


def colors(pdf, lines):
    """Each line's colour as printed, which the map uses in place of the feed's."""
    printed = {line: color for _, line, color, _ in strokes(pdf, lines)}
    # Branches and LRT services share their parent artwork's colour.
    for line, parent in {"CG": "EW", "SK": "PG", "BP": "PG"}.items():
        if parent in printed:
            printed.setdefault(line, printed[parent])
    return printed


def tracks(pdf, lines):
    result = defaultdict(list)
    for node, line, _, scale in strokes(pdf, lines):
        matrix = list(map(float, node.get("transform")[7:-1].split(",")))
        tokens = iter(node.get("d").split())

        def point(tokens=tokens, matrix=matrix):
            a, b, c, d, e, f = matrix
            x, y = float(next(tokens)), float(next(tokens))
            return scale * complex(a * x + c * y + e, b * x + d * y + f)

        for op in tokens:
            if op == "M":
                points = [point()]
                result[line].append(points)
            elif op in ("C", "L"):
                start = points[-1]
                if op == "C":
                    p, q, end = point(), point(), point()
                else:
                    end = point()
                    p, q = (2 * start + end) / 3, (start + 2 * end) / 3
                # Fine enough that the cut at a station lands on the printed curve.
                n = max(1, math.ceil(abs(end - start) * 20))
                for i in range(1, n + 1):
                    t = i / n
                    points.append(
                        (1 - t) ** 3 * start
                        + 3 * (1 - t) ** 2 * t * p
                        + 3 * (1 - t) * t * t * q
                        + t**3 * end
                    )
            elif op not in ("Z", "z"):
                raise ValueError(f"Unsupported path command {op}")
    if not result:
        raise ValueError("No track paths found")
    return result


def simplify(points, tolerance=0.01):
    """Drop points within tolerance of the line through their neighbours (Ramer-Douglas-Peucker)."""
    if len(points) < 3:
        return points
    a, b = points[0], points[-1]
    chord = b - a

    def gap(p):
        if abs(chord) < 1e-9:
            return abs(p - a)
        return abs((p - a).real * chord.imag - (p - a).imag * chord.real) / abs(chord)

    index, worst = max(enumerate(gap(p) for p in points[1:-1]), key=lambda e: e[1])
    if worst <= tolerance:
        return [a, b]
    index += 1
    return simplify(points[: index + 1], tolerance)[:-1] + simplify(points[index:], tolerance)


def chains(strokes, reach=4.5):
    """Join a line's strokes end to end where the artwork breaks them, e.g. under a badge.

    Returns each chain with whether it closes into a loop, like the Circle Line.
    """
    pending = [list(points) for points in strokes]
    result = []
    while pending:
        chain = pending.pop(0)
        closed = False
        grown = True
        while grown and not closed:
            grown = False
            for other in pending:
                for flip_chain, flip_other in ((False, False), (False, True), (True, False), (True, True)):
                    a = chain[::-1] if flip_chain else chain
                    b = other[::-1] if flip_other else other
                    if abs(a[-1] - b[0]) < reach:
                        chain = a + b
                        pending.remove(other)
                        grown = True
                        break
                if grown:
                    break
            if len(chain) > 2 and abs(chain[-1] - chain[0]) < reach:
                closed = True
        result.append((chain, closed))
    return result


def curves(pdf, lines, paths, positions):
    """Cut each line's printed stroke at the points nearest its stations, without moving it.

    Badges are labels placed by the stroke, not points on it: at MacPherson the Circle Line runs
    along the join between DT 26 and CC 10. Bending the stroke through badge centres would make
    the curves wobble, so each piece runs exactly as printed, from one station's cut to the next.
    """
    strokes = tracks(pdf, lines)
    joined = {line: chains(points) for line, points in strokes.items()}
    lengths = {}
    output = {}
    for route in paths:
        line = route["line"]
        for first, last in zip(route["codes"], route["codes"][1:]):
            key = "|".join(sorted((first, last)))
            if key in output:
                continue
            start, end = [complex(*positions[c]) for c in sorted((first, last))]
            best, piece = 4.5, []
            for chain, closed in joined[{"CG": "EW", "SK": "PG", "BP": "PG"}.get(line, line)]:
                # A loop is searched twice round, so a piece may cross where the artwork starts it.
                points = chain + chain if closed else chain
                if id(chain) not in lengths:
                    total = [0.0]
                    for a, b in zip(points, points[1:]):
                        total.append(total[-1] + abs(b - a))
                    lengths[id(chain)] = total
                total = lengths[id(chain)]
                n = len(chain)
                i, j = [
                    min(range(n), key=lambda k: abs(chain[k] - p)) for p in (start, end)
                ]
                score = max(abs(chain[i] - start), abs(chain[j] - end))
                if score >= best or i == j:
                    continue
                pairs = [(i, j)] + ([(i + n, j), (i, j + n)] if closed else [])
                i, j = min(pairs, key=lambda e: abs(total[e[1]] - total[e[0]]))
                # The stroke between two stations runs close to straight, never doubling back.
                if abs(total[j] - total[i]) > 3 * abs(end - start) + 2:
                    continue
                best = score
                piece = points[i : j + 1] if i < j else points[j : i + 1][::-1]
                piece = simplify(piece)
            output[key] = [[round(p.real, 3), round(p.imag, 3)] for p in piece]
    return output


def _rings(d):
    """Each closed subpath of an absolute M/L/C/Z path, with curves flattened."""
    rings, ring, cmd, at = [], None, None, 0j
    tokens = re.findall(r"[MLCZ]|-?[\d.]+", d)
    i = 0
    while i < len(tokens):
        if tokens[i] in "MLCZ":
            cmd = tokens[i]
            i += 1
            if cmd == "Z":
                continue
        n = 6 if cmd == "C" else 2
        v = [float(t) for t in tokens[i : i + n]]
        i += n
        points = [complex(v[k], v[k + 1]) for k in range(0, n, 2)]
        if cmd == "M":
            ring = [points[0]]
            rings.append(ring)
        elif cmd == "L":
            ring.append(points[0])
        else:
            c1, c2, end = points
            for step in range(1, 9):
                t = step / 8
                ring.append(
                    (1 - t) ** 3 * at
                    + 3 * (1 - t) ** 2 * t * c1
                    + 3 * (1 - t) * t**2 * c2
                    + t**3 * end
                )
        at = ring[-1]
    return [r for r in rings if len(r) > 2]


def land(pdf):
    """The artwork's coastline: the island and offshore islands as land, and the river and bays
    cut into it as water, each a closed ring in map units."""
    svg = subprocess.check_output(["pdftocairo", "-svg", str(pdf), "-"])
    root = ET.fromstring(svg)
    scale = 405.468 / float(root.get("viewBox").split()[-1])
    paths = [n for n in root.findall(".//{*}path") if not n.get("transform") and n.get("d")]

    def fill(node):
        values = re.findall(r"([\d.]+)%", node.get("fill") or "")
        return [float(v) * 2.55 for v in values] if len(values) == 3 else None

    sea = [n for n in paths if fill(n) and math.dist(fill(n), (218, 234, 241)) < 4]
    island, water = [], []
    for k, node in enumerate(sea):
        for ring in _rings(node.get("d")):
            xs = [p.real for p in ring]
            # The first shape is the sea around the island, framed by the page; the rest are
            # waters inside the island.
            if max(xs) - min(xs) > 390:
                continue
            (island if k == 0 else water).append(ring)
    inside = island[0] if island else []

    def within(p, ring):
        hit = False
        for a, b in zip(ring, ring[1:] + ring[:1]):
            if (a.imag > p.imag) != (b.imag > p.imag):
                x = a.real + (p.imag - a.imag) * (b.real - a.real) / (b.imag - a.imag)
                hit ^= p.real < x
        return hit

    # Offshore islands are white shapes drawn over the sea, above the legend.
    top = min(p.imag for p in inside) if inside else 0
    for node in paths:
        if not fill(node) or math.dist(fill(node), (255, 255, 255)) > 1:
            continue
        for ring in _rings(node.get("d")):
            box = (min(p.real for p in ring), max(p.real for p in ring))
            ys = [p.imag for p in ring]
            centre = complex(sum(box) / 2, (min(ys) + max(ys)) / 2)
            area = (box[1] - box[0]) * (max(ys) - min(ys))
            if area > 30 and min(ys) > top and max(ys) < 340 and not within(centre, inside):
                island.append(ring)

    def pack(rings):
        return [
            [[round(p.real * scale, 2), round(p.imag * scale, 2)] for p in simplify(r + r[:1], 0.03)]
            for r in rings
        ]

    return {"land": pack(island), "water": pack(water)}
