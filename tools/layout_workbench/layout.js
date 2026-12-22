"use strict";

const workbench = (() => {
  const {nodeNumberOrder, nodeRadius, distanceEpsilon, gridBounds, directedRows, edgeConflicts, excessiveOverlap,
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

  // All staggered layouts start from centred rows and end with one nudge pass.
  const layers = {
    horizontalGap: 16,      // Space between boxes packed along a row.
    verticalGap: 32,        // Space between full rows before compression.
    heightFraction: 0.5     // Fraction of the original row spacing to retain.
  };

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
    return {dot: data.dot, graph, start: captureStart(positions, data.anchor)};
  }

  function encodeCase(dot, start) {
    return JSON.stringify({version: 1, dot, ...start}, null, 2) + "\n";
  }

  function centredRows({graph, positions, anchor, bounds}, rows) {
    const placed = Object.create(null);
    let y = 0;
    for (const row of rows) {
      y += Math.max(...row.map(id => bounds[id].top));
      const totalWidth = row.reduce((sum, id) =>
        sum + bounds[id].left + bounds[id].right + layers.horizontalGap, -layers.horizontalGap);
      let x = -totalWidth / 2;
      for (const id of row) {
        placed[id] = {x: x + bounds[id].left, y};
        x += bounds[id].left + bounds[id].right + layers.horizontalGap;
      }
      y += Math.max(...row.map(id => bounds[id].bottom)) + layers.verticalGap;
    }
    const dx = positions[anchor].x - placed[anchor].x;
    const dy = positions[anchor].y - placed[anchor].y;
    return Object.fromEntries(graph.nodes.map(({id}) => [id, id === anchor ? {...positions[id]} : {
      x: placed[id].x + dx, y: placed[id].y + dy
    }]));
  }

  function staggered(input, {tryNarrowGaps = false, rows = directedRows(input)} = {}) {
    const {graph, positions, anchor, bounds} = input;
    const points = centredRows(input, rows);
    const anchorY = positions[anchor].y;
    for (const point of Object.values(points)) {
      point.y = anchorY + (point.y - anchorY) * layers.heightFraction;
    }
    const placed = [];
    for (const [level, row] of rows.entries()) {
      const middle = Math.floor(row.length / 2);
      // Place the centre first, then grow each half outwards in row order.
      if (row.length % 2) {
        const id = row[middle];
        const parent = graph.edges.find(edge =>
          edge.to === id && rows[level - 1]?.includes(edge.from))?.from;
        const left = clearX(id, false);
        const right = clearX(id, true);
        // Prefer the original side of the parent. If both are on that
        // side (or neither is), take the smaller displacement.
        const straddles = parent !== undefined && left < points[parent].x && points[parent].x < right;
        const preferLeft = straddles ? positions[id].x < positions[parent].x :
          points[id].x - left < right - points[id].x;
        place(id, preferLeft ? left : right);
      }
      for (let i = middle - 1; i >= 0; i--) {
        place(row[i], clearX(row[i], false, row[i + 1]));
      }
      for (let i = Math.ceil(row.length / 2); i < row.length; i++) {
        place(row[i], clearX(row[i], true, row[i - 1]));
      }
    }

    function clearX(id, right, inner) {
      const point = {...points[id]};
      const box = rectangle(point, bounds[id]);
      function beyond(other) {
        return right ? other.right + bounds[id].left + layers.horizontalGap : other.left - bounds[id].right - layers.horizontalGap;
      }
      if (inner !== undefined) {
        const limit = beyond(rectangle(points[inner], bounds[inner]));
        point.x = right ? Math.max(point.x, limit) : Math.min(point.x, limit);
      }
      const obstacles = placed.filter(other => other.top < box.bottom && other.bottom > box.top);
      obstacles.sort((a, b) => right ? a.left - b.left : b.right - a.right);
      const startX = point.x;
      for (const [index, other] of obstacles.entries()) {
        if (!overlaps(rectangle(point, bounds[id]), other)) continue;
        // Before passing a second obstacle, try sharing the missing clearance
        // between the two facing edges, within the same limit as nudging.
        if (tryNarrowGaps && index > 0) {
          const previous = obstacles[index - 1];
          const left = right ? previous : other;
          const rightBox = right ? other : previous;
          const x = (left.right + rightBox.left + bounds[id].left - bounds[id].right) / 2;
          const candidate = rectangle({x, y: point.y}, bounds[id]);
          if ((right ? x >= startX : x <= startX) &&
              !obstacles.some(box => excessiveOverlap(candidate, box))) return x;
        }
        point.x = beyond(other);
      }
      return point.x;
    }

    function place(id, x) {
      points[id].x = x;
      placed.push(rectangle(points[id], bounds[id]));
    }
    const shift = positions[anchor].x - points[anchor].x;
    for (const point of Object.values(points)) point.x += shift;
    return points;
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

  function sizedBounds(graph) {
    const boxes = gridBounds(graph);
    for (const {id, roundedBox} of graph.nodes) {
      if (!roundedBox) continue;
      const {halfWidth: w, halfHeight: h} = roundedBox;
      boxes[id] = {left: w, right: w, top: h, bottom: h};
    }
    return boxes;
  }

  // C7 starts with C6. Keep its small edge-clearance adjustments until a
  // node moves. All vacant destinations are on the anchor-relative grid.
  function flexibleGrid(input, horizontal = false, sizeAware = false) {
    const {graph, anchor} = input;
    const mixed = sizeAware && graph.nodes.some(n => n.roundedBox);
    const boxes = mixed ? sizedBounds(graph) : gridBounds(graph);
    const seed = numberedGrid(input);
    // Preserve C6's row order, but unpack the boxes using C2's clearance
    // rules before optimisation. Uniform cases take the exact C8 path.
    const points = mixed ? staggered({graph, anchor, positions: seed, bounds: boxes}) : seed;
    const origin = points[anchor];
    const ids = graph.nodes.map(n => n.id).sort(nodeNumberOrder);
    const incident = new Map(ids.map(id => [id, []]));
    for (const edge of graph.edges) {
      incident.get(edge.from).push(edge);
      incident.get(edge.to).push(edge);
    }
    // Use C6 pitches. Coarsen only for unusually large imported modules
    // so one box cannot add thousands of candidate rows or columns.
    const width = Math.max(...ids.map(i => boxes[i].left + boxes[i].right));
    const height = Math.max(...ids.map(i => boxes[i].top + boxes[i].bottom));
    const dx = Math.max(60, width / 10), dy = Math.max(75, height / 10);
    const maxPasses = 8; // Bound interactive work on dense graphs.
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const obstacles = {nodes: graph.nodes.filter(n => n.roundedBox), edges: graph.edges};
    const modules = new Set(obstacles.nodes.map(n => n.id));
    function moduleHits(layout) {
      return edgeConflicts(obstacles, layout, 0).length;
    }
    function clashes(id, target, layout) {
      const box = rectangle(target, boxes[id]);
      return ids.some(i => {
        if (i === id) return false;
        // A module has no spare label padding to absorb a shallow overlap.
        const collision = mixed && (modules.has(id) || modules.has(i)) ? overlaps : excessiveOverlap;
        return collision(box, rectangle(layout[i], boxes[i]));
      });
    }

    // Check all horizontal edges: a move can also insert a third node
    // between two stationary endpoints. Swaps must use both new positions.
    function adjacent(layout) {
      return graph.edges.every(({from, to}) => {
        const a = layout[from], b = layout[to];
        if (a.y !== b.y) return true;
        return !ids.some(id => {
          const p = layout[id];
          return p.y === a.y && p.x > Math.min(a.x, b.x) && p.x < Math.max(a.x, b.x);
        });
      });
    }

    // For a swap the shared edge length is constant, but its direction
    // still matters. A shared horizontal edge can reverse in C8 and C9.
    function saving(id, target, other) {
      let gain = 0;
      for (const {from, to} of incident.get(id)) {
        const neighbour = from === id ? to : from;
        if (neighbour === other) {
          if (horizontal && points[id].y === target.y) continue;
          return -Infinity;
        }
        const p = points[neighbour];
        const drop = from === id ? p.y - target.y : target.y - p.y;
        if (drop < 0 || (!horizontal && drop === 0)) return -Infinity;
        gain += distance(points[id], p) - distance(target, p);
      }
      return gain;
    }

    function nudged() {
      const result = nudge({graph, anchor, bounds: boxes}, {...points});
      if (mixed && [...modules].some(id => clashes(id, result[id], result))) return points;
      return horizontal && !adjacent(result) ? points : result;
    }

    let clearModules = false;
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false;
      for (const id of ids) {
        if (id === anchor) continue;
        let best = distanceEpsilon, destination, partner;
        // A shorter edge hidden behind a module is little use. Prefer
        // fewer blocked edges first, then the greatest length reduction.
        let hits = clearModules ? moduleHits(points) : 0;
        function consider(target, other) {
          let gain = saving(id, target, other);
          if (other) gain += saving(other, points[id], id);
          if (!Number.isFinite(gain) || (!hits && gain <= best)) return;
          const trial = {...points, [id]: target};
          if (other) trial[other] = points[id];
          if ((!other || mixed) && clashes(id, target, trial)) return;
          if (other && mixed && clashes(other, trial[other], trial)) return;
          if (horizontal && !adjacent(trial)) return;
          const blocked = clearModules ? moduleHits(trial) : 0;
          if (blocked > hits || (blocked === hits && gain <= best)) return;
          hits = blocked;
          best = gain;
          destination = target;
          partner = other;
        }
        for (const other of ids) {
          if (other !== id && other !== anchor) consider(points[other], other);
        }
        // Once shortening stalls, allow room to move past a blocking module.
        const span = Math.ceil(Math.max(...ids.map(i => Math.abs(points[i].x - origin.x))) / dx)
          + (clearModules ? Math.ceil(width / dx) : 0);
        const depth = Math.ceil(Math.max(...ids.map(i => points[i].y - origin.y)) / dy)
          + (clearModules ? Math.ceil(height / dy) : 2);
        for (let row = horizontal ? 0 : 1; row <= depth; row++) {
          for (let column = -span; column <= span; column++) {
            consider({x: origin.x + column * dx, y: origin.y + row * dy});
          }
        }
        if (destination) {
          if (partner) points[partner] = points[id];
          points[id] = destination;
          changed = true;
        }
      }
      if (!changed) {
        if (!mixed || clearModules || !moduleHits(points)) break;
        const trial = nudged();
        if (!moduleHits(trial)) return trial;
        clearModules = true;
      }
    }
    return nudged();
  }

  const algorithms = [
    {id: "fit-plus-plus", label: "PhysicsKG Fit++", layout: fitBaseline},
    {id: "nudged", label: "Staggered hierarchy (C2)", layout: input => nudge(input, staggered(input))},
    {id: "shorter-edges", label: "Staggered hierarchy with shorter edges (C4)", layout: shortenEdges},
    {id: "grid", label: "Grid hierarchy (C5)", layout: gridHierarchy, bounds: gridBounds},
    {id: "grid-centre", label: "Grid hierarchy with centre choice (C6)", layout: numberedGrid, bounds: gridBounds},
    {id: "grid-flexible", label: "Flexible grid hierarchy (C7)", layout: flexibleGrid, bounds: gridBounds},
    {id: "grid-horizontal", label: "Flexible grid with horizontal edges (C8)",
      layout: input => flexibleGrid(input, true), bounds: gridBounds},
    {id: "grid-sized", label: "Size-aware grid (C9)",
      layout: input => flexibleGrid(input, true, true), bounds: sizedBounds}
  ];

  function overlaps(a, b) {
    return Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
      Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom);
  }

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
    algorithms, rectangle, edgeSegment, visibleSegment, measure, reachableGraph, nudge};
})();

if (typeof module !== "undefined") module.exports = workbench;
