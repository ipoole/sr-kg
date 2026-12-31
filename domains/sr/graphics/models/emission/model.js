// In S the emitter is stationary. In S′ it moves right at βc.
// Both panels start their own clocks at the emission event.
const L = 100; // joules
function emission(beta) {
  if (!Number.isFinite(beta) || Math.abs(beta) >= 1) throw new RangeError("Require |β| < 1");
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  const left = gamma * L * (1 - beta) / 2;
  const right = gamma * L * (1 + beta) / 2;
  return {beta, gamma, left, right, total: left + right, excess: (gamma - 1) * L};
}
