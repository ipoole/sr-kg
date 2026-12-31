const joules = value => Number(value.toFixed(2)) + " J";
const red = "var(--boost-event, #b22f45)";
const blue = "var(--boost-axis, #116ba0)";

function pulseExperiment(host, signal) {
  const panel = (frame, y) => `
    <g transform="translate(0 ${y})">
      <rect width="440" height="145" rx="12" fill="currentColor" opacity=".055"/>
      <text x="14" y="26" font-weight="600">${frame}</text>
      <path d="M20 65H420 M220 46V84" stroke="currentColor" opacity=".35" stroke-dasharray="4 4"/>
      <g data-flight="">
        <g data-light="-1"><path d="M4 -13Q-5 0 4 13 M-3 -13Q-12 0 -3 13" stroke="${red}" fill="none" stroke-width="3"/></g>
        <g data-light="1"><path d="M-4 -13Q5 0 -4 13 M3 -13Q12 0 3 13" stroke="${blue}" fill="none" stroke-width="3"/></g>
        <g data-emitter=""><circle r="9" fill="var(--boost-light, #925900)"/><circle r="4" fill="white"/></g>
      </g>
      <text x="14" y="111" fill="${red}" data-left=""></text>
      <text x="426" y="111" text-anchor="end" fill="${blue}" data-right=""></text>
      <text x="426" y="26" text-anchor="end" data-total=""></text>
      <rect x="14" y="121" width="412" height="9" rx="4" fill="currentColor" opacity=".12"/>
      <rect x="14" y="121" height="9" fill="${red}" data-bar-left=""/>
      <rect y="121" height="9" fill="${blue}" data-bar-right=""/>
    </g>`;
  host.insertAdjacentHTML("afterbegin", `<svg viewBox="0 0 440 300" role="img" font-size="19" fill="currentColor"
    aria-label="Opposite light pulses from a stationary emitter in S and a moving emitter in S prime">
    ${panel("S · at rest", 0)}${panel("S′ · moving", 155)}</svg>`);
  const play = host.querySelector("button");
  const panels = [...host.querySelectorAll("[data-flight]")].map(g => g.parentNode);
  function label(p, {left, right, total}) {
    const scale = 412 / emission(.9).total;
    const part = key => p.querySelector("[data-" + key + "]");
    part("left").textContent = "← " + joules(left);
    part("right").textContent = joules(right) + " →";
    part("total").textContent = "Total " + joules(total);
    part("bar-left").setAttribute("width", left * scale);
    part("bar-right").setAttribute("x", 14 + left * scale);
    part("bar-right").setAttribute("width", right * scale);
  }
  label(panels[0], emission(0));
  const duration = 3;
  let beta = 0, elapsed = duration;
  function draw(time) {
    elapsed = time;
    const distance = 193 * time / duration;
    panels.forEach((p, i) => {
      p.querySelector("[data-emitter]").setAttribute("transform", `translate(${220 + i * beta * distance} 65)`);
      p.querySelectorAll("[data-light]").forEach(light => {
        light.setAttribute("transform", `translate(${220 + Number(light.dataset.light) * distance} 65)`);
      });
    });
  }
  const timeline = kgFigureTimeline(host, signal, {
    duration, start: duration, render: draw,
    onPlaying(active) { play.textContent = active ? "Pause" : "Play"; }
  });
  play.addEventListener("click", timeline.toggle, {signal});
  return result => {
    beta = result.beta;
    label(panels[1], result);
    draw(elapsed);
    host.querySelector("[data-result]").textContent = "Extra energy in S′: " + joules(result.excess);
  };
}

// Only differences are measured. Absolute before/after energies stay symbolic.
function ledger({total, excess}) {
  const ink = "currentColor";
  const label = (x, y, text, colour = ink, weight = 400) =>
    `<text x="${x}" y="${y}" fill="${colour}" font-weight="${weight}">${text}</text>`;
  function entry(x, y, symbol, index) {
    return label(x, y, `${symbol}<tspan dy="6" font-size="15">${index}</tspan>`);
  }
  function row(y, title, symbol, loss, colour) {
    return label(56, y, title) + entry(146, y, symbol, "b") + label(196, y, "−")
      + entry(246, y, symbol, "a") + label(293, y, "=")
      + label(370, y, joules(loss), colour, 650);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 440 235" text-anchor="middle" font-size="21"
    role="img" aria-label="Moving-frame loss ${joules(total)} minus rest-frame loss ${joules(L)} gives kinetic energy loss ${joules(excess)}">
    <rect width="440" height="235" rx="12" fill="currentColor" opacity=".05"/>
    <rect x="311" y="40" width="120" height="186" rx="8" fill="${blue}" opacity=".09"/>
    <rect x="8" y="173" width="423" height="53" rx="8" fill="${blue}" opacity=".1"/>
    ${label(146, 28, "Before")}${label(246, 28, "After")}${label(370, 28, "Loss", blue, 650)}
    ${row(73, "Moving", "H", total, ink)}
    ${[146, 246, 370].map(x => label(x, 108, "−")).join("")}
    ${row(145, "Rest", "E", L, ink)}
    <path d="M12 165H428" stroke="currentColor" opacity=".6"/>
    ${row(206, "Kinetic", "K", excess, blue)}
  </svg>`;
}

function accounting(host) {
  const display = document.createElement("div");
  host.prepend(display);
  return result => {
    display.innerHTML = ledger(result);
    host.querySelector("[data-result]").textContent =
      "Kinetic energy lost: " + joules(result.total) + " − " + joules(L) + " = " + joules(result.excess);
  };
}

// Keep both accounts of this experiment at the same speed. A reading tree
// and the native concept own separate settings, even when both are visible.
const experiments = new WeakMap();
function mount(host, signal) {
  const scope = host.closest(".kg-reading-tree") || host.closest("#info_panel");
  if (!experiments.has(scope)) experiments.set(scope, {beta: .6, views: new Set()});
  const experiment = experiments.get(scope);
  const pulses = host.parentElement.dataset.figureId === "sr.figure.emission_energy";
  host.innerHTML = `<div class="figure-controls">
    <label>Speed β <output></output><input type="range" aria-label="Emitter speed β in S prime" min="0" max="0.9" step="0.01"></label>
    ${pulses ? '<button type="button">Play</button>' : ""}
  </div><div data-result="" aria-live="polite"></div>`;
  const slider = host.querySelector("input");
  const update = pulses ? pulseExperiment(host, signal) : accounting(host);
  function show(result) {
    slider.value = result.beta;
    host.querySelector("output").textContent = result.beta.toFixed(2);
    update(result);
  }
  experiment.views.add(show);
  signal.addEventListener("abort", () => experiment.views.delete(show), {once:true});
  slider.addEventListener("input", () => {
    experiment.beta = slider.valueAsNumber;
    const result = emission(experiment.beta);
    experiment.views.forEach(view => view(result));
  }, {signal});
  show(emission(experiment.beta));
}
