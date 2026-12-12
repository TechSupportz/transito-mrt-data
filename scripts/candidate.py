"""Fetch public LTA inputs and prepare a reviewable rail dataset. No publishing credentials."""

import gzip
import hashlib
import html
import json
import os
import re
import sys
import tempfile
import urllib.request
from pathlib import Path

from rail import compile_map

LTA = "https://www.lta.gov.sg"
FEED = "https://datamall2.mytransport.sg/ltaodataservice/GTFSScheduleTrain"


def fetch(url, headers=None):
    with urllib.request.urlopen(
        urllib.request.Request(url, headers=headers or {}), timeout=60
    ) as r:
        return r.read()


def sources():
    """The current map PDF and train GTFS download URLs."""
    page = fetch(
        LTA + "/content/ltagov/en/getting_around/public_transport/rail_network.html"
    ).decode()
    url = re.search(r'href="(/content/dam/[^"]+/SM_EN_[^"]+\.pdf)"', page).group(1)
    meta = json.loads(
        fetch(
            FEED,
            {"AccountKey": os.environ["LTA_API_KEY"], "accept": "application/json"},
        )
    )
    link = meta["value"][0]["link"]
    if not link.startswith("https://"):
        raise ValueError("Invalid download URL")
    return LTA + url, link


def identity(url):
    """What identifies a download without fetching it: its validators, from a one-byte request."""
    request = urllib.request.Request(url, headers={"Range": "bytes=0-0"})
    with urllib.request.urlopen(request, timeout=60) as r:
        headers = {k.lower(): v for k, v in r.headers.items()}
    return " ".join(
        headers.get(k, "") for k in ("etag", "last-modified", "content-range")
    )


def fingerprint(pdf_url, feed_url):
    """Changes when either input does. The PDF's name carries its version; the GTFS link is
    signed per request, so only its validators count."""
    parts = [pdf_url, identity(pdf_url), identity(feed_url)]
    return hashlib.sha256("\n".join(parts).encode()).hexdigest()


def output(name, value):
    if "GITHUB_OUTPUT" in os.environ:
        with open(os.environ["GITHUB_OUTPUT"], "a") as f:
            print(f"{name}={value}", file=f)


def preview(data):
    yield '<svg xmlns="http://www.w3.org/2000/svg" width="2025" height="1330" viewBox="0 65 405 266">'
    yield '<rect width="405" height="331" fill="white"/>'
    codes = {c: s for s in data["stations"].values() for c in s["codes"]}

    def badge(code):
        s = codes[code]
        if "badges" in s:
            return s["badges"][s["codes"].index(code)]
        return s["x"], s["y"]

    drawn = set()
    for path in data["paths"]:
        color = data["lines"][path["line"]][1]
        for a, b in zip(path["codes"], path["codes"][1:]):
            a, b = sorted([a, b])
            if (a, b) in drawn:
                continue
            drawn.add((a, b))
            points = data["curves"][a + "|" + b] or [badge(a), badge(b)]
            xy = " ".join(f"{x},{y}" for x, y in points)
            yield f'<polyline points="{xy}" stroke="#{color}" fill="none" stroke-width="1"/>'
    for name, s in data["stations"].items():
        x, y = s["x"], s["y"]
        yield f'<circle cx="{x}" cy="{y}" r="1" fill="white" stroke="black" stroke-width=".35"/>'
        yield f'<text x="{x + 1.5}" y="{y - 0.8}" font-size="2">{html.escape(name)}</text>'
    yield "</svg>"


def build(pdf, feed, out):
    data = compile_map(pdf, feed)
    payload = gzip.compress(json.dumps(data, separators=(",", ":")).encode(), mtime=0)
    digest = hashlib.sha256(payload).hexdigest()
    out.mkdir(exist_ok=True)
    (out / "v1.json.gz").write_bytes(payload)
    (out / "preview.svg").write_text("\n".join(preview(data)))
    (out / "summary.txt").write_text(
        f"{len(data['stations'])} stations, {len(data['paths'])} patterns, "
        f"{len(data['curves'])} segments. Last calendar date: {max(r[1] for r in data['calendar'].values())}\n"
        f"SHA-256: {digest}\n"
    )
    return digest


if __name__ == "__main__":
    if sys.argv[1:] == ["--fingerprint"]:
        # A cheap check before any download, so unchanged inputs skip the build.
        value = fingerprint(*sources())
        print(value)
        output("sources", value)
        sys.exit()
    with tempfile.TemporaryDirectory() as tmp:
        if len(sys.argv) == 3:
            pdf, feed = map(Path, sys.argv[1:])
        else:
            pdf_url, feed_url = sources()
            pdf, feed = Path(tmp) / "map.pdf", Path(tmp) / "train.zip"
            pdf.write_bytes(fetch(pdf_url))
            feed.write_bytes(fetch(feed_url))
            output("sources", fingerprint(pdf_url, feed_url))
        output("hash", build(pdf, feed, Path("candidate")))
