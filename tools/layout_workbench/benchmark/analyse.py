"""Compare rendered geometry using the same circles and text bounds for every layout."""

import csv
import json
from itertools import combinations
from math import acos, degrees, hypot
from pathlib import Path
from statistics import mean, median


def intersects(a, b):
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def circle_hits_rect(point, radius, rect):
    x, y = point["x"], point["y"]
    return hypot(max(rect[0] - x, x - rect[2], 0), max(rect[1] - y, y - rect[3], 0)) < radius


def line_hits_rect(x, y, dx, dy, rect):
    """Clip the segment's parameter interval against the two pairs of box sides."""
    lo, hi = 0, 1
    for start, delta, low, high in [(x, dx, rect[0], rect[2]), (y, dy, rect[1], rect[3])]:
        if abs(delta) < 1e-10:
            if not low < start < high:
                return False
            continue
        u, v = sorted(((low - start) / delta, (high - start) / delta))
        lo, hi = max(lo, u), min(hi, v)
        if lo >= hi:
            return False
    return True


def visible_geometry(case, points):
    radius = case["nodeRadius"]
    labels, boxes = {}, []
    for key, point in points.items():
        x, y = point["x"], point["y"]
        boxes.append((x - radius, y - radius, x + radius, y + radius))
        labels[key] = [(x + u, y + v, x + u + w, y + v + h)
                       for u, v, w, h in case["textBoxes"][key]]
        boxes.extend(labels[key])
    left, top, right, bottom = zip(*boxes)
    width, height = max(right) - min(left), max(bottom) - min(top)

    def overlap(a, b):
        return (hypot(points[a]["x"] - points[b]["x"], points[a]["y"] - points[b]["y"]) < 2 * radius
                or any(circle_hits_rect(points[a], radius, r) for r in labels[b])
                or any(circle_hits_rect(points[b], radius, r) for r in labels[a])
                or any(intersects(r, s) for r in labels[a] for s in labels[b]))

    rays = {key: [] for key in points}
    lengths = []
    text_hits = hits = affected = 0
    for edge in case["graph"]["edges"]:
        a, b = edge["from"], edge["to"]
        x, y = points[a]["x"], points[a]["y"]
        dx, dy = points[b]["x"] - x, points[b]["y"] - y
        length = hypot(dx, dy)
        lengths.append(length)
        if length <= 2 * radius:
            continue
        u, v = dx / length, dy / length
        rays[a].append((u, v))
        rays[b].append((-u, -v))
        # Exclude the portions hidden behind the two endpoint circles.
        x, y, length = x + radius * u, y + radius * v, length - 2 * radius
        blocked = False
        for key, point in points.items():
            if key in (a, b):
                continue
            px, py = point["x"] - x, point["y"] - y
            t = max(0, min(length, px * u + py * v))
            circle = hypot(px - t * u, py - t * v) < radius - 1e-6
            label = any(line_hits_rect(x, y, u * length, v * length, r) for r in labels[key])
            text_hits += label
            hits += circle or label
            blocked |= circle or label
        affected += blocked

    angles = [degrees(acos(min(1, max(-1, x * u + y * v))))
              for fan in rays.values() for (x, y), (u, v) in combinations(fan, 2)]
    return dict(inkPairs=sum(overlap(a, b) for a, b in combinations(points, 2)),
                textHits=text_hits, visibleHits=hits, affectedEdges=affected,
                nearParallel=sum(angle < 15 - 1e-6 for angle in angles), rayPairs=len(angles),
                contentWidth=width, contentHeight=height, area=width * height, maxEdge=max(lengths))


def summary(group):
    totals = ("edges", "upward", "crossings", "circleHits", "textHits", "visibleHits",
              "affectedEdges", "inkPairs", "nearParallel", "siblingChanges", "reversals")
    return dict(
        algorithm=group[0]["algorithm"], cases=len(group),
        **{key: sum(r[key] for r in group) for key in totals},
        meanEdge=mean(r["meanEdge"] for r in group),
        meanAffectedPct=100 * mean(r["affectedEdges"] / r["edges"] for r in group),
        meanCrossPer100=100 * mean(r["crossings"] / r["edges"] for r in group),
        meanMovement=mean(r["movement"] for r in group),
        medianMs=median(r["medianMs"] for r in group), maxMs=max(r["medianMs"] for r in group),
        stable=sum(r["mirrorMoved"] == 0 for r in group),
    )


def save(path, rows):
    with path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=rows[0])
        writer.writeheader()
        for row in rows:
            writer.writerow({k: round(v, 6) if isinstance(v, float) else v for k, v in row.items()})


def generate(data, output):
    rows = []
    for case in data["cases"]:
        graph = case["graph"]
        edges = len(graph["edges"])
        for result in case["results"]:
            metrics, common = result["metrics"], result["common"]
            row = dict(example=case["title"], anchor=case["anchor"], nodes=len(graph["nodes"]),
                       edges=edges, algorithm=result["algorithm"], **metrics,
                       **visible_geometry(case, result["points"]),
                       commonPaddedHits=common["edgeThroughNode"], commonPaddedOverlaps=common["overlaps"],
                       meanEdge=metrics["edgeLength"] / edges, medianMs=median(result["times"]),
                       batch=result["batch"], mirrorMoved=result["mirrorMoved"])
            rows.append(row)
            result["stats"] = row
    names = dict.fromkeys(r["algorithm"] for r in rows)
    data["summary"] = [summary([r for r in rows if r["algorithm"] == name]) for name in names]
    save(output / "measurements.csv", rows)
    save(output / "summary.csv", data["summary"])
    template = Path(__file__).with_name("template.html").read_text(encoding="utf-8")
    payload = json.dumps(data, separators=(",", ":")).replace("<", "\\u003c")
    report = output / "comparison.html"
    report.write_text(template.replace("/*RUNS*/", payload), encoding="utf-8")
    return report
