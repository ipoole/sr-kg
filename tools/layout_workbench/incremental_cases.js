"use strict";

// Expansion deltas from the viewer's two-hop GR-1.6 and three-hop Foundations
// contexts. Offsets are relative to the fitted module centre, in workbench units.
const expansionCases = [
  {anchor: "GR-1.6", modules: ["MATHS-2"], added: {
    "MATHS-2.1": ["Tensor field",42.09,16.31],
    "MATHS-2.2": ["Abstract and component indices",-42.27,-36.58],
    "MATHS-2.3": ["Tensor transformation law",15.84,-103.16],
  }, edges: [
    ["GR-1.6","MATHS-2.3"],
    ["MATHS-2.3","MATHS-1"],
    ["MATHS-2.3","MATHS-2.1"],
    ["MATHS-2.3","MATHS-2.2"],
  ]},
  {anchor: "SR-3.6", modules: ["SR-1"], added: {
    "SR-1.5": ["Lorentz transformations",-61.94,-147.15],
    "SR-1.6": ["Metric tensor",39.61,-150.97],
  }, edges: [
    ["SR-1.6","SR-1.5"],
    ["SR-3.5","SR-1.6"],
  ]},
  {anchor: "GR-5.6", modules: ["GR-3"], added: {
    "GR-3.1": ["Connection",-33.49,120.87],
    "GR-3.3": ["Covariant derivative",51.49,42.9],
    "GR-3.10": ["Four-velocity in curved spacetime",122.31,21.43],
  }, edges: [
    ["GR-3.3","GR-3.1"],
    ["GR-3.3","MATHS-2"],
    ["GR-5.2","GR-3.10"],
    ["GR-5.4","GR-3.3"],
  ]},
  {anchor: "SR-6.12", modules: ["SR-4","SR-3"], added: {
    "SR-3.1": ["Proper time",-48.17,-25.4],
    "SR-3.3": ["Position four-vector",41.98,48.47],
    "SR-3.4": ["Velocity four-vector",42.3,-79.18],
    "SR-3.5": ["Momentum four-vector",-48.25,-181.89],
    "SR-4.2": ["Action principle",-113.34,-7.71],
    "SR-4.3": ["Euler–Lagrange equations",-111.67,-92.31],
    "SR-4.10": ["Field equations",-2.31,-189.17],
  }, edges: [
    ["SR-3.4","MATHS-1"],
    ["SR-3.4","SR-3.1"],
    ["SR-3.4","SR-3.3"],
    ["SR-3.5","SR-1"],
    ["SR-3.5","SR-3.4"],
    ["SR-4.3","SR-4.2"],
    ["SR-6.5","SR-3.4"],
    ["SR-6.5","SR-3.5"],
    ["SR-6.5","SR-4.3"],
    ["SR-6.6","SR-4.2"],
    ["SR-6.6","SR-4.10"],
  ]},
];

function incrementalCases(examples, api) {
  const c9 = api.algorithms.find(a => a.id === "grid-sized");
  const quote = JSON.stringify;

  function makeCase(title, anchor, beforeDot, dot, preferred) {
    const before = api.parseDot(beforeDot);
    const positions = c9.layout({graph: before, anchor, positions: {[anchor]: {x: 0, y: 0}}});
    const graph = api.parseDot(dot);
    const exposed = Object.fromEntries(graph.nodes.map(({id}) =>
      [id, positions[id] ?? preferred(id, positions, graph)]));
    const start = api.captureStart(exposed, anchor);
    start.previous = {dot: beforeDot, positions};
    return {title, dot, start};
  }

  const cases = expansionCases.map(({anchor, modules, added, edges}) => {
    const before = examples.find(e => e.mixed && e.anchor === anchor);
    const lines = before.dot.split("\n").slice(0, -1)
      .filter(line => !modules.some(id => line.includes(quote(id))));
    for (const [id, [label]] of Object.entries(added)) {
      lines.push("  " + quote(id) + " [label=" + quote(id + "\n" + label) + "];");
    }
    for (const [from, to] of edges) lines.push("  " + quote(from) + " -> " + quote(to) + ";");
    return makeCase(anchor + " · Open " + modules.join(" + "), anchor, before.dot,
      lines.join("\n") + "\n}", (id, positions) => {
        const centre = positions[id.split(".")[0]];
        const [, dx, dy] = added[id];
        return {x: centre.x + dx, y: centre.y + dy};
      });
  });

  // Only one hop is visible initially. New siblings share the same preferred
  // position deliberately, exercising placement when there is no reserved box.
  const metric = examples.find(e => !e.mixed && e.anchor === "GR-1.6");
  const firstEdges = api.parseDot(metric.dot).edges.filter(e => e.from === metric.anchor);
  const firstIds = [metric.anchor, ...firstEdges.map(e => e.to)];
  const firstHop = metric.dot.split("\n").filter(line =>
    !line.includes('"') || firstIds.some(id => line.startsWith("  " + quote(id) + " [")) ||
    line.startsWith("  " + quote(metric.anchor) + " ->")).join("\n");
  cases.push(makeCase("GR-1.6 · Grow from 1 to 2 hops", metric.anchor, firstHop, metric.dot,
    (id, positions, graph) => {
      const parent = positions[graph.edges.find(e => e.to === id).from];
      return {x: parent.x, y: parent.y + 2 * api.nodeRadius};
    }));
  return cases;
}

if (typeof module !== "undefined") module.exports = incrementalCases;
