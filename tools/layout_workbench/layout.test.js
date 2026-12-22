"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const {
  parseDot, gridPositions, nodeBounds, captureStart, decodeCase, encodeCase,
  algorithms, edgeSegment, measure, reachableGraph, labelLines, nudge
} = require("./layout.js");

const graph = parseDot("digraph { A -> B -> C; A -> C; }");
const bounds = {A: nodeBounds(36), B: nodeBounds(115), C: nodeBounds(36)};
const positions = {A: {x: 120, y: 50}, B: {x: 360, y: 200}, C: {x: 50, y: 360}};

test("larger SR and GR snapshots open with their entire context reachable and positioned", () => {
  const examples = require("./examples.js");
  for (const [anchor, nodes, edges] of [
    ["SR-6.6", 17, 25], ["SR-6.12", 35, 63], ["GR-5.6", 17, 24], ["GR-7.7", 27, 40]
  ]) {
    const example = examples.find(item => item.anchor === anchor);
    const data = decodeCase(encodeCase(example.dot, captureStart(example.positions, anchor)));
    assert.equal(data.graph.nodes.length, nodes);
    assert.equal(data.graph.edges.length, edges);
    assert.deepEqual(reachableGraph(data.graph, anchor), data.graph);
  }
});

test("anchor context follows outgoing paths, including cycles and shared descendants", () => {
  const full = parseDot("digraph { A -> B -> C -> B; A -> C; D -> C; E }");
  const fromA = reachableGraph(full, "A");
  assert.deepEqual(fromA.nodes.map(node => node.id), ["A", "B", "C"]);
  assert.deepEqual(fromA.edges, full.edges.slice(0, 4));
  assert.deepEqual(reachableGraph(full, "D").nodes.map(node => node.id), ["B", "C", "D"]);
  assert.deepEqual(reachableGraph(full, "E"), {nodes: [full.nodes[4]], edges: []});
});

test("parses directed edge chains, quoted labels, and isolated nodes", () => {
  const source = `strict digraph sample {
    // An edge can introduce implicit nodes
    "A-1" -> B -> C [color=blue]
    B -> C;
    "A-1" [label="A \\"quoted\\" example"]
    D
  }`;
  const parsed = parseDot(source);
  assert.deepEqual(parsed.nodes, [
    {id: "A-1", label: 'A "quoted" example'},
    {id: "B", label: "Node B"},
    {id: "C", label: "Node C"},
    {id: "D", label: "Node D"}
  ]);
  assert.deepEqual(parsed.edges, [{from: "A-1", to: "B"}, {from: "B", to: "C"}]);
});

test("DOT label breaks extend the collision box below the circle", () => {
  const parsed = parseDot('digraph { A [label="SR-1.11\\nLight cone"] }');
  assert.equal(parsed.nodes[0].label, "SR-1.11\nLight cone");
  assert.deepEqual(nodeBounds(80, 18, 2), {left: 53, right: 53, top: 33, bottom: 65.35});
});

test("long names wrap once below the identifier and short names stay intact", () => {
  const width = text => text.length * 8;
  assert.deepEqual(labelLines("SR-1.2\nConstancy of the speed of light", width),
    ["SR-1.2", "Constancy of the", "speed of light"]);
  assert.deepEqual(labelLines("SR-1.11\nLight cone", width), ["SR-1.11", "Light cone"]);
  assert.deepEqual(labelLines("SR-1.8\nTransformations", width), ["SR-1.8", "Transformations"]);
});

test("rejects invalid graphs with actionable errors", () => {
  assert.throws(() => parseDot("digraph { A -> }"), /Expected a DOT identifier/);
  assert.throws(() => parseDot("digraph { A -- B }"), /Unsupported DOT syntax on line 1/);
  assert.throws(() => parseDot("digraph { A -> A }"), /Self-edges/);
  assert.throws(() => parseDot("digraph { }"), /at least one node/);
});

