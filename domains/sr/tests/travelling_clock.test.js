const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const source = fs.readFileSync(__dirname + "/../graphics/models/travelling_clock/model.js", "utf8");
const flight = require("node:vm").runInNewContext(source + "\nflight");
function close(a, b) { assert.ok(Math.abs(a - b) < 1e-9, a + " ≠ " + b); }

test("ten Earth seconds, including the worked comparison", () => {
  for (const [beta, corrected, received] of [[0,10,10], [.6,8,5], [.8,6,10/3],
      [.99,1.41067359797,.708881205]]) {
    const frame = flight(beta).at(10);
    close(frame.corrected, corrected);
    close(frame.received, received);
  }
  const journey = flight(.6);
  const frame = journey.at(10);
  close(frame.emissionTime, 6.25);
  close(frame.apparent, 3.75);
  close(frame.position, 6);
  assert.deepEqual(Array.from(frame.pulses, p => p.position), [2,4,6]);
  close(journey.kineticJoules / 3.6e15, 6241.355407894566);
  assert.equal(flight(0).kineticJoules, 0);
});

test("every slider velocity conserves light travel time and tick order", () => {
  for (let i = 0; i <= 99; i++) {
    for (const roundTrip of [false, true]) {
      const f = flight(i / 100, roundTrip);
      for (const t of f.ticks) {
        close(f.at(t.emitted).corrected, t.tick);
        close(t.arrival - t.emitted, t.position);
        if (t.arrival <= 40) close(f.at(t.arrival).received, t.tick);
      }
      for (let t = 0; t <= 40; t += .25) {
        const s = f.at(t);
        close(s.receivedRate, 1 / (f.gamma * (1 + (s.seenReturning ? -i : i) / 100)));
        if (roundTrip && t === 40) {
          close(s.position, 0);
          close(s.received, s.corrected);
        }
        close(s.emissionTime + s.apparent, t);
        assert.ok(s.received <= s.corrected + 1e-10 && s.corrected <= t);
        for (const p of s.pulses) {
          assert.ok(p.position > 0 && p.position <= s.position + 1e-10);
          close(p.position + t, f.ticks[p.tick-1].arrival);
        }
      }
    }
  }
  assert.throws(() => flight(1));
  assert.throws(() => flight(.6).at(-1));
});

test("Earth sees the turn twelve seconds after the ship reverses at 0.6c", () => {
  const f = flight(.6, true);
  close(f.at(20).position, 12);
  close(f.at(20).received, 10);
  close(f.at(20).corrected, 16);
  close(f.at(26).position, 8.4);
  close(f.at(26).apparent, 9.75);
  assert.equal(f.at(26).returning, true);
  assert.equal(f.at(26).seenReturning, false);
  close(f.at(32).received, 16);
  close(f.at(32).corrected, 25.6);
  close(f.at(33).received, 18);
  close(f.at(40).received, 32);
  close(f.at(40).corrected, 32);
  assert.equal(f.at(40).pulses.length, 0);
});
