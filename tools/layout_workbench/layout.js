"use strict";

const workbench = (() => {
  const {incrementalLayout, pairedLayout, geometry, visibleSegment, totalEdgeLength,
    nodeRadius, distanceEpsilon, gridBounds, directedRows, staggered, sizedBounds, flexibleGrid, sizeAwareGrid,
    nudge, gridHierarchy, numberedGrid, rectangle, edgeSegment} =
    typeof module === "undefined" ? kgGridLayout : require("../../srkg/viewer_assets/grid_layout.js");

  // Shared drawing and collision geometry, in graph units.
  const labelLineHeight = 16; // Distance between label baselines.
  const labelOffset = 14;     // Circle bottom to first baseline.
  const labelDescent = 5;     // Room below the last baseline.
  const labelWidthSlack = 4;  // Allow for text outlines and measurement rounding.
  const wrapWidth = 4 * nodeRadius; // Wrap names wider than two diameters.
  const gridGap = 48;         // Initial spacing for DOT without saved positions.
  const padding = 15;         // Extra space around the circle and label.
  const extentScale = 0.95;   // Taper side and bottom padding for large labels.

  // Numerical tolerances for coincident points, rays and nearly tied turns.
  const angleEpsilon = 1e-8;
  const turnProductEpsilon = 1e-10;

  function parseDot(source) {
    const tokens = [];
    const lexer = /\s+|\/\/[^\n]*|#[^\n]*|\/\*[\s\S]*?\*\/|"(?:\\[^]|[^"\\])*"|->|[{}\[\];=,]|[A-Za-z_\u0080-\uffff][\w\u0080-\uffff]*|-?(?:\d+(?:\.\d*)?|\.\d+)/y;
    let offset = 0;
    while (offset < source.length) {
      const match = lexer.exec(source);
      if (!match) {
        const line = source.slice(0, offset).split("\n").length;
        throw new Error(`Unsupported DOT syntax on line ${line}.`);
      }
      const token = match[0];
      if (!/^(?:\s|\/\/|\/\*|#)/.test(token)) tokens.push(token);
      offset = lexer.lastIndex;
    }

    let index = 0;
    const nodes = new Map();
    const edges = [];
    const edgeKeys = new Set();
    const keywords = /^(?:strict|digraph|graph|node|edge|subgraph)$/i;
    const peek = () => tokens[index];
    function accept(token) {
      if (peek()?.toLowerCase() !== token) return false;
      index += 1;
      return true;
    }
    function expect(token) {
      if (!accept(token)) throw new Error(`Expected ${token}, found ${peek() ?? "end of DOT"}.`);
    }
    function readId(isLabel = false) {
      const token = peek();
      if (!token || /^(?:[{}\[\];=,]|->)$/.test(token) || keywords.test(token)) {
        throw new Error(`Expected a DOT identifier, found ${token ?? "end of DOT"}.`);
      }
      index += 1;
      return token.startsWith('"')
        ? token.slice(1, -1).replace(/\\(["\\n])/g, (match, char) => {
          if (char === "n") return isLabel ? "\n" : match;
          return char;
        }).replace(/\\[\r\n]+/g, "")
        : token;
    }
    function addNode(id) {
      if (!nodes.has(id)) nodes.set(id, {id, label: `Node ${id}`});
    }

    const strict = accept("strict");
    expect("digraph");
    if (peek() !== "{") readId();
    expect("{");
    while (!accept("}")) {
      if (accept(";") || accept(",")) continue;
      const first = readId();
      let from = first;
      let isEdge = false;
      addNode(from);
      while (accept("->")) {
        isEdge = true;
        const to = readId();
        addNode(to);
        if (from === to) throw new Error("Self-edges are outside the supported DOT subset.");
        const key = JSON.stringify([from, to]);
        if (!strict || !edgeKeys.has(key)) edges.push({from, to});
        edgeKeys.add(key);
        from = to;
      }
      while (accept("[")) {
        while (!accept("]")) {
          if (accept(",") || accept(";")) continue;
          const key = readId();
          expect("=");
          const value = readId(key === "label");
          if (!isEdge && key === "label") nodes.get(first).label = value;
          if (!isEdge && key === "module") {
            const dims = value.trim().split(/\s+/).map(Number);
            const [width, height, radius] = dims;
            if (dims.length !== 3 || !dims.every(n => n > 0 && n <= 1e6) ||
                radius > Math.min(width, height) / 2) {
              throw new Error("Expected module width, height and corner radius in graph units.");
            }
            nodes.get(first).roundedBox = {halfWidth: width / 2, halfHeight: height / 2, radius};
          }
        }
      }
    }
    if (index !== tokens.length) throw new Error("Expected the end of DOT after }.");
    if (!nodes.size) throw new Error("Add at least one node.");
    return {nodes: [...nodes.values()], edges};
  }

  function reachableGraph(graph, anchor) {
    const outgoing = new Map(graph.nodes.map(({id}) => [id, []]));
    for (const {from, to} of graph.edges) outgoing.get(from).push(to);
    const reachable = new Set([anchor]);
    // Set iteration also visits newly added nodes, once each.
    for (const id of reachable) {
      for (const child of outgoing.get(id)) reachable.add(child);
    }
    return {
      nodes: graph.nodes.filter(({id}) => reachable.has(id)),
      edges: graph.edges.filter(({from}) => reachable.has(from))
    };
  }

  function gridPositions(graph, bounds) {
    const columns = Math.ceil(Math.sqrt(graph.nodes.length));
    const width = Math.max(...Object.values(bounds).map(b => b.left + b.right));
    const height = Math.max(...Object.values(bounds).map(b => b.top + b.bottom));
    return Object.fromEntries(graph.nodes.map(({id}, index) => [id, {
      x: index % columns * (width + gridGap),
      y: Math.floor(index / columns) * (height + gridGap)
    }]));
  }

  function labelLines(label, width) {
    const lines = label.split("\n");
    const name = lines.at(-1);
    if (lines.length >= 3 || width(name) <= wrapWidth) return lines;
    // Keep explicit breaks and minimise the wider of the two name lines.
    let best = [name];
    let widest = width(name);
    for (const match of name.matchAll(/\s+/g)) {
      const first = name.slice(0, match.index);
      const last = name.slice(match.index + match[0].length);
      const span = Math.max(width(first), width(last));
      if (first && last && span < widest) {
        best = [first, last];
        widest = span;
      }
    }
    return [...lines.slice(0, -1), ...best];
  }

  function nodeBounds(labelWidth, radius = nodeRadius, lineCount = 1) {
    const halfWidth = Math.max(radius, labelWidth / 2);
    const bottom = radius + labelOffset + labelDescent + (lineCount - 1) * labelLineHeight;
    // Never shrink a collision box inside the measured label.
    const padded = extent => Math.max(extent, extent * extentScale + padding);
    return {left: padded(halfWidth), right: padded(halfWidth), top: radius + padding, bottom: padded(bottom)};
  }

  function captureStart(positions, anchor) {
    return {
      positions: Object.fromEntries(Object.entries(positions).map(([id, p]) => [id, {...p}])),
      anchor
    };
  }

  function decodeCase(source) {
    const data = JSON.parse(source);
    if (data?.version !== 1 || typeof data.dot !== "string") {
      throw new Error("Expected a version 1 layout case with DOT source.");
    }
    const graph = parseDot(data.dot);
    if (!graph.nodes.some(({id}) => id === data.anchor)) {
      throw new Error("The case anchor must be a node in the graph.");
    }
    const positions = Object.fromEntries(graph.nodes.map(({id}) => {
      const p = data.positions && Object.hasOwn(data.positions, id) && data.positions[id];
      if (!p || ![p.x, p.y].every(n => Number.isFinite(n) && Math.abs(n) <= 1e6)) {
        throw new Error(`Invalid starting position for ${id}.`);
      }
      return [id, {x: p.x, y: p.y}];
    }));
    const start = captureStart(positions, data.anchor);
    if (data.previous) {
      const prior = decodeCase(JSON.stringify({version: 1, anchor: data.anchor,
        dot: data.previous.dot, positions: data.previous.positions}));
      start.previous = {dot: prior.dot, positions: prior.start.positions};
    }
    return {dot: data.dot, graph, start};
  }

  function encodeCase(dot, start) {
    return JSON.stringify({version: 1, dot, ...start}, null, 2) + "\n";
  }

  const fitBaseline = typeof module === "undefined" ? fitPlusPlus : require("./fit_plus_plus.js");

  // Save each outgoing fan once. Rotating the whole fan across ±π is free.
  function siblingOrder(graph, start) {
    const children = new Map(graph.nodes.map(({id}) => [id, new Set()]));
    for (const {from, to} of graph.edges) children.get(from).add(to);
    const checks = [];
    for (const [parent, ids] of children) {
      if (ids.size < 2) continue;
      const angle = (points, id) => Math.atan2(points[id].y - points[parent].y,
        points[id].x - points[parent].x);
      const order = [...ids].sort((a, b) => angle(start, a) - angle(start, b));
      if (order.length === 2) {
        // Two rays have no cyclic permutation. Preserve their shorter turn.
        const turn = points => Math.sin(angle(points, order[1]) - angle(points, order[0]));
        const original = turn(start);
        if (Math.abs(original) > angleEpsilon) checks.push(points => original * turn(points) < -turnProductEpsilon);
      } else {
        // The saved sequence should wrap exactly once around the parent.
        function keepsOrder(points) {
          let previous = angle(points, order.at(-1));
          let count = 0;
          for (const id of order) {
            const next = angle(points, id);
            if (Math.abs(next - previous) < angleEpsilon) return false;
            if (next < previous) count++;
            previous = next;
          }
          return count === 1;
        }
        if (keepsOrder(start)) checks.push(points => !keepsOrder(points));
      }
    }
    return points => checks.reduce((sum, changed) => sum + Number(changed(points)), 0);
  }

  function shortenEdges(input) {
    const rows = directedRows(input);
    const place = () => staggered(input, {rows, tryNarrowGaps: true});
    let best = place();
    let length = totalEdgeLength(input.graph, best);
    // One sweep, top to bottom and left to right. A swap can displace later
    // rows, so compare complete placements. Keep the current order on ties.
    for (const row of rows) {
      for (let i = 1; i < row.length; i++) {
        const left = row[i - 1], right = row[i];
        [row[i - 1], row[i]] = [right, left];
        const trial = place();
        const nextLength = totalEdgeLength(input.graph, trial);
        if (nextLength < length - distanceEpsilon) {
          best = trial;
          length = nextLength;
        } else {
          [row[i - 1], row[i]] = [left, right];
        }
      }
    }
    return nudge(input, best);
  }

  const incremental = {id: "incremental", label: "Incremental layout (C10)",
    layout: incrementalLayout, bounds: sizedBounds};

  const paired = {id: "paired", label: "Incremental with neighbour nudge (C11)",
    layout: pairedLayout, bounds: sizedBounds};

  function displacement(graph, previous, start, result) {
    const retained = [], added = [];
    for (const {id} of graph.nodes) {
      const old = Object.hasOwn(previous, id);
      const p = old ? previous[id] : start[id];
      (old ? retained : added).push(Math.hypot(p.x - result[id].x, p.y - result[id].y));
    }
    const mean = values => values.reduce((sum, d) => sum + d, 0) / Math.max(1, values.length);
    return {retainedMean: mean(retained), retainedMax: Math.max(0, ...retained), addedMean: mean(added)};
  }

  const algorithms = [
    {id: "fit-plus-plus", label: "PhysicsKG Fit++", layout: fitBaseline},
    {id: "nudged", label: "Staggered hierarchy (C2)", layout: input => nudge(input, staggered(input))},
    {id: "shorter-edges", label: "Staggered hierarchy with shorter edges (C4)", layout: shortenEdges},
    {id: "grid", label: "Grid hierarchy (C5)", layout: gridHierarchy, bounds: gridBounds},
    {id: "grid-centre", label: "Grid hierarchy with centre choice (C6)", layout: numberedGrid, bounds: gridBounds},
    {id: "grid-flexible", label: "Flexible grid hierarchy (C7)", layout: flexibleGrid, bounds: gridBounds},
    {id: "grid-horizontal", label: "Flexible grid with horizontal edges (C8)",
      layout: input => flexibleGrid(input, {horizontal: true}), bounds: gridBounds},
    {id: "grid-sized", label: "Size-aware grid (C9)",
      layout: sizeAwareGrid, bounds: sizedBounds}
  ];

  function measure(graph, positions, bounds, startPositions = positions) {
    return {...geometry(graph, positions, bounds, startPositions),
      siblingChanges: siblingOrder(graph, startPositions)(positions)};
  }

  return {parseDot, gridPositions, nodeBounds, nodeRadius, labelLines, labelLineHeight, labelOffset, labelWidthSlack,
    captureStart, decodeCase, encodeCase,
    algorithms, incremental, paired, displacement, rectangle, edgeSegment, visibleSegment, measure, reachableGraph, nudge};
})();

if (typeof module !== "undefined") module.exports = workbench;
