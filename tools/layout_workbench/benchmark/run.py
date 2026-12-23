"""Benchmark the local workbench in Chromium and build an offline comparison."""

import argparse
import json
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright
from analyse import generate

HERE = Path(__file__).resolve().parent
OUTPUT = HERE / "results"
# Each example's default anchor identifies it even if the menu is reordered.
ANCHORS = [
    ("A", "B", "C"),
    ("SR-1.9", "SR-2.3", "SR-1.7"),
    ("SR-6.6", "SR-4.9", "SR-4.3"),
    ("SR-6.12", "SR-5.7", "SR-6.5"),
    ("GR-5.6", "GR-4.4", "GR-5.4"),
    ("GR-7.7", "GR-3.9", "GR-4.7"),
    ("GR-1.6", "GR-1.2", "MATHS-2.3"),
]


def collect(page, rounds):
    page.goto((HERE.parent / "index.html").as_uri())
    page.evaluate("document.fonts.ready")
    examples = page.evaluate("layoutExamples.map(example => example.mixed ? null : example.anchor ?? parseDot(example.dot).nodes[0].id)")
    assert sorted(filter(None, examples)) == sorted(group[0] for group in ANCHORS)
    assert all(len(set(group)) == 3 for group in ANCHORS)
    measure = (HERE / "measure.js").read_text()
    cases = []
    for group in ANCHORS:
        index = examples.index(group[0])
        page.select_option("#example", str(index))
        for anchor in group:
            print(f"Measuring {anchor} ...", flush=True)
            page.select_option("#anchor", anchor)
            case = page.evaluate(measure, {"index": index, "rounds": rounds})
            assert case["anchor"] == anchor
            cases.append(case)
    return cases


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--report-only", action="store_true", help="reuse saved measurements")
    args = parser.parse_args()
    OUTPUT.mkdir(exist_ok=True)
    raw = OUTPUT / "runs.json"
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        page = browser.new_page(viewport={"width": 1500, "height": 1000})
        if not args.report_only:
            revision = subprocess.check_output(["git", "rev-parse", "HEAD"], cwd=HERE, text=True)
            dirty = subprocess.check_output(["git", "status", "--porcelain", "--", ".."], cwd=HERE)
            if dirty:
                revision = revision.strip() + " + local changes"
            data = dict(version=revision.strip(), browser=browser.version, rounds=9)
            data["cases"] = collect(page, data["rounds"])
            raw.write_text(json.dumps(data))

        report = generate(json.loads(raw.read_text()), OUTPUT)
        errors = []
        page.on("pageerror", lambda error: errors.append(str(error)))
        page.goto(report.as_uri())
        assert not errors, errors
        assert page.locator("#details tbody tr").count() == sum(map(len, ANCHORS))
        page.locator("#details button").first.click()
        assert page.locator("circle").count() > 0
        browser.close()
        print(report.as_uri())


if __name__ == "__main__":
    main()