test("case round trips the graph, saved start and anchor independently of draft edits", () => {
  const dot = "digraph { A -> B -> C; A -> C; }";
  const start = captureStart(positions, "B");
  const draft = captureStart(start.positions, start.anchor);
  draft.positions.B.x += 80;
  draft.anchor = "C";
  const restored = decodeCase(encodeCase(dot, start));
  assert.deepEqual(restored, {dot, graph, start: {positions, anchor: "B"}});
  assert.notDeepEqual(restored.start, draft);
  assert.throws(() => decodeCase(encodeCase(dot, {...start, anchor: "Z"})), /anchor/);
  assert.throws(() => decodeCase(encodeCase(dot, {...start, positions: {}})), /position for A/);
});

test("the initial grid reserves the space occupied by long labels", () => {
  assert.ok(bounds.B.right > bounds.A.right);
  assert.ok(bounds.B.bottom > bounds.B.top);
  const grid = gridPositions(graph, bounds);
  assert.equal(measure(graph, grid, bounds).overlaps, 0);
  assert.ok(measure(graph, grid, bounds).width > 2 * bounds.B.right);
});

test("reference layouts are repeatable and keep the anchor fixed", () => {
  for (const {layout} of algorithms) {
    const input = {graph, positions, bounds, anchor: "B"};
    const result = layout(input);
    assert.deepEqual(result, layout(input));
    assert.deepEqual(result.B, positions.B);
    assert.equal(measure(graph, result, bounds, positions).overlaps, 0);
    assert.equal(positions.B.x, 360);
  }
});

test("workbench offers both Fit++ variants and five hierarchy layouts", () => {
  assert.deepEqual(algorithms.map(({id}) => id),
    ["fit-plus-plus", "progressive", "nudged", "narrow-gaps", "shorter-edges", "grid", "grid-centre"]);
});

const grid = algorithms.find(candidate => candidate.id === "grid");
const centreGrid = algorithms.find(candidate => candidate.id === "grid-centre");

test("C6 uses the free centre below GR-4.7 and leaves room in the following row", () => {
  const example = require("./examples.js").find(item => item.anchor === "GR-7.7");
  const anchor = "GR-4.7";
  const graph = reachableGraph(parseDot(example.dot), anchor);
  const input = {...example, graph, anchor};
  const result = centreGrid.layout(input);
  assert.equal(result["GR-1.7"].x, result[anchor].x);
  assert.equal(result["GR-1.7"].y, result["GR-4.2"].y);
  const boxes = centreGrid.bounds(graph);
  const before = measure(graph, grid.layout(input), boxes);
  const after = measure(graph, result, boxes);
  // Nudging may use up to 10% of a 110 × 120 box on either axis.
  const points = Object.values(result);
  points.forEach((a, index) => {
    for (const b of points.slice(index + 1)) {
      assert.ok(Math.abs(a.x - b.x) >= 99 || Math.abs(a.y - b.y) >= 108);
    }
  });
  assert.equal(after.upward, 0);
  assert.ok(after.edgeLength < before.edgeLength);
  assert.ok(after.crossings < before.crossings);
});

test("C6 uses numeric node order even when the DOT and horizontal orders are reversed", () => {
  const graph = parseDot('digraph { A -> "SR-1.10"; A -> "SR-1.9" }');
  const positions = {A: {x: 0, y: 0}, "SR-1.10": {x: -1, y: 0}, "SR-1.9": {x: 1, y: 0}};
  const result = centreGrid.layout({graph, positions, anchor: "A"});
  assert.ok(result["SR-1.9"].x < result["SR-1.10"].x);
});

test("C6 is independent of starting coordinates relative to the anchor", () => {
  const example = require("./examples.js").find(item => item.anchor === "GR-7.7");
  const graph = parseDot(example.dot);
  const original = centreGrid.layout({...example, graph});
  const positions = Object.fromEntries(graph.nodes.map(({id}, index) =>
    [id, {x: -example.positions[id].x + 15.75, y: index * 3.5}]));
  const moved = centreGrid.layout({...example, graph, positions});
  const offset = positions[example.anchor];
  for (const {id} of graph.nodes) {
    assert.equal(moved[id].x, original[id].x + offset.x);
    assert.equal(moved[id].y, original[id].y + offset.y);
  }
});

