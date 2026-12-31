const {test} = require("node:test");
const assert = require("node:assert/strict");
const source = require("node:fs").readFileSync(__dirname + "/../graphics/models/emission/model.js", "utf8");
const {emission, L} = require("node:vm").runInNewContext(source + "\n({emission, L})");
const close = (a, b) => assert.ok(Math.abs(a - b) < 1e-10, a + " ≠ " + b);

test("the two light pulses transform as a system at rest", () => {
  for (let i = 0; i <= 90; ++i) {
    const beta = i / 100;
    const {left, right, total, gamma, excess} = emission(beta);
    close(left, emission(-beta).right);
    close(right - left, beta * total);
    close(total, gamma * L);
    close(total - L, excess);
    close(4 * left * right, L * L);
  }
  for (const beta of [NaN, 1, -1]) assert.throws(() => emission(beta), /Require/);
});

test("worked example and slow observer limit", () => {
  const {left, right, excess} = emission(.6);
  close(left, 25);
  close(right, 100);
  close(excess, 25);
  close(emission(0).excess, 0);
  const beta = 0.0001;
  assert.ok(Math.abs(2 * emission(beta).excess / beta ** 2 - L) < 0.00001);
});
