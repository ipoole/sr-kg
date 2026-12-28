// One fixed Earth-frame ruler. The transmitter and its faint image are
// offset vertically so that both remain visible even at zero separation.
const xAt = distance => 68 + 440 * distance / duration;
const cyan = "#62e5ed", amber = "#ffc36b", white = "#edf5ff";
const ink = "#091628";

function text(x, y, value, colour = white, size = 16, anchor = "middle") {
  return `<text x="${x}" y="${y}" fill="${colour}" text-anchor="${anchor}" font-size="${size}">${value}</text>`;
}

function ship() {
  return `<path fill="#80a3ca" d="M9 -5L-3 -18H5L26 -6V6L5 18H-3L9 5Z"/>
    <path fill="#e5f0ff" d="M0 -7Q30 -12 46 0Q31 11 0 7Z"/>
    <path fill="#6583ac" d="M0 2L46 0Q31 11 0 7Z"/>
    <path fill="#125678" d="M23 -7Q32 -7 38 -2H24Z"/>
    <path stroke="#66e6fc" stroke-width="2" d="M6 -3H18"/>
    <rect x="-4" y="-6" width="6" height="12" rx="2" fill="#567590"/>
    <circle r="3.5" fill="${cyan}"/>`;
}

function earth() {
  return `<circle cx="11" cy="97" r="53" fill="#234e8c" stroke="#50baff" stroke-opacity=".2" stroke-width="9"/>
    <path fill="#397fcc" d="M0 46A52 52 0 0 1 33 144Q55 99 0 46"/>
    <path fill="#59b69a" d="M0 53L15 55L19 63L31 66L34 76L27 77L21 73L15 81L8 84L12 94L24 97L33 106L26 118L19 120L11 136L6 122L8 112L0 106Z"/>
    <path fill="#98d5ba" d="M40 62L46 65L55 81L52 87L45 82L37 85L31 81L40 76Z"/>
    <path fill="none" stroke="#d5f5ff" stroke-width="3" opacity=".65" d="M2 67Q13 62 24 70M23 96Q40 90 52 101M4 124L22 129"/>
    <circle cx="11" cy="97" r="52" fill="none" stroke="#96e4ff" stroke-width="2"/>
    <path fill="none" stroke="${white}" stroke-width="2.4" d="M59 97H68M69 87Q60 97 69 107"/> `;
}

