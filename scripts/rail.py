"""Compile an LTA train GTFS archive and searchable system PDF into the offline rail map."""

import csv
import gzip
import io
import itertools
import json
import math
import re
import statistics
import subprocess
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

from geometry import colors, curves, land


def geometry(pdf):
    xml = subprocess.check_output(["pdftotext", "-bbox", str(pdf), "-"])
    page = ET.fromstring(xml).find(".//{*}page")
    height = float(page.get("height"))
    scale = 405.468 / height
    words = [
        (w.text, *[scale * float(w.get(k)) for k in ("xMin", "xMax", "yMin", "yMax")])
        for w in page.findall("{*}word")
        if float(w.get("yMin")) < height * 0.82
    ]
    positions = {}
    for text, x, right, y, bottom in words:
        if not re.fullmatch("NS|EW|CG|NE|CC|DT|TE|BP|SW|SE|PW|PE|STC|PTC", text):
            continue
        candidates = [
            (l, r, n)
            for n, l, r, top, _ in words
            if n.isdigit() and abs(top - y) < 0.45 and -0.1 < l - right < 1.1
        ]
        if candidates and len(text) == 2:
            _, right, number = min(candidates)
            text += number
        elif text not in ("STC", "PTC", "CG"):
            continue
        if text in positions:
            raise ValueError(f"Duplicate station badge {text}")
        positions[text] = [round((x + right) / 2, 2), round((y + bottom) / 2, 2)]
    return positions, words



def labels(words, stations):
    """Copy each station's printed name: its line breaks, alignment and box around the badge."""
    used = set()
    # Longer names claim their words first, so Woodlands keeps clear of Woodlands North.
    for name, station in sorted(stations.items(), key=lambda kv: -len(kv[0].split())):
        x, y = station["x"], station["y"]
        first, *rest = name.lower().split()
        best = None
        for word in words:
            if word[0].lower() != first or id(word) in used:
                continue
            gap = math.dist(((word[1] + word[2]) / 2, (word[3] + word[4]) / 2), (x, y))
            if gap > 24 or (best and gap >= best[0]):
                continue
            group = [word]
            for token in rest:
                last = group[-1]
                # The next word follows on the same line or starts the line below.
                following = [
                    w
                    for w in words
                    if w[0].lower() == token
                    and id(w) not in used
                    and (
                        (abs(w[3] - last[3]) < 0.5 and 0 <= w[1] - last[2] < 2)
                        or (
                            1.5 < w[3] - last[3] < 4.5
                            and w[1] < last[2] + 1
                            and w[2] > group[0][1] - 1
                        )
                    )
                ]
                if not following:
                    break
                group.append(min(following, key=lambda w: abs(w[1] - last[2])))
            else:
                best = gap, group
        if not best:
            raise ValueError(f"Missing printed name for {name}")
        group = best[1]
        used.update(id(w) for w in group)
        rows = []
        for word in group:
            if rows and abs(word[3] - rows[-1][-1][3]) < 0.5:
                rows[-1].append(word)
            else:
                rows.append([word])
        align = "c"
        if len(rows) > 1:
            if max(r[0][1] for r in rows) - min(r[0][1] for r in rows) < 0.3:
                align = "l"
            elif max(r[-1][2] for r in rows) - min(r[-1][2] for r in rows) < 0.3:
                align = "r"
        left, right = min(w[1] for w in group), max(w[2] for w in group)
        top, bottom = min(w[3] for w in group), max(w[4] for w in group)
        u, v = (left + right) / 2 - x, (top + bottom) / 2 - y
        station["side"] = ("r" if u > 0 else "l") if abs(u) > abs(v) else ("b" if v > 0 else "t")
        station["label"] = {
            "text": "\n".join(" ".join(w[0] for w in row) for row in rows),
            "box": [round(v, 2) for v in (left - x, top - y, right - x, bottom - y)],
            "align": align,
        }

def seconds(value):
    h, m, s = map(int, value.split(":"))
    return h * 3600 + m * 60 + s


def validate_interchanges(stations, rules):
    pairs = {
        name: sorted(info["codes"])
        for name, info in stations.items()
        if len(info["codes"]) > 1
    }
    if pairs != rules["interchanges"]:
        changed = [
            name
            for name in pairs.keys() | rules["interchanges"].keys()
            if pairs.get(name) != rules["interchanges"].get(name)
        ]
        raise ValueError(f"Review station codes and transfers for {sorted(changed)}")
    for name in rules["walk"]:
        if len(pairs.get(name, [])) != 2:
            raise ValueError(f"Check walking allowance for {name}")


