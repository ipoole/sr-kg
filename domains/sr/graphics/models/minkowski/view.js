// Draw in a fixed S viewport. SVG clips long projection lines at high boosts.
function plot(beta) {
  const {primed, xUnit, ctUnit} = diagram(beta);
  const moving = "var(--boost-axis, #116ba0)", light = "var(--boost-light, #ab6100)";
  const point = (unit, n = 1) => [192 + 30 * n * unit.x, 244 - 30 * n * unit.ct];
  const origin = point(eventB, 0), b = point(eventB);
  const line = (a, z, colour, width, dash = "") =>
    `<path d="M${a} L${z}" stroke="${colour}" stroke-width="${width}" stroke-dasharray="${dash || "none"}"/>`;
  const label = (x, y, text, colour = "currentColor") =>
    `<text x="${x}" y="${y}" fill="${colour}" paint-order="stroke" stroke="var(--block-bg, white)" stroke-width="4" font-size="18" text-anchor="middle">${text}</text>`;
  function axis(unit, colour, width) {
    let result = line(point(unit, -15), point(unit, 15), colour, width);
    const norm = Math.hypot(unit.x, unit.ct);
    const dx = 4 * unit.ct / norm, dy = 4 * unit.x / norm;
    for (let n = -8; n <= 8; n++) {
      const [x, y] = point(unit, n);
      result += line([x-dx, y-dy], [x+dx, y+dy], colour, 1.5);
    }
    return result;
  }
  let drawing = "";
  for (const x of [-1, 1]) {
    const ray = {x, ct: 1};
    drawing += line(point(ray, -9), point(ray, 9), light, 1.6, "6 4");
  }
  drawing += axis({x: 1, ct: 0}, "currentColor", 1.3) + axis({x: 0, ct: 1}, "currentColor", 1.3);
  drawing += label(422, 268, "x") + label(170, 23, "ct");
  drawing += axis(xUnit, moving, 2.5) + axis(ctUnit, moving, 2.5);
  // Keep the labels on opposite sides of the plot even near the light cone.
  drawing += label(192 + 215 * beta + 23, beta < 0 ? 51 : 24, "ct′", moving);
  drawing += label(beta < 0 ? 23 : 401, 227 - beta * (beta < 0 ? -169 : 209), "x′", moving);
  if (Math.abs(primed.x) > 1e-9) {
    drawing += line(b, point(xUnit, primed.x), moving, 1.7, "3 4");
    drawing += line(b, point(ctUnit, primed.ct), moving, 1.7, "3 4");
  }
  for (const [x, y] of [origin, b]) {
    drawing += `<circle cx="${x}" cy="${y}" r="5" fill="var(--boost-event, #bb3344)"/>`;
  }
  drawing += label(169, 265, "A") + label(301, 95, "B");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 310" role="img" aria-label="Fixed events A and B, light rays and moving axes at β = ${beta}">${drawing}</svg>`;
}

function mount(host, signal) {
  host.innerHTML = `<div class="boost-plot"></div>
    <div class="boost-controls">
      <label>β = v/c <output></output><input aria-label="Frame velocity β" type="range" min="-0.9" max="0.9" step="0.01"></label>
      <button type="button">β = 0</button><button type="button">Reset</button>
    </div>
    <table aria-label="Separation of A and B"><thead><tr><th>Frame</th><th>Δx (m)</th><th>Δct (m)</th><th>Δs² (m²)</th></tr></thead>
    <tbody aria-live="polite"></tbody></table>`;
  const slider = host.querySelector("input");
  function update(beta) {
    slider.value = beta;
    host.querySelector("output").textContent = beta.toFixed(2);
    host.querySelector(".boost-plot").innerHTML = plot(beta);
    const row = (name, p) => `<tr><th scope="row">${name}</th><td>${p.x.toFixed(2)}</td><td>${p.ct.toFixed(2)}</td><td>${intervalSquared(p).toFixed(2)}</td></tr>`;
    host.querySelector("tbody").innerHTML = row("S", eventB) + row("S′", diagram(beta).primed);
  }
  slider.addEventListener("input", () => update(slider.valueAsNumber), {signal});
  const [zero, reset] = host.querySelectorAll("button");
  zero.addEventListener("click", () => update(0), {signal});
  reset.addEventListener("click", () => update(initialBeta), {signal});
  update(initialBeta);
}