function scene() {
  let stars = "", ruler = "";
  for (let i = 1; i <= 94; i++) {
    stars += `<circle cx="${(i * 137) % 560}" cy="${32 + (i*i*31 % 116)}" r="${i%5 ? .7 : 1.2}" fill="#a1c8ff" opacity=".45"/>`;
  }
  for (let d = 0; d <= duration; d++) {
    ruler += `<path d="M${xAt(d)} 155v${d%10 ? 5 : 9}" stroke="#829ebf"/>`;
    if (!(d%10)) ruler += text(xAt(d), 183, d, "#bfd3e8");
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 218" role="img"
      aria-label="Earth on the left receives pulses from the ship. The faint ship marks where the signal arriving now was emitted.">
    <rect width="560" height="218" fill="${ink}" rx="12"/>
    ${stars}<g transform="translate(68 97) scale(.68) translate(-68 -97)">${earth()}</g>
    <path d="M68 97H508" stroke="#4e6481" stroke-dasharray="3 6"/>
    <path d="M68 155H508" stroke="#829ebf"/>
    ${ruler}${text(288,205,"Distance from Earth · Earth frame · light-seconds","#bfd3e8",17)}
    ${text(12,24,"Earth",white,17,"start")}
    <text data-now="" x="309" y="24" fill="${cyan}" text-anchor="end" font-size="17"></text>
    <text data-then="" x="546" y="24" fill="${amber}" text-anchor="end" font-size="17"></text>
    <g data-current="">
      <path d="M0 0V48" stroke="${cyan}" stroke-dasharray="3 3"/>
      <g data-hull="">${ship()}</g><circle data-send="" r="13" fill="${cyan}"/>
    </g>
    <g data-apparent="">
      <path d="M0 0V-36" stroke="${amber}" stroke-dasharray="3 3"/>
      <g data-hull="" opacity=".48">${ship()}</g><circle r="4" fill="${amber}"/>
    </g>
    <circle data-receive="" cx="68" cy="97" r="16" fill="${amber}"/>
    <circle cx="68" cy="97" r="4" fill="${amber}"/>
    <g data-pulses="" fill="none" stroke="${amber}" stroke-linecap="round" stroke-width="2.4"></g>
  </svg>`;
}

function sceneRenderer(root) {
  const find = name => root.querySelector("[data-" + name + "]");
  const current = find("current"), apparent = find("apparent"), pulses = find("pulses");
  const send = find("send"), receive = find("receive"), now = find("now"), then = find("then");
  const hull = current.querySelector("[data-hull]");
  const image = apparent.querySelector("[data-hull]");
  function flash(node, time, events, key) {
    const age = Math.min(...events.filter(e => e[key] <= time).map(e => time - e[key]));
    node.setAttribute("opacity", .8 * Math.max(0, 1 - age / .28));
  }
  return (frame, ticks) => {
    current.setAttribute("transform", `translate(${xAt(frame.position)} 49)`);
    apparent.setAttribute("transform", `translate(${xAt(frame.apparent)} 133)`);
    // Flip the fixed-size icons about their transmitters at their respective
    // Earth-frame instants, so they need not point in the same direction.
    hull.setAttribute("transform", `scale(${frame.returning ? -1 : 1} 1)`);
    image.setAttribute("transform", `scale(${frame.seenReturning ? -1 : 1} 1)`);
    now.textContent = "Ship now  " + frame.position.toFixed(2);
    then.textContent = "At emission  " + frame.apparent.toFixed(2);
    flash(send, frame.time, ticks, "emitted");
    // Blend rapid inbound arrivals into a steady glow.
    if (frame.receivedRate > 3) receive.setAttribute("opacity", .6);
    else flash(receive, frame.time, ticks, "arrival");
    pulses.innerHTML = frame.pulses.map(p =>
      `<path d="M${xAt(p.position)+3} 89q-6 8 0 16"/>`).join("");
  };
}

// All hands make one turn per ten seconds on their respective clocks.
function clocks() {
  let marks = "";
  for (let i = 0; i < 50; i++) {
    const major = i % 5 === 0;
    marks += `<path transform="rotate(${i*7.2})" d="M0 -51v${major ? 10 : 4}"
      stroke="${major ? white : "#62819f"}" stroke-width="${major ? 2.7 : 1.3}"/>`;
  }
  function dial(x, title, key, colour) {
    return `<g transform="translate(${x} 91)" data-clock="${key}">
      ${text(0,-67,title,colour,19)}
      <circle r="56" fill="#12263d" stroke="#3a546f" stroke-width="2"/>
      ${marks}
      <path data-hand="" d="M0 9V-43" stroke="${colour}" stroke-width="4" stroke-linecap="round"/>
      <circle r="6" fill="${colour}"/><circle r="2" fill="${ink}"/>
      <text data-value="" y="90" text-anchor="middle" fill="${colour}" font-weight="600" font-size="26"></text>
    </g>`;
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 198" role="group" aria-label="Clocks with ten seconds per turn">
    <rect width="560" height="198" fill="${ink}" rx="12"/>
    ${dial(96, "Earth", "time", white)}
    ${dial(280, "Ship · received", "received", amber)}
    ${dial(464, "Ship · corrected", "corrected", cyan)}
  </svg>`;
}

function clockRenderer(root) {
  const dials = Array.from(root.querySelectorAll("[data-clock]"), dial => ({
    key: dial.dataset.clock,
    hand: dial.querySelector("[data-hand]"),
    value: dial.querySelector("[data-value]")
  }));
  return frame => {
    for (const {key, hand, value} of dials) {
      const seconds = frame[key];
      hand.setAttribute("transform", `rotate(${seconds * 36})`);
      value.textContent = seconds.toFixed(2) + " s";
    }
  };
}

function experiment(host) {
  host.innerHTML = scene() + clocks();
  const drawScene = sceneRenderer(host);
  const drawClocks = clockRenderer(host);
  return (journey, time) => {
    const frame = journey.at(time);
    drawScene(frame, journey.ticks);
    drawClocks(frame);
  };
}

// Keep the paused instant when this occurrence is folded and reopened.
const sessions = new WeakMap();

function energyText(joules) {
  if (!joules) return "0 TWh";
  const twh = joules / 3.6e15;
  // UK electricity demand in 2024 (DUKES 2025, chapter 5).
  const years = twh / 319;
  const amount = twh.toLocaleString("en-GB", {maximumFractionDigits: twh < 100 ? 2 : 0});
  const period = years < 1 ? (years * 366).toPrecision(3) + " days" : years.toFixed(1) + " years";
  return amount + " TWh ≈ " + period + " of UK electricity demand (2024 rate)";
}

function mount(host, signal) {
  const state = sessions.get(host) || {...initial};
  sessions.set(host, state);
  const draw = experiment(host);
  host.insertAdjacentHTML("beforeend", `
    <div class="figure-controls clock-controls">
      <label>Speed β <output></output>
        <input type="range" min="0" max="0.99" step="0.01" aria-label="Ship speed β"></label>
      <label class="clock-return"><input type="checkbox">Round trip</label>
    </div>
    <div class="figure-controls clock-controls">
      <button type="button" data-play="">Play</button>
      <button type="button" data-reset="">Reset</button>
      <label>Time <input type="range" min="0" max="${duration}" step="0.01" aria-label="Earth time in seconds"></label>
    </div>
    <div class="clock-controls">Kinetic energy (1 tonne, Earth frame) · <span data-energy=""></span></div>`);
  const [speed, scrub] = host.querySelectorAll('input[type="range"]');
  const route = host.querySelector(".clock-return input");
  route.checked = state.roundTrip;
  const play = host.querySelector("[data-play]");
  const output = host.querySelector("output");
  let journey;
  function setSpeed(beta) {
    state.beta = beta;
    speed.value = beta;
    output.textContent = beta.toFixed(2);
    journey = flight(beta, state.roundTrip);
    host.querySelector("[data-energy]").textContent = energyText(journey.kineticJoules);
  }
  setSpeed(state.beta);
  const timeline = kgFigureTimeline(host, signal, {
    duration, start: state.time,
    render(time) {
      state.time = time;
      scrub.value = time;
      draw(journey, time);
    },
    onPlaying(playing) { play.textContent = playing ? "Pause" : "Play"; }
  });
  route.addEventListener("change", () => {
    state.roundTrip = route.checked;
    journey = flight(state.beta, state.roundTrip);
    draw(journey, state.time);
  }, {signal});
  speed.addEventListener("input", () => {
    setSpeed(speed.valueAsNumber);
    draw(journey, state.time);
  }, {signal});
  play.addEventListener("click", timeline.toggle, {signal});
  host.querySelector("[data-reset]").addEventListener("click", () => {
    timeline.pause();
    timeline.seek(0);
  }, {signal});
  scrub.addEventListener("input", () => {
    timeline.pause();
    timeline.seek(scrub.valueAsNumber);
  }, {signal});
}