test("C6 can put either middle sibling on the central column", () => {
  for (const parent of ["B", "C"]) {
    const graph = parseDot(`digraph { A -> B; A -> C; ${parent} -> D; ${parent} -> E }`);
    const positions = {A: {x: 0, y: 0}, B: {x: -1, y: 1}, C: {x: 1, y: 1},
      D: {x: -1, y: 2}, E: {x: 1, y: 2}};
    const result = centreGrid.layout({graph, positions, anchor: "A"});
    assert.deepEqual([result.D.x, result.E.x], parent === "B" ? [-240, 0] : [0, 240]);
  }
});

test("C5 excludes adjacent slots and reuses columns two rows later", () => {
  const graph = parseDot("digraph { A -> B; A -> C; B -> D; C -> D }");
  const positions = {A: {x: 12, y: 6}, B: {x: -1, y: 0}, C: {x: 1, y: 0}, D: {x: 0, y: 1}};
  const result = grid.layout({graph, positions, anchor: "A"});
  assert.deepEqual(result, {
    A: positions.A, B: {x: -108, y: 81}, C: {x: 132, y: 81}, D: {x: 12, y: 156}
  });
  for (const box of Object.values(grid.bounds(graph))) {
    assert.equal(box.left + box.right, 110);
    assert.equal(box.top + box.bottom, 120);
  }
});

test("C5 swaps adjacent siblings to shorten crossed branches without moving slots", () => {
  const graph = parseDot("digraph { A -> B -> D; A -> C -> E }");
  const positions = {A: {x: 0, y: 0}, B: {x: -10, y: 1}, C: {x: 10, y: 1},
    D: {x: 10, y: 2}, E: {x: -10, y: 2}};
  const result = grid.layout({graph, positions, anchor: "A"});
  assert.ok(result.B.x > result.C.x);
  assert.ok(result.D.x > result.E.x);
  assert.equal(measure(graph, result, grid.bounds(graph)).crossings, 0);
});

const staggered = algorithms.find(candidate => candidate.id === "nudged").layout;

test("staggered layers halve the vertical step and respect the original side of the parent", () => {
  const input = {graph, positions, bounds, anchor: "A"};
  const result = staggered(input);
  const fullStep = bounds.A.bottom + bounds.B.top + 32;
  assert.ok(Math.abs(result.B.y - result.A.y - fullStep / 2) < 1e-6);
  assert.ok(result.B.x > result.A.x);
  assert.ok(result.C.x < result.B.x);
  assert.equal(measure(graph, result, bounds).upward, 0);
});

test("staggered layers preserve order across wide odd and even rows", () => {
  const fan = parseDot("digraph { A -> B -> G; A -> C -> H; A -> D -> I; A -> E -> J; A -> F }");
  const initial = Object.fromEntries(fan.nodes.map(({id}, i) => [id, {x: -i * 50, y: i * 10}]));
  const sizes = Object.fromEntries(fan.nodes.map(({id}) => [id, nodeBounds(id === "D" ? 520 : 80)]));
  const result = staggered({graph: fan, positions: initial, bounds: sizes, anchor: "A"});
  for (const row of ["BCDEF", "GHIJ"]) {
    for (let i = 1; i < row.length; i++) assert.ok(result[row[i]].x < result[row[i - 1]].x);
  }
  assert.equal(measure(fan, result, sizes).overlaps, 0);
  for (const {from, to} of fan.edges) assert.ok(result[from].y < result[to].y);
});

test("C3 places GR-4.1 in the narrow gap that C2 skips", () => {
  const c3 = algorithms.find(candidate => candidate.id === "narrow-gaps").layout;
  const example = require("./examples.js").find(item => item.anchor === "GR-7.7");
  const graph = parseDot(example.dot);
  // Use fixed label widths so the gap is independent of browser fonts.
  function place(layout, labelWidth) {
    const boxes = Object.fromEntries(graph.nodes.map(({id}) =>
      [id, nodeBounds(id === "GR-4.1" ? labelWidth : 100, 27, 3)]));
    return layout({...example, graph, bounds: boxes});
  }
  // The gap is 157 units wide. A 172.5-unit box fits with shared padding.
  const original = place(staggered, 150);
  assert.ok(original["GR-4.1"].x < original["GR-4.2"].x);
  const result = place(c3, 150);
  const x = result["GR-4.1"].x;
  assert.ok(x > result["GR-4.2"].x && x < result["GR-1.7"].x);
  // A 201-unit box would require more than 10% overlap on either side.
  const wider = place(c3, 180);
  assert.ok(wider["GR-4.1"].x < wider["GR-4.2"].x);
});

