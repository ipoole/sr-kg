#!/usr/bin/env python3
"""Build the side-by-side prototype for dark SVG artwork."""

import argparse
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from srkg.kb import load_knowledge_base


def render_review(data_root):
    kb = load_knowledge_base(data_root)
    examples = [
        ("SR-1.9 Time dilation", kb.concept("sr.time_dilation")),
        ("SR-4 Covariant Electromagnetism", kb.module("sr.electromagnetic_structure_gauge_and_stress_energy")),
        ("GR-6 Schwarzschild Black Holes", kb.module("gr.schwarzschild_geometry_and_black_holes")),
    ]
    samples = []
    for title, artwork in examples:
        if not artwork or not artwork.svg_detail or not artwork.svg_icon:
            raise ValueError(f"Missing icon or teaching graphic for {title}")
        samples.append({"title": title, "detail": artwork.svg_detail, "icon": artwork.svg_icon})
    samples_json = json.dumps(samples).replace("<", "\\u003c")
    transform = (ROOT / "srkg/viewer_assets/svg_dark_paint.js").read_text(encoding="utf-8")
    return f"""<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>PhysicsKG dark graphics review</title>
<style>
  body {{ margin: 0; background: #15212e; color: #e6edf5; font: 16px/1.45 system-ui, sans-serif; }}
  main {{ max-width: 1120px; margin: auto; padding: 20px clamp(12px, 4vw, 36px) 32px; }}
  h1 {{ font-size: clamp(1.5rem, 4vw, 2.1rem); margin: 0 0 4px; }}
  h2 {{ font-size: 1.1rem; margin: 0 0 10px; }}
  header p {{ margin: 0; color: #bbcad9; }}
  section {{ margin-top: 24px; }}
  .comparison {{ display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }}
  figure {{ margin: 0; padding: 10px 12px; border: 1px solid #687a8c; border-radius: 8px; }}
  .light {{ background: #f3f6fa; color: #192737; }}
  .dark {{ background: #101821; color: #e6edf5; }}
  figcaption {{ font-weight: 700; }}
  .artwork {{ display: grid; align-items: center; max-width: 350px; aspect-ratio: 1; margin: auto; }}
  .icon {{ display: flex; gap: 9px; align-items: center; justify-content: center; font-size: 0.85rem; }}
  canvas {{ width: 60px; height: auto; border-radius: 50%; background: #e2ecf5; }}
  canvas.module-icon {{ width: 80px; border-radius: 6px; }}
  .dark canvas {{ background: #243445; }}
  @media (max-width: 560px) {{
    .comparison {{ grid-template-columns: 1fr; }}
    .artwork {{ max-width: 320px; }}
  }}
</style>
</head>
<body>
<main>
  <header>
    <h1>Dark graphics review</h1>
    <p>Compare the teaching graphic and graph icon in light and dark view.</p>
  </header>
</main>
<script>
{transform}
const samples = {samples_json};
for (const sample of samples) {{
  const section = document.createElement("section");
  section.innerHTML = `<h2></h2><div class="comparison"></div>`;
  section.querySelector("h2").textContent = sample.title;
  for (const theme of ["light", "dark"]) {{
    const adapt = theme === "dark" ? kgDarkenSvgArtwork : svg => svg;
    const figure = document.createElement("figure");
    figure.className = theme;
    figure.innerHTML = `<figcaption>${{theme === "light" ? "Light" : "Dark"}}</figcaption>
      <div class="artwork"></div>
      <div class="icon"><canvas width="120" height="120" role="img" aria-label="Graph icon"></canvas>Graph icon</div>`;
    // Each inline graphic owns its IDs, including paint servers and arrowheads.
    const artwork = figure.querySelector(".artwork").attachShadow({{mode: "open"}});
    artwork.innerHTML = '<style>svg {{ display: block; width: 100%; height: auto; }}</style>'
      + adapt(sample.detail);
    const canvas = figure.querySelector("canvas");
    const image = new Image();
    image.onload = () => {{
      canvas.height = Math.round(canvas.width * image.naturalHeight / image.naturalWidth);
      canvas.classList.toggle("module-icon", image.naturalWidth > image.naturalHeight);
      canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
      canvas.dataset.loaded = "true";
    }};
    image.src = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(adapt(sample.icon));
    section.querySelector(".comparison").append(figure);
  }}
  document.querySelector("main").append(section);
}}
</script>
</body>
</html>
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--data-root", type=Path, default=ROOT / "data")
    parser.add_argument("--out", type=Path, default=ROOT / "output/dark-graphics-review.html")
    args = parser.parse_args()
    html = render_review(args.data_root)
    args.out.parent.mkdir(parents=True, exist_ok=True)
    args.out.write_text(html, encoding="utf-8")
    print(f"Wrote {args.out}")


if __name__ == "__main__":
    main()
