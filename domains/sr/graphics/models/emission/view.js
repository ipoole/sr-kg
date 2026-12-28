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

function mount(host, signal) {
  host.innerHTML = `<div class="figure-controls">
    <label>Speed β <output></output><input type="range" aria-label="Emitter speed β in S prime" min="0" max="0.9" step="0.01"></label>
    <button type="button">Play</button>
  </div><div data-result="" aria-live="polite"></div>`;
  const slider = host.querySelector("input");
  const update = pulseExperiment(host, signal);
  function setSpeed(beta) {
    slider.value = beta;
    host.querySelector("output").textContent = beta.toFixed(2);
    update(emission(beta));
  }
  slider.addEventListener("input", () => setSpeed(slider.valueAsNumber), {signal});
  setSpeed(.6);
}
