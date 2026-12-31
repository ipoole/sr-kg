const blue = "var(--vector-ink, #075fad)";
const gold = "var(--level-ink, #935200)";

function plot(k, showMetric = false) {
  const {components: [u, v], position} = shear(k);
  const pixel = ([x, y]) => [184 + 38*x, 182 - 38*y];
  function line(a, b, ink, width, opacity = 1, dash = "none") {
    return `<path d="M${pixel(a)} L${pixel(b)}" stroke="${ink}" stroke-width="${width}" opacity="${opacity}" stroke-dasharray="${dash}"/>`;
  }
  function label(p, text, ink) {
    const [x, y] = pixel(p);
    return `<text x="${x}" y="${y}" fill="${ink}" font-size="18" font-weight="600" text-anchor="middle" paint-order="stroke" stroke="var(--block-bg, white)" stroke-width="5">${text}</text>`;
  }
  let grid = "", levels = "", labels = "";
  for (let i = -15; i <= 18; i++) {
    grid += line(position(i, -2), position(i, 5), "currentColor", 1, .18);
  }
  for (let j = -1; j <= 4; j++) {
    grid += line([-5, j], [8, j], "currentColor", 1, .18);
  }
  grid += line([-5, 0], [8, 0], "currentColor", 2);
  grid += line(position(0, -2), position(0, 5), "currentColor", 2);
  if (showMetric) {
    const [cx, cy] = pixel([0, 0]);
    const cell = [[0,0], [1,0], [1,1], [0,1]].map(([x,y]) => pixel(position(x,y)));
    levels = `<polygon points="${cell.join(" ")}" stroke="${gold}" stroke-width="2" fill="${gold}" fill-opacity=".2"/>
      <circle cx="${cx}" cy="${cy}" r="38" stroke="${gold}" stroke-width="3" fill="none"/>`;
    for (const [x,y] of [cell[1], cell[3]]) {
      levels += `<circle cx="${x}" cy="${y}" r="5" fill="${gold}"/>`;
    }
  } else {
    // The covector assigns one number to each parallel line 4x + 6y = n.
    for (let n = 6; n <= 36; n += 6) {
      const level = y => [(n - covector[1]*y) / covector[0], y];
      levels += line(level(4.1), level(-2), gold, n === 24 ? 2.6 : 1.5, n === 24 ? 1 : .65);
      labels += label(level(4.1), n, gold);
    }
  }
  const origin = [0, 0], foot = position(u, 0), side = position(0, v);
  let guides = "";
  for (const end of [foot, side]) {
    guides += line(vector, end, blue, 2.4, 1, "6 5");
    const [x, y] = pixel(end);
    guides += `<circle cx="${x}" cy="${y}" r="4" fill="${blue}"/>`;
  }
  const arrow = line(origin, vector, blue, 4) +
    `<path transform="translate(${pixel(vector)}) rotate(${-Math.atan2(v, vector[0])*180/Math.PI})" d="M1 0L-17 -7L-14 0L-17 7Z" fill="${blue}"/>`;
  labels += label([3.3, 2.28], "V", blue) + label([7.48, .28], "x′", "currentColor");
  labels += label(position(0, -1.04), "y′", "currentColor");
  labels += label([u, showMetric && Math.abs(u) < 1.3 ? -1.22 : -.49], format(u), blue);
  const description = showMetric ? "One-centimetre circle, sheared grid cell and displacement of squared length 13 square centimetres." :
    "The probe ends 24 degrees Celsius warmer.";
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 490 232" role="img" aria-label="${description} Its sheared coordinates are ${format(u)} and 2.">${grid}${levels}${guides}${arrow}${labels}</svg>`;
}

function format(number) {
  return String(Number(number.toFixed(4))).replace("-", "−");
}

function matrixMarkup(matrix) {
  return `<span class="shear-matrix">${matrix.flat().map(n => `<span>${format(n)}</span>`).join("")}</span>`;
}

function metricRows(state) {
  const {matrix, terms, squared} = metric(state);
  const calculation = terms.map((n, i) =>
    (i ? (n < 0 ? " − " : " + ") : "") + format(Math.abs(n))).join("");
  return `<tr style="color:${gold}"><th scope="row">gᵢⱼ</th><td>cm²/(LᵢLⱼ)</td>
    <td>${matrixMarkup([[1, 0], [0, 1]])}</td><td>${matrixMarkup(matrix)}</td></tr>
    <tr><th scope="row">g(V, V)</th><td>cm²</td><td>${pairing(vector, vector)}</td><td>${format(squared)}</td></tr>
    <tr><td colspan="4">${calculation} = ${format(squared)} cm²</td></tr>`;
}

function mount(host, signal) {
  let showMetric = false;
  host.innerHTML = `<div class="shear-modes" role="group" aria-label="Measurement">
      <button type="button" aria-pressed="true">Vector &amp; covector</button>
      <button type="button" aria-pressed="false">Metric tensor</button>
    </div>
    <div class="shear-plot"></div>
    <div class="figure-controls"><label>Shear k <output></output>
      <input type="range" min="-2" max="2" step="0.05" aria-label="Shear k"></label>
      <button type="button">Reset</button></div>
    <table aria-label="Vector and covector components">
      <thead><tr><th>Symbol</th><th>Units</th><th>Original</th><th>Sheared</th></tr></thead>
      <tbody></tbody></table>`;
  const slider = host.querySelector("input");
  function update(k) {
    const state = shear(k);
    const {components, weights, value} = state;
    slider.value = k;
    host.querySelector("output").textContent = format(k);
    host.querySelector(".shear-plot").innerHTML = plot(k, showMetric);
    const row = (name, units, original, changed, ink) =>
      `<tr style="color:${ink}"><th scope="row">${name}</th><td>${units}</td><td>${original}</td><td>${format(changed)}</td></tr>`;
    host.querySelector("tbody").innerHTML =
      row("V¹", "L₁", vector[0], components[0], blue) + row("V²", "L₂", vector[1], components[1], blue) +
      (showMetric ? metricRows(state) :
      row("ω₁", "°C/L₁", covector[0], weights[0], gold) + row("ω₂", "°C/L₂", covector[1], weights[1], gold) +
      row("ω(V)", "°C", pairing(covector, vector), value, "inherit"));
  }
  slider.addEventListener("input", () => update(slider.valueAsNumber), {signal});
  const buttons = host.querySelectorAll(".shear-modes button");
  buttons.forEach((button, index) => button.addEventListener("click", () => {
    showMetric = index === 1;
    buttons.forEach(item => item.setAttribute("aria-pressed", String(item === button)));
    host.querySelector("table").setAttribute("aria-label", showMetric ?
      "Vector components, metric and squared length" : "Vector and covector components");
    update(slider.valueAsNumber);
  }, {signal}));
  host.querySelector(".figure-controls button").addEventListener("click", () => update(0), {signal});
  update(0);
}
