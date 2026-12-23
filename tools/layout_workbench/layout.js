"use strict";

const workbench = (() => {
  const {nodeRadius, distanceEpsilon, gridBounds, directedRows, edgeConflicts, overlaps, staggered, sizedBounds, flexibleGrid, sizeAwareGrid,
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

  function totalEdgeLength(graph, points) {
    let length = 0;
    for (const {from, to} of graph.edges) {
      length += Math.hypot(points[from].x - points[to].x, points[from].y - points[to].y);
    }
    return length;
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

  // C10 uses the exposed concept centres as preferences. Retained nodes
  // (including manual adjustments) are immutable obstacles, never candidates.
  function incrementalLayout({graph, positions, anchor, previous}) {
    const bounds = sizedBounds(graph);
    const points = captureStart(positions, anchor).positions;
    const retained = id => id === anchor || Object.hasOwn(previous, id);
    const added = graph.nodes.filter(n => !retained(n.id));
    const placed = new Set(graph.nodes.filter(n => retained(n.id)).map(n => n.id));
    const step = nodeRadius; // Half a concept diameter between probes.
    const extraRings = 3; // Stay local unless an edge passes through a node.
    const maxRings = 12; // Bound the search even for unusually large modules.

    function place(id) {
      const active = {
        nodes: graph.nodes.filter(n => placed.has(n.id)),
        edges: graph.edges.filter(e => placed.has(e.from) && placed.has(e.to))
      };
      const links = active.edges.filter(e => e.from === id || e.to === id);
      const obstacles = active.nodes.filter(n => n.id !== id)
        .map(n => rectangle(points[n.id], bounds[n.id]));
      const origin = positions[id];
      let best, score;
      function consider(p) {
        const box = rectangle(p, bounds[id]);
        if (obstacles.some(other => overlaps(box, other))) return;
        points[id] = p;
        const hits = edgeConflicts(active, points, 0).length;
        const upward = links.filter(e => points[e.to].y < points[e.from].y).length;
        const distance = Math.hypot(p.x - origin.x, p.y - origin.y);
        // Prioritise clear edges, then direction. One extra unit of movement
        // must save at least one unit of mean incident edge length.
        const length = totalEdgeLength({edges: links}, points) / Math.max(1, links.length);
        const candidate = [hits, upward, distance + length, distance];
        const diff = score && candidate.findIndex((n, i) => n !== score[i]);
        if (!score || (diff >= 0 && candidate[diff] < score[diff])) {
          score = candidate;
          best = p;
        }
      }
      // Always include the previous pass, even when the neighbourhood is
      // crowded. Search square perimeters so probes never repeat.
      consider(points[id]);
      let firstFree = best ? 0 : Infinity;
      for (let ring = 0; ring <= maxRings; ring++) {
        for (let i = -ring; i <= ring; i++) {
          for (const j of ring === 0 ? [0] : [-ring, ring]) {
            consider({x: origin.x + step * i, y: origin.y + step * j});
            if (Math.abs(i) < ring) consider({x: origin.x + step * j, y: origin.y + step * i});
          }
        }
        if (!best) continue;
        firstFree = Math.min(firstFree, ring);
        if (ring >= firstFree + extraRings && score[0] === 0) break;
      }
      if (!best) {
        // The free region can be further away than our probe budget.
        const left = Math.min(...obstacles.map(box => box.left));
        const right = Math.max(...obstacles.map(box => box.right));
        consider({x: left - bounds[id].right - 1, y: origin.y});
        consider({x: right + bounds[id].left + 1, y: origin.y});
      }
      points[id] = best;
    }

    // Walk out from the existing graph, parents first. Revisit each addition
    // once with all its links present, including links to later siblings.
    const order = [];
    while (added.length) {
      const index = added.findIndex(n => graph.edges.some(e => e.to === n.id && placed.has(e.from)));
      const [{id}] = added.splice(Math.max(0, index), 1);
      placed.add(id);
      order.push(id);
      place(id);
    }
    order.reverse().forEach(place);
    return points;
  }

  const incremental = {id: "incremental", label: "Incremental layout (C10)",
    layout: incrementalLayout, bounds: sizedBounds};

  // C11 adds one pass over C10. Try the smallest separating translation
  // on each axis when exactly one new neighbour blocks a preferred site.
  function pairedLayout(input) {
    const {graph, positions, previous, anchor} = input;
    const bounds = sizedBounds(graph);
    const movable = id => id !== anchor && !Object.hasOwn(previous, id);
    let points = incrementalLayout(input);
    let best = measure(graph, points, bounds, positions);
    for (const {id} of graph.nodes) {
      if (!movable(id)) continue;
      const target = rectangle(positions[id], bounds[id]);
      const blockers = graph.nodes.filter(n => n.id !== id &&
        overlaps(target, rectangle(points[n.id], bounds[n.id])));
      if (blockers.length !== 1 || !movable(blockers[0].id)) continue;
      const other = blockers[0].id;
      const origin = points[other];
      const box = rectangle(origin, bounds[other]);
      // A tiny gap avoids rounding a touching pair back into overlap.
      const offsets = [
        [target.right - box.left + distanceEpsilon, 0],
        [target.left - box.right - distanceEpsilon, 0],
        [0, target.bottom - box.top + distanceEpsilon],
        [0, target.top - box.bottom - distanceEpsilon]
      ];
      for (const [dx, dy] of offsets) {
        if (Math.hypot(dx, dy) > nodeRadius + distanceEpsilon) continue;
        const trial = {...points, [id]: {...positions[id]}, [other]: {x: origin.x + dx, y: origin.y + dy}};
        const score = measure(graph, trial, bounds, positions);
        // Only accept a joint improvement. Avoid trading a local fix for
        // extra crossings, obstructions or displacement somewhere else.
        if (score.overlaps > best.overlaps || score.circleHits > best.circleHits ||
            score.upward > best.upward || score.crossings > best.crossings ||
            score.movement > best.movement || score.edgeLength > best.edgeLength) continue;
        points = trial;
        best = score;
      }
    }
    return points;
  }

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

  function intersectRectangle([a, b], rect) {
    let start = 0;
    let end = 1;
    for (const [axis, low, high] of [["x", rect.left, rect.right], ["y", rect.top, rect.bottom]]) {
      const delta = b[axis] - a[axis];
      if (!delta) {
        if (a[axis] <= low || a[axis] >= high) return false;
        continue;
      }
      const first = (low - a[axis]) / delta;
      const second = (high - a[axis]) / delta;
      start = Math.max(start, Math.min(first, second));
      end = Math.min(end, Math.max(first, second));
      if (start >= end) return false;
    }
    return true;
  }

  function crosses([a, b], [c, d]) {
    const side = (p, q, r) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x);
    return side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
  }

  function measure(graph, positions, bounds, startPositions = positions) {
    return {...geometry(graph, positions, bounds, startPositions),
      edgeLength: totalEdgeLength(graph, positions),
      circleHits: edgeConflicts(graph, positions, 0).length,
      siblingChanges: siblingOrder(graph, startPositions)(positions)};
  }

  // Distance along a unit ray to a rounded rectangle. Only rays that
  // miss both straight sides need the corner-circle intersection.
  function boundary(box, ux, uy) {
    if (!box) return nodeRadius;
    const {halfWidth: w, halfHeight: h, radius: r} = box;
    const t = Math.min(w / ux, h / uy);
    if (ux * t <= w - r || uy * t <= h - r) return t;
    const along = ux * (w - r) + uy * (h - r);
    const across = ux * (h - r) - uy * (w - r);
    return along + Math.sqrt(Math.max(0, r * r - across * across));
  }

  function visibleSegment(a, b, source, target) {
    if (!source && !target) return edgeSegment(a, b);
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) return null;
    const x = (b.x - a.x) / length, y = (b.y - a.y) / length;
    const start = boundary(source, Math.abs(x), Math.abs(y));
    const end = boundary(target, Math.abs(x), Math.abs(y));
    if (start + end >= length) return null;
    return [{x: a.x + start * x, y: a.y + start * y}, {x: b.x - end * x, y: b.y - end * y}];
  }

  function geometry(graph, positions, bounds, startPositions) {
    const boxes = graph.nodes.map(({id}) => [id, rectangle(positions[id], bounds[id])]);
    let overlapCount = 0;
    let reversals = 0;
    boxes.forEach(([left, a], index) => {
      for (const [right, b] of boxes.slice(index + 1)) {
        if (overlaps(a, b)) overlapCount += 1;
        const before = startPositions[left].x - startPositions[right].x;
        const after = positions[left].x - positions[right].x;
        if (Math.abs(before) > distanceEpsilon && Math.abs(after) > distanceEpsilon && before * after < 0) reversals++;
      }
    });
    const shapes = new Map(graph.nodes.map(n => [n.id, n.roundedBox]));
    const segments = graph.edges.map(edge => ({...edge,
      segment: visibleSegment(positions[edge.from], positions[edge.to], shapes.get(edge.from), shapes.get(edge.to))
    })).filter(edge => edge.segment);
    let edgeThroughNode = 0;
    let crossings = 0;
    segments.forEach(({from, to, segment}, index) => {
      for (const [id, box] of boxes) {
        if (id !== from && id !== to && intersectRectangle(segment, box)) edgeThroughNode += 1;
      }
      for (const other of segments.slice(index + 1)) {
        if ([other.from, other.to].some(id => id === from || id === to)) continue;
        if (crosses(segment, other.segment)) crossings += 1;
      }
    });
    const movement = graph.nodes.reduce((sum, {id}) => sum + Math.hypot(
      positions[id].x - startPositions[id].x, positions[id].y - startPositions[id].y
    ), 0) / graph.nodes.length;
    const upward = graph.edges.filter(({from, to}) => positions[to].y < positions[from].y - distanceEpsilon).length;
    const width = Math.max(...boxes.map(([, b]) => b.right)) - Math.min(...boxes.map(([, b]) => b.left));
    const height = Math.max(...boxes.map(([, b]) => b.bottom)) - Math.min(...boxes.map(([, b]) => b.top));
    return {movement, reversals, overlaps: overlapCount, upward, crossings, edgeThroughNode, width, height};
  }

  return {parseDot, gridPositions, nodeBounds, nodeRadius, labelLines, labelLineHeight, labelOffset, labelWidthSlack,
    captureStart, decodeCase, encodeCase,
    algorithms, incremental, paired, displacement, rectangle, edgeSegment, visibleSegment, measure, reachableGraph, nudge};
})();

if (typeof module !== "undefined") module.exports = workbench;
