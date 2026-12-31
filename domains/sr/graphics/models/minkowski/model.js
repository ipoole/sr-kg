// Coordinates are (x, ct) in metres. Event A is the common origin.
const eventB = {x: 3, ct: 5};
const initialBeta = 0.6;

function boost({x, ct}, beta) {
  if (!Number.isFinite(beta) || Math.abs(beta) >= 1) throw new RangeError("Require |β| < 1");
  const gamma = 1 / Math.sqrt(1 - beta * beta);
  return {x: gamma * (x - beta * ct), ct: gamma * (ct - beta * x)};
}

function intervalSquared({x, ct}) {
  return ct * ct - x * x;
}

function diagram(beta) {
  const primed = boost(eventB, beta);
  // Inverse-transform unit steps to calibrate the tilted axes on the fixed plot.
  const xUnit = boost({x: 1, ct: 0}, -beta);
  const ctUnit = boost({x: 0, ct: 1}, -beta);
  return {primed, xUnit, ctUnit};
}
