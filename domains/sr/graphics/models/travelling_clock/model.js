// Earth-frame seconds and light-seconds. The ship passes the station at t = 0.
const duration = 40;
const initial = {beta: 0.6, time: 10, roundTrip: false};
const lightSpeed = 299792458; // m/s
const mass = 1000; // kg

function flight(beta, roundTrip = false) {
  if (!(beta >= 0 && beta <= 0.99) || !Number.isFinite(beta)) throw new RangeError("Invalid ship speed");
  const rate = Math.sqrt(1 - beta * beta);
  const gamma = 1 / rate;
  const doppler = rate / (1 + beta);
  // Rationalise gamma - 1 to retain precision at low speeds.
  const kineticJoules = mass * lightSpeed ** 2 * beta ** 2 / (rate * (1 + rate));
  // Ideal instantaneous reversal at the halfway point in Earth time.
  // The speed magnitude and clock rate stay fixed.
  const turn = roundTrip && beta > 0 ? duration / 2 : Infinity;
  const turnSeen = turn * (1 + beta);
  const distance = time => beta * (time < turn ? time : duration - time);
  const ticks = [];
  for (let tick = 1; tick <= duration; tick++) {
    const emitted = Number((tick * gamma).toPrecision(15));
    if (emitted > duration) break;
    const position = distance(emitted);
    ticks.push({tick, emitted, position, arrival: Number((emitted + position).toPrecision(15))});
  }

  function at(time) {
    if (!Number.isFinite(time) || time < 0 || time > duration) throw new RangeError("Invalid Earth time");
    // Solve t = t_emit + distance(t_emit) for the continuous clock transmission.
    // On the inbound leg, measure backwards from reunion for stability.
    const seenReturning = time >= turnSeen;
    const emissionTime = seenReturning
      ? duration - (duration - time) / (1 - beta)
      : time / (1 + beta);
    const pulses = ticks.filter(t => t.emitted <= time && time < t.arrival)
      .map(t => ({tick: t.tick, position: t.arrival - time}));
    return {time, position: distance(time), emissionTime, apparent: distance(emissionTime),
      returning: time >= turn, seenReturning, receivedRate: seenReturning ? 1 / doppler : doppler,
      corrected: time * rate, received: emissionTime * rate, pulses};
  }
  return {gamma, doppler, kineticJoules, ticks, at};
}
