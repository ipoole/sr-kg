#!/usr/bin/env python3
"""Run a PhysicsKG test lane and leave a log and a concise completion report."""

import argparse
from datetime import datetime, timezone
from pathlib import Path
import re
import shlex
import subprocess
import sys
from tempfile import NamedTemporaryFile
from time import monotonic


ROOT = Path(__file__).resolve().parents[1]
RESULT = re.compile(
    r"^=*\s*\d+ (?:passed|failed|errors?|skipped|deselected|xfailed|xpassed|warnings?)\b.*\bin \d"
)
TIMING = re.compile(r"^\d+\.\d+s (?:call|setup|teardown)\s+")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    lanes = parser.add_subparsers(dest="lane", required=True)
    lanes.add_parser("homepage", help="Public branding and site packaging tests")
    lanes.add_parser("unit", help="Python tests, excluding Chromium")
    focus = lanes.add_parser("focused", help="Specific Chromium files or pytest node IDs")
    focus.add_argument("tests", nargs="+", metavar="TEST")
    browser = lanes.add_parser("browser", help="Full Chromium release suite")
    browser.add_argument("--serial", action="store_true", help="Run without xdist workers")
    args = parser.parse_args()

    test_args = {
        "homepage": ["tests/test_public_branding.py", "tests/test_site_deployment.py"],
        "unit": ["tests", "--ignore=tests/browser"],
        "focused": getattr(args, "tests", []),
        "browser": ["tests/browser"],
    }[args.lane]
    if args.lane == "focused" and any(not name.startswith("tests/browser/") for name in test_args):
        focus.error("Use test paths or node IDs starting with tests/browser/")
    if args.lane == "browser" and not args.serial:
        test_args += ["-n", "3", "--dist=loadfile"]

    commit = subprocess.check_output(["git", "rev-parse", "--short", "HEAD"], cwd=ROOT, text=True).strip()
    if subprocess.check_output(["git", "status", "--porcelain"], cwd=ROOT, text=True).strip():
        commit += " + local changes"
    command = [sys.executable, "-u", "-m", "pytest", "-q", "--color=no", "--tb=short", "--durations=5", *test_args]
    reports = ROOT / ".test-runs"
    reports.mkdir(exist_ok=True)
    timestamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    started = monotonic()

    with NamedTemporaryFile(
        mode="w", encoding="utf-8", dir=reports, prefix=f"{timestamp}-{args.lane}-", suffix=".log", delete=False
    ) as log:
        path = Path(log.name)
        log.write(f"Source: {commit}\nCommand: {shlex.join(command)}\n\n")
        log.flush()
        print(f"Running {args.lane} on {commit}. Log: {path}", flush=True)
        try:
            status = subprocess.run(command, cwd=ROOT, stdout=log, stderr=subprocess.STDOUT).returncode
        except KeyboardInterrupt:
            status = 130
        if status < 0:
            status = 128 - status
        elapsed = monotonic() - started
        log.write(f"\nRunner: exit {status} after {elapsed:.1f}s\n")

    lines = path.read_text(encoding="utf-8", errors="replace").splitlines()
    result = next((line.strip("= ") for line in reversed(lines) if RESULT.match(line)), "No pytest test summary")
    print(f"{args.lane} on {commit}, {elapsed:.1f}s, exit {status}")
    print(result)
    failures = [line for line in lines if line.startswith(("FAILED ", "ERROR ", "ERROR:"))]
    for line in failures[:5]:
        print(line)
    if len(failures) > 5:
        print(f"{len(failures) - 5} more failure entries in the log.")
    for line in (line for line in lines if TIMING.match(line)):
        print(line)
    print(f"Log: {path}")
    return status


if __name__ == "__main__":
    sys.exit(main())
