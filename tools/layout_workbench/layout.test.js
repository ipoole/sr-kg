"use strict";

const assert = require("node:assert/strict");
const {test} = require("node:test");
const {
  parseDot, gridPositions, nodeBounds, captureStart, decodeCase, encodeCase,
  algorithms, rectangle, edgeSegment, measure, reachableGraph, labelLines, nudge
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

test("workbench offers PhysicsKG Fit++ and seven hierarchy layouts", () => {
  assert.deepEqual(algorithms.map(({id}) => id),
    ["fit-plus-plus", "nudged", "shorter-edges", "grid", "grid-centre", "grid-flexible", "grid-horizontal", "grid-sized"]);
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

test("C4 shortens the branching layout without changing ranks or its input", () => {
  const graph = parseDot(require("./examples.js")[0].dot);
  const bounds = Object.fromEntries(graph.nodes.map(({id}) => [id, nodeBounds(50)]));
  const input = {graph, bounds, positions: gridPositions(graph, bounds), anchor: "A"};
  const original = structuredClone(input);
  const baseline = staggered(input);
  const c4 = algorithms.find(a => a.id === "shorter-edges").layout(input);
  assert.ok(measure(graph, c4, bounds).edgeLength < measure(graph, baseline, bounds).edgeLength);
  assert.ok(baseline.B.x > baseline.C.x && c4.B.x < c4.C.x);
  for (const {id} of graph.nodes) assert.equal(c4[id].y, baseline[id].y);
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
});

test("two children preserve the shorter turn unless initially collinear", () => {
  const pair = parseDot("digraph { A -> B; A -> C }");
  const swapped = {...positions, B: positions.C, C: positions.B};
  assert.equal(measure(pair, swapped, bounds, positions).siblingChanges, 1);
  const line = {...positions, A: {x: 205, y: 280}};
  assert.equal(measure(pair, swapped, bounds, line).siblingChanges, 0);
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

test("C7 wraps the GR-1.6 grandchildren without crossings or box overlaps", () => {
  const example = require("./examples.js").find(item => item.anchor === "GR-1.6");
  const graph = parseDot(example.dot);
  const anchor = example.anchor;
  const positions = Object.fromEntries(graph.nodes.map(({id}, i) => [id, {x: i + 17, y: 31}]));
  const input = {graph, anchor, positions};
  const flexible = algorithms.find(a => a.id === "grid-flexible");
  const boxes = flexible.bounds(graph);
  const before = centreGrid.layout(input);
  const after = flexible.layout(input);
  const metrics = measure(graph, after, boxes, positions);
  const length = p => graph.edges.reduce((sum, {from, to}) =>
    sum + Math.hypot(p[from].x - p[to].x, p[from].y - p[to].y), 0);
  assert.equal(graph.nodes.length, 9);
  assert.equal(graph.edges.length, 8);
  assert.deepEqual(after[anchor], positions[anchor]);
  assert.deepEqual(after, flexible.layout({...input, positions: {[anchor]: positions[anchor]}}));
  assert.ok(metrics.width < measure(graph, before, boxes, positions).width);
  assert.ok(length(after) < length(before));
  assert.equal(metrics.crossings, 0);
  assert.equal(metrics.overlaps, 0);
  assert.ok(graph.edges.every(({from, to}) => after[from].y < after[to].y));
});

test("C8 only allows horizontal edges between consecutive nodes on a row", () => {
  const horizontal = algorithms.find(a => a.id === "grid-horizontal");
  for (const example of require("./examples.js")) {
    const full = parseDot(example.dot);
    const anchor = example.anchor ?? full.nodes[0].id;
    const graph = reachableGraph(full, anchor);
    const points = horizontal.layout({graph, anchor, positions: {[anchor]: {x: 0, y: 0}}});
    assert.deepEqual(points[anchor], {x: 0, y: 0});
    let count = 0;
    for (const {from, to} of graph.edges) {
      const a = points[from], b = points[to];
      assert.ok(a.y <= b.y);
      if (a.y !== b.y) continue;
      count++;
      for (const p of Object.values(points)) {
        if (p.y === a.y) assert.ok(p.x <= Math.min(a.x, b.x) || p.x >= Math.max(a.x, b.x));
      }
    }
    if (!example.mixed && anchor === "GR-1.6") assert.ok(count >= 2);
  }
});

test("mixed examples preserve module geometry, positions and reachable links on save", () => {
  const mixed = require("./examples.js").filter(e => e.mixed);
  assert.equal(mixed.length, 4);
  for (const e of mixed) {
    const {graph, start} = decodeCase(encodeCase(e.dot, captureStart(e.positions, e.anchor)));
    assert.deepEqual(start.positions, e.positions);
    assert.deepEqual(reachableGraph(graph, e.anchor), graph);
    const modules = graph.nodes.filter(n => n.roundedBox);
    assert.ok(modules.length >= 2 && modules.length < graph.nodes.length);
    for (const node of modules) {
      assert.ok(node.label.startsWith(node.id + "\n"));
      assert.ok(node.roundedBox.halfWidth > 55 && node.roundedBox.halfHeight > 60);
    }
  }
  assert.throws(() => parseDot('digraph { A [module="10 20 8"] }'), /corner radius/);
});

test("mixed edges meet straight sides and rounded corners", () => {
  const {visibleSegment} = require("./layout.js");
  const box = {halfWidth: 100, halfHeight: 100, radius: 20};
  const a = {x: 0, y: 0};
  assert.deepEqual(visibleSegment(a, {x: 200, y: 0}, box), [{x: 100, y: 0}, {x: 173, y: 0}]);
  const [p] = visibleSegment(a, {x: 300, y: 300}, box, box);
  assert.ok(Math.abs(p.x - (80 + 20 / Math.SQRT2)) < 1e-6);
  assert.equal(visibleSegment(a, {x: 150, y: 0}, box, box), null);
});

const sized = algorithms.find(a => a.id === "grid-sized");

test("C9 preserves C8 coordinates for every concept-only example and anchor", () => {
  const c8 = algorithms.find(a => a.id === "grid-horizontal");
  for (const example of require("./examples.js").filter(e => !e.mixed)) {
    const full = parseDot(example.dot);
    for (const {id: anchor} of full.nodes) {
      const graph = reachableGraph(full, anchor);
      const input = {graph, anchor, positions: {[anchor]: {x: 120, y: -50}}};
      assert.deepEqual(sized.bounds(graph), c8.bounds(graph));
      assert.deepEqual(sized.layout(input), c8.layout(input));
    }
  }
});

test("C9 respects module footprints with concept and module anchors", () => {
  for (const example of require("./examples.js").filter(e => e.mixed)) {
    const full = parseDot(example.dot);
    for (const {id: anchor} of full.nodes) {
      const graph = reachableGraph(full, anchor);
      const boxes = sized.bounds(graph);
      const points = sized.layout({graph, anchor, positions: example.positions});
      assert.deepEqual(points[anchor], example.positions[anchor]);
      const metrics = measure(graph, points, boxes, example.positions);
      assert.equal(metrics.upward, 0);
      if (anchor === example.anchor) {
        assert.equal(metrics.circleHits, 0);
        assert.equal(metrics.overlaps, 0);
      }
      for (const {id, roundedBox} of graph.nodes) {
        if (!roundedBox) continue;
        assert.equal(boxes[id].left, roundedBox.halfWidth + 13.5);
        assert.equal(boxes[id].bottom, roundedBox.halfHeight + 13.5);
        const a = rectangle(points[id], boxes[id]);
        for (const {id: other} of graph.nodes) {
          if (id === other) continue;
          const b = rectangle(points[other], boxes[other]);
          assert.ok(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top,
            `${anchor}: ${id} overlaps ${other}`);
        }
      }
    }
  }
});

const {incremental, paired, displacement, nodeRadius} = require("./layout.js");
const transitions = require("./incremental_cases.js")(require("./examples.js"), require("./layout.js"));

for (const example of transitions) {
  test("C10 holds retained nodes and clears new footprints: " + example.title, () => {
    const {graph, start} = decodeCase(encodeCase(example.dot, example.start));
    assert.deepEqual(start, example.start);
    assert.deepEqual(reachableGraph(graph, start.anchor), graph);
    const input = {graph, positions: start.positions, previous: start.previous.positions, anchor: start.anchor};
    const saved = JSON.stringify(input);
    const result = incremental.layout(input);
    assert.deepEqual(incremental.layout(input), result);
    assert.equal(JSON.stringify(input), saved);
    const metrics = measure(graph, result, incremental.bounds(graph));
    assert.equal(metrics.overlaps, 0);
    assert.equal(metrics.circleHits, 0);
    for (const {id} of graph.nodes) {
      if (Object.hasOwn(input.previous, id)) assert.deepEqual(result[id], input.previous[id]);
    }
    const movement = p => displacement(graph, input.previous, input.positions, p);
    const fresh = movement(sized.layout(input));
    assert.equal(movement(result).retainedMax, 0);
    assert.ok(fresh.retainedMean > 0);
    assert.ok(movement(result).addedMean < fresh.addedMean);
  });
}

test("C10 respects a hand-moved node and ignores removed nodes", () => {
  const graph = parseDot("digraph { A -> B -> C }");
  const previous = {A: {x: 0, y: 0}, B: {x: 0, y: 150}, removed: {x: 0, y: 400}};
  const positions = {A: previous.A, B: {x: 40, y: 150}, C: previous.removed};
  const result = incremental.layout({graph, positions, anchor: "A", previous});
  assert.deepEqual(result, positions);
  assert.deepEqual(displacement(graph, previous, positions, result),
    {retainedMean: 20, retainedMax: 40, addedMean: 0});
});

test("C10 can escape a footprint larger than its local search area", () => {
  const graph = parseDot('digraph { A [module="3000 2000 50"]; A -> B }');
  const previous = {A: {x: 0, y: 0}};
  const result = incremental.layout({graph, anchor: "A", previous, positions: {...previous, B: previous.A}});
  assert.deepEqual(result.A, previous.A);
  assert.equal(measure(graph, result, incremental.bounds(graph)).overlaps, 0);
});

test("C11 frees SR-3.5's preferred position by nudging SR-3.4", () => {
  const example = transitions.find(e => e.start.anchor === "SR-6.12");
  const graph = parseDot(example.dot);
  const input = {...example.start, graph, previous: example.start.previous.positions};
  const base = incremental.layout(input);
  const result = paired.layout(input);
  assert.ok(base["SR-3.5"].y < base["SR-6.5"].y);
  assert.deepEqual(result["SR-3.5"], input.positions["SR-3.5"]);
  assert.ok(result["SR-3.5"].y > result["SR-6.5"].y);
  const dx = result["SR-3.4"].x - base["SR-3.4"].x;
  assert.ok(dx > 0 && dx <= nodeRadius);
  assert.ok(measure(graph, result, sized.bounds(graph)).edgeLength <
    measure(graph, base, sized.bounds(graph)).edgeLength);
});

test("C11 leaves the old graph fixed and does not degrade C10 across all transitions", () => {
  for (const {dot, start} of transitions) {
    const graph = parseDot(dot);
    const input = {graph, positions: start.positions, previous: start.previous.positions, anchor: start.anchor};
    const saved = JSON.stringify(input);
    const result = paired.layout(input);
    assert.deepEqual(paired.layout(input), result);
    assert.equal(JSON.stringify(input), saved);
    assert.equal(displacement(graph, input.previous, input.positions, result).retainedMax, 0);
    const metrics = points => measure(graph, points, paired.bounds(graph), input.positions);
    const before = metrics(incremental.layout(input));
    const after = metrics(result);
    for (const key of ["overlaps", "circleHits", "upward", "crossings", "movement", "edgeLength"]) {
      assert.ok(after[key] <= before[key], start.anchor + " " + key);
    }
  }
});