test("C4 shortens the branching layout without changing ranks or the C3 input", () => {
  const graph = parseDot(require("./examples.js")[0].dot);
  const bounds = Object.fromEntries(graph.nodes.map(({id}) => [id, nodeBounds(50)]));
  const input = {graph, bounds, positions: gridPositions(graph, bounds), anchor: "A"};
  const original = structuredClone(input);
  const c3 = algorithms.find(a => a.id === "narrow-gaps").layout(input);
  const c4 = algorithms.find(a => a.id === "shorter-edges").layout(input);
  assert.ok(measure(graph, c4, bounds).edgeLength < measure(graph, c3, bounds).edgeLength);
  assert.ok(c3.B.x > c3.C.x && c4.B.x < c4.C.x);
  for (const {id} of graph.nodes) assert.equal(c4[id].y, c3[id].y);
  assert.deepEqual(input, original);
});

test("C4 keeps the original order when swapping siblings gives equal edge length", () => {
  const input = {graph: parseDot("digraph { A -> B; A -> C }"), positions,
    bounds: {A: bounds.A, B: bounds.A, C: bounds.A}, anchor: "A"};
  const result = algorithms.find(a => a.id === "shorter-edges").layout(input);
  assert.ok(result.B.x > result.C.x);
});

test("nudging clears a direct edge with the smallest move and leaves the anchor fixed", () => {
  const line = {A: {x: 0, y: 0}, B: {x: 200, y: 5}, C: {x: 400, y: 0}};
  const input = {graph: parseDot("digraph { A -> C; B }"), bounds, anchor: "A"};
  assert.equal(measure(input.graph, line, bounds).circleHits, 1);
  const result = nudge(input, structuredClone(line));
  assert.deepEqual(result.B, {x: 200, y: 33});
  assert.equal(measure(input.graph, result, bounds).circleHits, 0);
  assert.deepEqual(nudge({...input, anchor: "B"}, structuredClone(line)), line);
});

test("nudging clears the broad face and rounded corners of a compact module", () => {
  const graph = parseDot("digraph { A -> C; B }");
  const box = {halfWidth: 50, halfHeight: 54, radius: 18};
  graph.nodes.find(n => n.id === "B").roundedBox = box;
  const input = {graph, bounds, anchor: "A"};
  // This line misses a normal circle but passes through the bottom of the box.
  const horizontal = nudge(input, {A: {x: 0, y: 45}, B: {x: 200, y: 0}, C: {x: 400, y: 45}});
  assert.equal(horizontal.B.y, -15);
  const diagonal = nudge(input, {A: {x: 0, y: 0}, B: {x: 200, y: 120}, C: {x: 400, y: 400}});
  const gap = (diagonal.B.x - diagonal.B.y - (50 - 18) - (54 - 18)) / Math.SQRT2;
  assert.ok(Math.abs(gap - (18 + 6)) < 1e-6);
});

test("nudging allows shallow box overlap but rejects deeper overlap and new upward edges", () => {
  const boxes = {...bounds, D: bounds.A};
  const input = {graph: parseDot("digraph { A -> C; B; D }"), bounds: boxes, anchor: "A"};
  const gap = boxes.B.bottom + boxes.D.top;
  const run = overlap => nudge(input, {
    A: {x: 0, y: 0}, B: {x: 200, y: 5}, C: {x: 400, y: 0}, D: {x: 200, y: 33 + gap - overlap}
  });
  assert.equal(run(5).B.y, 33);
  assert.equal(run(15).B.y, -33);
  input.graph = parseDot("digraph { A -> C; A -> B; D }");
  assert.equal(run(15).B.y, 5);
});

