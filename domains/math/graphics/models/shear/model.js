// A passive coordinate change. All drawing positions use the original chart.
const vector = [3, 2];
const covector = [4, 6];

function pairing([a, b], [x, y]) {
  return a * x + b * y;
}

function shear(k) {
  const [x, y] = vector;
  const [a, b] = covector;
  const components = [x + k * y, y]; // J V
  const weights = [a, b - k * a];   // ω J⁻¹
  // A point labelled (u,v) on the moving grid has these fixed coordinates.
  const position = (u, v) => [u - k * v, v];
  return {components, weights, position, value: pairing(weights, components)};
}

// The columns of J⁻¹ are the new basis vectors in the Euclidean chart.
// Their pairwise dot products are the entries of (J⁻¹)ᵀ I J⁻¹.
function metric({position, components: [u, v]}) {
  const basis = [position(1, 0), position(0, 1)];
  const matrix = basis.map(a => basis.map(b => pairing(a, b)));
  const terms = [matrix[0][0] * u*u, 2 * matrix[0][1] * u*v, matrix[1][1] * v*v];
  return {matrix, terms, squared: terms.reduce((sum, term) => sum + term, 0)};
}