def compile_map(pdf, archive):
    z = zipfile.ZipFile(archive)

    def rows(name):
        return csv.DictReader(
            io.TextIOWrapper(z.open(name + ".txt"), encoding="utf-8-sig")
        )

    pos, words = geometry(pdf)
    rules = json.loads(Path(__file__).with_name("stations.json").read_text())
    pos.update(rules.get("positions", {}))
    stops = {r["stop_id"]: r for r in rows("stops")}
    trips = {r["trip_id"]: r for r in rows("trips")}
    routes = {r["route_id"]: r for r in rows("routes")}
    calendar = {}
    for row in rows("calendar"):
        mask = "".join(
            row[d]
            for d in [
                "monday",
                "tuesday",
                "wednesday",
                "thursday",
                "friday",
                "saturday",
                "sunday",
            ]
        )
        calendar[row["service_id"]] = [row["start_date"], row["end_date"], mask]
    exceptions = defaultdict(dict)
    for row in rows("calendar_dates"):
        exceptions[row["date"]][row["service_id"]] = row["exception_type"] == "1"
    times = defaultdict(list)
    codes = {}
    for row in rows("stop_times"):
        stop = stops[row["stop_id"]]
        code = stop["stop_code"]
        codes[code] = stop
        times[row["trip_id"]].append(
            (
                int(row["stop_sequence"]),
                code,
                seconds(row["arrival_time"]),
                seconds(row["departure_time"]),
            )
        )
    if set(rules["unopened"]) != pos.keys() - codes.keys():
        raise ValueError(f"Check opening status: {sorted(pos.keys() - codes.keys())}")
    missing = codes.keys() - pos.keys()
    if missing:
        raise ValueError(f"Missing artwork for {sorted(missing)}")
    stations = {}
    for code, r in sorted(codes.items()):
        name = r["stop_name"]
        station = stations.setdefault(
            name,
            {
                "lat": float(r["stop_lat"]),
                "lon": float(r["stop_lon"]),
                "codes": [],
                "walk": rules["walk"].get(name),
                "times": {},
            },
        )
        station["codes"].append(code)
    validate_interchanges(stations, rules)
    for name, station in stations.items():
        anchors = [pos[c] for c in station["codes"]]
        if any(math.dist(a, b) > 16 for a in anchors for b in anchors):
            raise ValueError(f"Check interchange {name} {anchors}")
        x, y = [round(statistics.mean(coords), 2) for coords in zip(*anchors)]
        station.update(x=x, y=y)
        if len(anchors) > 1:
            # Interchange badges read left to right as printed, and each line keeps its own.
            station["codes"].sort(key=lambda c: pos[c])
            station["badges"] = [pos[c] for c in station["codes"]]
    labels(words, stations)

    schedules = defaultdict(dict)
    patterns = Counter()
    running = defaultdict(list)
    dwell = defaultdict(list)
    lines = {}
    for tid, seq in times.items():
        seq.sort()
        trip = trips[tid]
        service = trip["service_id"]
        route = routes[trip["route_id"]]
        line = route["route_short_name"]
        lines[line] = [route["route_long_name"], route["route_color"]]
        path = tuple(s[1] for s in seq)
        head = trip["trip_headsign"].replace("SengKang", "Sengkang")
        regular = service in calendar and calendar[service][0] != calendar[service][1]
        if any(
            [a, b] in rules["excludeFromRouting"] for a, b in itertools.pairwise(path)
        ):
            regular = False
        if regular:
            patterns[line, path, head] += 1
        for i, (_, code, arrival, dep) in enumerate(seq[:-1]):
            _, nxt, arrive, _ = seq[i + 1]
            if regular:
                running[code, nxt].append(arrive - dep)
                if i:
                    dwell[code].append(dep - arrival)
            key = (code, line, head, nxt, service)
            first, last = schedules.get(key, (dep, dep))
            schedules[key] = min(first, dep), max(last, dep)
    for (code, line, head, nxt, service), pair in schedules.items():
        group = "|".join((line, head, codes[nxt]["stop_name"]))
        stations[codes[code]["stop_name"]]["times"].setdefault(group, {})[service] = (
            pair
        )
    paths = []
    for line, path, head in sorted(patterns, key=lambda k: -len(k[1])):
        if any(
            line == p["line"]
            and (" " + " ".join(path) + " ") in (" " + " ".join(p["codes"]) + " ")
            for p in paths
        ):
            continue
        ride = [
            round(statistics.median(running[a, b])) for a, b in itertools.pairwise(path)
        ]
        if min(ride) <= 0:
            raise ValueError((line, path, ride))
        paths.append({"line": line, "codes": path, "head": head, "ride": ride})
    covered = {code for p in paths for code in p["codes"]}
    if covered != set(codes):
        raise ValueError(f"Unroutable stations: {set(codes) - covered}")
    # A new one-way link or a large jump needs human review.
    for a, b in running:
        if (b, a) not in running or math.dist(pos[a], pos[b]) > 55:
            raise ValueError(f"Check connection {a} to {b}")
    # Every verified track has a return direction, so one traversal suffices.
    neighbours = defaultdict(set)
    for a, b in running:
        neighbours[codes[a]["stop_name"]].add(codes[b]["stop_name"])
    pending = [next(iter(stations))]
    seen = set()
    while pending:
        name = pending.pop()
        if name not in seen:
            seen.add(name)
            pending.extend(neighbours[name] - seen)
    if seen != stations.keys():
        raise ValueError(f"Disconnected stations: {sorted(stations.keys() - seen)}")
    print(len(stations), len(codes), len(paths), lines)
    for p in paths:
        print(p["line"], p["head"], p["codes"][0], p["codes"][-1], len(p["codes"]))
    # Print colours keep the map true to the artwork; the feed's only match strokes to lines.
    printed = colors(pdf, lines)
    return {
        "schema": 1,
        "curves": curves(pdf, lines, paths, pos),
        # The island behind the lines, as the artwork draws it.
        "coast": land(pdf),
        "lines": {k: [name, printed.get(k, color)] for k, (name, color) in lines.items()},
        "stations": stations,
        "paths": paths,
        "calendar": calendar,
        "exceptions": exceptions,
        "dwell": {c: round(statistics.median(d)) for c, d in dwell.items()},
    }


if __name__ == "__main__":
    result = compile_map(*sys.argv[1:3])
    Path(sys.argv[3]).write_bytes(
        gzip.compress(json.dumps(result, separators=(",", ":")).encode(), mtime=0)
    )