test("nudging cannot trade an edge hit for one on a different edge", () => {
  const input = {graph: parseDot("digraph { A -> C; D -> E; B }"),
    bounds: {...bounds, D: bounds.A, E: bounds.A}, anchor: "A"};
  const result = nudge(input, {
    A: {x: 0, y: 0}, B: {x: 250, y: 5}, C: {x: 500, y: 0},
    D: {x: 100, y: 50}, E: {x: 400, y: 50}
  });
  assert.equal(result.B.y, -33);
});

const fitPlusPlus = algorithms.find(candidate => candidate.id === "fit-plus-plus").layout;

test("Fit++ follows incoming edges and picks the nearest placed shortest-path parent", () => {
  const diamond = parseDot("digraph { B -> A; A -> C; B -> D; D -> C; E }");
  const initial = {
    A: {x: 0, y: 0}, B: {x: -300, y: 0}, C: {x: 300, y: 0},
    D: {x: 280, y: 300}, E: {x: 40, y: 30}
  };
  const sizes = Object.fromEntries(diamond.nodes.map(({id}) => [id, nodeBounds(40)]));
  const result = fitPlusPlus({graph: diamond, positions: initial, bounds: sizes, anchor: "A"});
  assert.ok(Math.abs(result.B.x + sizes.A.left + sizes.B.right) < 0.05);
  assert.ok(Math.abs(result.C.x - sizes.A.right - sizes.C.left) < 0.05);
  const gap = result.D.y - sizes.D.top - (result.C.y + sizes.C.bottom);
  assert.ok(gap >= 0 && gap < 0.05);
  const fraction = result.D.y / initial.D.y;
  assert.ok(Math.abs(result.D.x - (result.C.x + (initial.D.x - result.C.x) * fraction)) < 1e-6);
  assert.deepEqual(result.E, initial.E);
});

test("Fit++ pushes a crowded node past previously placed obstacles", () => {
  const star = parseDot("digraph { A -> C; A -> B }");
  const initial = {A: {x: 0, y: 0}, B: {x: 10, y: 0}, C: {x: 20, y: 0}};
  const sizes = {A: nodeBounds(40), B: nodeBounds(40), C: nodeBounds(40)};
  const result = fitPlusPlus({graph: star, positions: initial, bounds: sizes, anchor: "A"});
  const step = sizes.A.right + sizes.B.left + 0.5;
  assert.deepEqual(result.B, {x: step, y: 0});
  assert.deepEqual(result.C, {x: 2 * step, y: 0});
});

test("horizontal order ignores compression and tied starting coordinates", () => {
  const original = {A: {x: -300, y: 0}, B: {x: 100, y: 0}, C: {x: 100, y: 300}};
  const compressed = {A: {x: 0, y: 0}, B: {x: 90, y: 0}, C: {x: 50, y: 300}};
  assert.equal(measure(graph, compressed, bounds, original).reversals, 0);
  compressed.A.x = 60;
  assert.equal(measure(graph, compressed, bounds, original).reversals, 1);
});

test("sibling order allows rotation across the angle wrap but detects swaps", () => {
  const fan = parseDot("digraph { A -> B; A -> C; A -> D; A -> D }");
  const initial = {A: {x: 0, y: 0}, B: {x: 300, y: 0}, C: {x: 0, y: 300}, D: {x: -300, y: 0}};
  const rotated = {A: initial.A, B: initial.D, C: {x: 0, y: -300}, D: initial.B};
  const boxes = {...bounds, D: bounds.A};
  const changes = points => measure(fan, points, boxes, initial).siblingChanges;
  assert.equal(changes(rotated), 0);
  assert.equal(changes({...rotated, B: rotated.C, C: rotated.B}), 1);

  const a4 = algorithms.find(candidate => candidate.id === "progressive");
  const result = a4.layout({graph: fan, positions: initial, bounds: boxes, anchor: "A"});
  const metrics = measure(fan, result, boxes, initial);
  assert.equal(metrics.siblingChanges, 0);
  assert.equal(metrics.overlaps, 0);
  assert.ok(metrics.width < measure(fan, initial, boxes).width);
});

