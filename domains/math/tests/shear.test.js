const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(__dirname + "/../graphics/models/shear/model.js", "utf8");
const {shear, pairing, covector, metric} = require("node:vm").runInNewContext(
  source + "\n({shear, pairing, covector, metric})"
);
test("components reconstruct the fixed arrow and read the original levels", () => {
  for (let i = -40; i <= 40; ++i) {
    const {components, weights, position, value} = shear(i / 20);
    const [x, y] = position(...components);
    assert.ok(Math.abs(x - 3) < 1e-10 && y === 2);
    assert.equal(weights[0], pairing(covector, position(1, 0)));
    assert.equal(weights[1], pairing(covector, position(0, 1)));
    assert.ok(Math.abs(value - 24) < 1e-10);
  }
  assert.deepEqual([...shear(1).components], [5, 2]);
  assert.deepEqual([...shear(1).weights], [4, 2]);
});

test("both metric indices transform and the Euclidean lengths stay fixed", () => {
  for (let i = -40; i <= 40; ++i) {
    const k = i / 20;
    const {matrix: [[a, b], [c, d]], squared} = metric(shear(k));
    assert.ok(a === 1 && b === -k && c === -k && d === 1 + k*k);
    assert.ok(Math.abs(squared - 13) < 1e-10);
    // A second vector on the unit circle, expressed in the sheared chart.
    const u = .6 + .8*k;
    assert.ok(Math.abs(a*u*u + (b+c)*u*.8 + d*.64 - 1) < 1e-10);
  }
  assert.deepEqual([...metric(shear(1)).terms], [25, -20, 8]);
});
