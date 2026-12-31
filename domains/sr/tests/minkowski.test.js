const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(__dirname + "/../graphics/models/minkowski/model.js", "utf8");
const {boost, diagram, eventB, intervalSquared} = require("node:vm").runInNewContext(
  source + "\n({boost, diagram, eventB, intervalSquared})"
);
function close(a, b) { assert.ok(Math.abs(a - b) < 1e-10, a + " ≠ " + b); }

test("rest frame and physical velocity limits", () => {
  close(diagram(0.6).primed.x, 0);
  close(diagram(0.6).primed.ct, 4);
  for (const beta of [-1, 1, NaN, 1.1]) assert.throws(() => diagram(beta), /Require/);
});

test("every slider position preserves interval, light rays and calibrated projections", () => {
  for (let i = -90; i <= 90; i++) {
    const beta = i / 100;
    const {primed, xUnit, ctUnit} = diagram(beta);
    close(intervalSquared(primed), 16);
    close(intervalSquared(xUnit), -1);
    close(intervalSquared(ctUnit), 1);
    for (const x of [-1, 1]) close(intervalSquared(boost({x, ct: 1}, beta)), 0);
    for (const axis of ["x", "ct"]) {
      close(boost(primed, -beta)[axis], eventB[axis]);
      close(primed.x * xUnit[axis] + primed.ct * ctUnit[axis], eventB[axis]);
    }
  }
});