test("two children preserve the shorter turn unless initially collinear", () => {
  const pair = parseDot("digraph { A -> B; A -> C }");
  const swapped = {...positions, B: positions.C, C: positions.B};
  assert.equal(measure(pair, swapped, bounds, positions).siblingChanges, 1);
  const line = {...positions, A: {x: 205, y: 280}};
  assert.equal(measure(pair, swapped, bounds, line).siblingChanges, 0);
});

test("progressive scoring contracts the first edge independently of later neighbours", () => {
  const a4 = algorithms.find(candidate => candidate.id === "progressive");
  const initial = {A: {x: 0, y: 0}, B: {x: 0, y: 840},
    C: {x: -200, y: 900}, D: {x: 200, y: 900}};
  const boxes = {...bounds, D: bounds.A};
  const run = dot => a4.layout({graph: parseDot(dot), positions: initial, bounds: boxes, anchor: "A"});
  const pair = run("digraph { A -> B }");
  const cluster = run("digraph { A -> B; B -> C; D -> B }");
  assert.deepEqual(cluster.B, pair.B);
  const clearance = boxes.A.bottom + boxes.B.top;
  assert.ok(cluster.B.y >= clearance && cluster.B.y < clearance + 1);
});

test("progressive Fit++ spreads collinear siblings", () => {
  const star = parseDot("digraph { A -> B; A -> C }");
  const initial = {A: {x: 0, y: 0}, B: {x: 200, y: 0}, C: {x: 400, y: 0}};
  const a4 = algorithms.find(candidate => candidate.id === "progressive");
  const result = a4.layout({graph: star, positions: initial, bounds, anchor: "A"});
  const metrics = measure(star, result, bounds, initial);
  assert.equal(metrics.overlaps, 0);
  assert.equal(metrics.edgeThroughNode, 0);
  assert.notEqual(result.B.y * result.C.x, result.B.x * result.C.y);
});

test("full ray scan reaches narrow gaps beyond overlapping obstacles", () => {
  const pair = parseDot("digraph { A -> B }");
  const samples = [];
  const obstacles = [[0, 50], [53, 90], [75, 120], [175, 210]].map(([left, right]) =>
    ({left, right, top: -10, bottom: 10}));
  fitPlusPlus({graph: pair, positions, bounds, anchor: "A"},
    (id, target, boxes, points, contract, scanRay) => {
      scanRay({x: 200, y: 0}, {x: 0, y: 0}, obstacles, point => samples.push(point.x));
      return points[id];
    });
  assert.ok(samples.some(x => x > 50 && x < 53));
  assert.ok(samples.some(x => x > 120 && x < 175));
  assert.ok(samples.every(x => obstacles.every(box => x < box.left || x > box.right)));
});

test("layers handle cycles and disconnected nodes deterministically", () => {
  const cycle = parseDot("digraph { A -> B -> A; C }");
  const input = {graph: cycle, positions, bounds, anchor: "C"};
  const result = staggered(input);
  assert.deepEqual(result, staggered(input));
  assert.deepEqual(result.C, positions.C);
  assert.equal(measure(cycle, result, bounds).upward, 1);
});

test("counts geometry consistently with clipped straight edges", () => {
  const crossed = parseDot("digraph { A -> B; C -> D; B -> F; E }");
  const points = {
    A: {x: 0, y: 0}, B: {x: 200, y: 200}, C: {x: 200, y: 0},
    D: {x: 0, y: 200}, E: {x: 100, y: 98}, F: {x: 300, y: 200}
  };
  const footprint = {left: 18, right: 18, top: 18, bottom: 37};
  const extents = Object.fromEntries(crossed.nodes.map(({id}) => [id, footprint]));
  const before = {...points, F: {x: 270, y: 200}};
  assert.deepEqual(edgeSegment({x: 0, y: 0}, {x: 80, y: 0}), [{x: 27, y: 0}, {x: 53, y: 0}]);
  assert.deepEqual(measure(crossed, points, extents, before), {
    movement: 5, reversals: 0, siblingChanges: 0, overlaps: 0, upward: 0, crossings: 1, circleHits: 2, edgeThroughNode: 2,
    edgeLength: 2 * Math.hypot(200, 200) + 100, width: 336, height: 255
  });
});
