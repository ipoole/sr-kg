"use strict";

const workbench = (() => {
  const GAP = 16;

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
      x: index % columns * (width + 3 * GAP),
      y: Math.floor(index / columns) * (height + 3 * GAP)
    }]));
  }

  const nodeRadius = 27;
  const labelLineHeight = 16;

  function labelLines(label, width) {
    const lines = label.split("\n");
    const name = lines.at(-1);
    if (lines.length >= 3 || width(name) <= 4 * nodeRadius) return lines;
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
    const bottom = radius + 19 + (lineCount - 1) * labelLineHeight;
    // The old Fit++ reduced sides and bottom by 10% and added 60 per pair.
    // Halve the reduction and split half the clearance between the two boxes.
    const padded = extent => Math.max(extent, extent * 0.95 + 15);
    return {left: padded(halfWidth), right: padded(halfWidth), top: radius + 15, bottom: padded(bottom)};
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

  function compact({graph, positions, anchor, bounds}) {
    const origin = positions[anchor];
    const result = captureStart(positions, anchor).positions;
    const distance = id => Math.hypot(positions[id].x - origin.x, positions[id].y - origin.y);
    const movable = graph.nodes.map(({id}) => id).filter(id => id !== anchor)
      .sort((a, b) => distance(a) - distance(b));
    for (const id of movable) {
      const {x, y} = positions[id];
      for (const step of [0.45, 0.3, 0.15]) {
        const candidate = {x: x + (origin.x - x) * step, y: y + (origin.y - y) * step};
        const box = rectangle(candidate, bounds[id]);
        if (graph.nodes.some(({id: other}) => other !== id &&
            overlaps(box, rectangle(result[other], bounds[other]), GAP))) continue;
        result[id] = candidate;
        break;
      }
    }
    return result;
  }

  function directedRows(graph) {
    const remaining = new Set(graph.nodes.map(({id}) => id));
    const incoming = new Map(graph.nodes.map(({id}) => [id, []]));
    for (const {from, to} of graph.edges) incoming.get(to).push(from);
    const rank = new Map();
    const rows = [];
    while (remaining.size) {
      const ready = [...remaining].find(id => incoming.get(id).every(parent => rank.has(parent)));
      // Break cycles in DOT order. Their backward edges remain visible in the result.
      const id = ready ?? remaining.values().next().value;
      const row = Math.max(0, ...incoming.get(id).map(parent => (rank.get(parent) ?? -1) + 1));
      rank.set(id, row);
      (rows[row] ??= []).push(id);
      remaining.delete(id);
    }

    return rows;
  }

  function layered({graph, positions, anchor, bounds}, rows = directedRows(graph)) {
    const placed = Object.create(null);
    let y = 0;
    for (const row of rows) {
      row.sort((a, b) => positions[a].x - positions[b].x);
      y += Math.max(...row.map(id => bounds[id].top));
      const totalWidth = row.reduce((sum, id) => sum + bounds[id].left + bounds[id].right + GAP, -GAP);
      let x = -totalWidth / 2;
      for (const id of row) {
        placed[id] = {x: x + bounds[id].left, y};
        x += bounds[id].left + bounds[id].right + GAP;
      }
      y += Math.max(...row.map(id => bounds[id].bottom)) + GAP * 2;
    }
    const dx = positions[anchor].x - placed[anchor].x;
    const dy = positions[anchor].y - placed[anchor].y;
    return Object.fromEntries(graph.nodes.map(({id}) => [id, id === anchor ? {...positions[id]} : {
      x: placed[id].x + dx, y: placed[id].y + dy
    }]));
  }

  function staggered(input) {
    const {graph, positions, anchor, bounds} = input;
    const rows = directedRows(graph);
    const points = layered(input, rows); // Also sorts each row by starting x.
    for (const point of Object.values(points)) point.y = (point.y + positions[anchor].y) / 2;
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
        return right ? other.right + bounds[id].left + GAP : other.left - bounds[id].right - GAP;
      }
      if (inner !== undefined) {
        const limit = beyond(rectangle(points[inner], bounds[inner]));
        point.x = right ? Math.max(point.x, limit) : Math.min(point.x, limit);
      }
      const obstacles = placed.filter(other => other.top < box.bottom && other.bottom > box.top);
      obstacles.sort((a, b) => right ? a.left - b.left : b.right - a.right);
      for (const other of obstacles) {
        if (overlaps(rectangle(point, bounds[id]), other)) point.x = beyond(other);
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

  // Track individual edge/node pairs so clearing one cannot hide a new hit.
  function circleConflicts(graph, points, clearance) {
    const conflicts = [];
    for (const edge of graph.edges) {
      const segment = edgeSegment(points[edge.from], points[edge.to]);
      if (!segment) continue;
      const [a, b] = segment;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const nx = (a.y - b.y) / length;
      const ny = (b.x - a.x) / length;
      for (const {id} of graph.nodes) {
        if (id === edge.from || id === edge.to) continue;
        const dx = points[id].x - a.x;
        const dy = points[id].y - a.y;
        const along = dx * ny - dy * nx;
        const distance = dx * nx + dy * ny;
        const gap = Math.hypot(distance, Math.max(0, -along, along - length));
        if (gap < clearance - 1e-6) {
          conflicts.push({edge, id, nx, ny, distance, gap});
        }
      }
    }
    return conflicts;
  }

  function excessiveOverlap(a, b) {
    const width = Math.min(a.right - a.left, b.right - b.left);
    const height = Math.min(a.bottom - a.top, b.bottom - b.top);
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > width * 0.1 &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > height * 0.1;
  }

  function nudge({graph, bounds, anchor}, points) {
    const clearance = nodeRadius + 6;
    let conflicts = circleConflicts(graph, points, clearance);
    for (const {id} of graph.nodes) {
      if (id === anchor) continue;
      const moves = [];
      for (const hit of conflicts) {
        if (hit.id !== id) continue;
        const {nx, ny, distance} = hit;
        for (const offset of [clearance - distance, -clearance - distance]) {
          moves.push({x: nx * offset, y: ny * offset});
          // Avoid large sideways jumps for nearly axis-aligned edges.
          if (Math.abs(offset) <= 2 * clearance * Math.abs(nx)) moves.push({x: offset / nx, y: 0});
          if (Math.abs(offset) <= 2 * clearance * Math.abs(ny)) moves.push({x: 0, y: offset / ny});
        }
      }
      moves.sort((a, b) => Math.hypot(a.x, a.y) - Math.hypot(b.x, b.y));
      for (const move of moves) {
        const next = {...points, [id]: {x: points[id].x + move.x, y: points[id].y + move.y}};
        const box = rectangle(next[id], bounds[id]);
        if (graph.nodes.some(node => node.id !== id &&
            excessiveOverlap(box, rectangle(points[node.id], bounds[node.id])))) continue;
        if (graph.edges.some(({from, to}) => points[from].y <= points[to].y &&
            next[from].y > next[to].y)) continue;
        const remaining = circleConflicts(graph, next, clearance);
        if (remaining.length >= conflicts.length) continue;
        const createsHit = remaining.some(hit => {
          const old = conflicts.find(item => item.id === hit.id && item.edge === hit.edge);
          return !old || (old.gap >= nodeRadius && hit.gap < nodeRadius);
        });
        if (createsHit) continue;
        points[id] = next[id];
        conflicts = remaining;
        break;
      }
    }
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
        if (Math.abs(original) > 1e-8) checks.push(points => original * turn(points) < -1e-10);
      } else {
        // The saved sequence should wrap exactly once around the parent.
        function keepsOrder(points) {
          let previous = angle(points, order.at(-1));
          let count = 0;
          for (const id of order) {
            const next = angle(points, id);
            if (Math.abs(next - previous) < 1e-8) return false;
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

  function horizontalPenalty({graph, positions, anchor}, points, reversals) {
    let sideChanges = 0;
    for (const {id} of graph.nodes) {
      if ((positions[id].x - positions[anchor].x) * (points[id].x - points[anchor].x) < -1e-6) {
        sideChanges++;
      }
    }
    return 4 * reversals + 12 * sideChanges;
  }

  function candidateScore(input, points, siblingChanges) {
    const {graph, positions, bounds} = input;
    const m = geometry(graph, points, bounds, positions);
    const rays = new Map(graph.nodes.map(({id}) => [id, []]));
    let length = 0;
    let crowded = 0;
    for (const {from, to} of graph.edges) {
      const dx = points[to].x - points[from].x;
      const dy = points[to].y - points[from].y;
      length += Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      rays.get(from).push(angle);
      rays.get(to).push(angle + Math.PI);
    }
    for (const angles of rays.values()) {
      angles.forEach((angle, index) => {
        for (let i = 0; i < index; i++) {
          if (Math.cos(angle - angles[i]) > Math.cos(Math.PI / 12)) crowded++;
        }
      });
    }
    const span = (m.width + m.height) / 80;
    const preference = siblingChanges ?
      40 * siblingChanges(points) + 3 * length / 110 + 9 * span :
      horizontalPenalty(input, points, m.reversals) + length / 110 + span;
    return 1000 * m.overlaps + 10 * m.edgeThroughNode + 5 * m.crossings +
      6 * crowded + 6 * m.upward + preference;
  }

  function angular(input, {fullScan = false, siblingChanges, progressiveStart} = {}) {
    const {positions} = input;
    const placed = progressiveStart && new Set([input.anchor]);
    return fitBaseline(input, (id, target, obstacles, points, contract, scanRay) => {
      // A4 scores just the placed nodes and this candidate, including all
      // edges whose endpoints are now present. Reuse this graph on every ray.
      let scoring = input;
      let orderPenalty = siblingChanges;
      if (placed) {
        placed.add(id);
        const nodes = input.graph.nodes.filter(node => placed.has(node.id));
        const edges = input.graph.edges.filter(({from, to}) => placed.has(from) && placed.has(to));
        scoring = {...input, graph: {nodes, edges}};
        orderPenalty = siblingOrder(scoring.graph, progressiveStart);
      }
      const start = positions[id];
      const dx = start.x - target.x;
      const dy = start.y - target.y;
      const direction = Math.atan2(dy, dx);
      const radius = Math.max(1, Math.hypot(dx, dy));
      let best = start;
      let bestScore = Infinity;
      function consider(point, turn) {
        if (obstacles.some(box => point.x > box.left && point.x < box.right &&
            point.y > box.top && point.y < box.bottom)) return;
        points[id] = point;
        const score = candidateScore(scoring, points, orderPenalty) + Math.abs(turn) / 20;
        if (score < bestScore) {
          bestScore = score;
          best = point;
        }
      }
      consider(start, 0);
      for (const turn of [0, -15, 15, -30, 30, -45, 45, -60, 60]) {
        const angle = direction + turn * Math.PI / 180;
        const ray = {x: target.x + radius * Math.cos(angle), y: target.y + radius * Math.sin(angle)};
        const end = contract(ray, target, obstacles);
        consider(end, turn);
        consider({x: (end.x + ray.x) / 2, y: (end.y + ray.y) / 2}, turn);
        if (fullScan) scanRay(ray, target, obstacles, point => consider(point, turn));
      }
      return best;
    });
  }

  function compactSiblings(input, progressive = false) {
    const order = progressive ? {progressiveStart: input.positions} :
      {siblingChanges: siblingOrder(input.graph, input.positions)};
    let positions = input.positions;
    // Revisit early placements once the more distant nodes have moved in.
    for (let pass = 0; pass < 3; pass++) {
      positions = angular({...input, positions}, {fullScan: true, ...order});
    }
    return positions;
  }

  function hierarchy(input) {
    const {graph, positions, bounds, anchor} = input;
    const rows = directedRows(graph);
    const neighbours = new Map(graph.nodes.map(({id}) => [id, new Set()]));
    for (const {from, to} of graph.edges) {
      neighbours.get(from).add(to);
      neighbours.get(to).add(from);
    }
    const points = layered(input, rows);
    const originalX = id => (positions[id].x - positions[anchor].x) * 0.65;

    // Pack a row around its desired centres. Merge colliding groups and
    // centre each merged group on its mean preferred position.
    function pack(row, desired) {
      const blocks = [];
      let offset = 0;
      for (const id of row) {
        offset += bounds[id].left;
        let block = {items: [{id, offset}], mean: desired(id) - offset};
        while (blocks.length && blocks.at(-1).mean > block.mean) {
          const prev = blocks.pop();
          const count = block.items.length + prev.items.length;
          const mean = (prev.mean * prev.items.length + block.mean * block.items.length) / count;
          block = {items: prev.items.concat(block.items), mean};
        }
        blocks.push(block);
        offset += bounds[id].right + GAP;
      }
      for (const {items, mean} of blocks) {
        for (const {id, offset} of items) points[id].x = mean + offset;
      }
    }
    for (const row of rows) pack(row, originalX);
    let score = candidateScore(input, points);
    for (const downward of [true, false, true, false]) {
      for (const row of downward ? rows : rows.slice().reverse()) {
        const desired = new Map();
        for (const id of row) {
          const adjacent = [...neighbours.get(id)].filter(other =>
            downward ? points[other].y < points[id].y : points[other].y > points[id].y);
          const sum = adjacent.reduce((total, other) => total + points[other].x, 0);
          desired.set(id, (sum + 2 * originalX(id)) / (adjacent.length + 2));
        }
        function tryOrder(order) {
          const previous = row.map(id => points[id].x);
          pack(order, id => desired.get(id));
          const next = candidateScore(input, points);
          if (next < score) {
            row.splice(0, row.length, ...order);
            score = next;
          } else {
            row.forEach((id, i) => { points[id].x = previous[i]; });
          }
        }
        tryOrder(row.slice().sort((a, b) => desired.get(a) - desired.get(b)));
        for (let i = 1; i < row.length; i++) {
          const swapped = row.slice();
          [swapped[i - 1], swapped[i]] = [swapped[i], swapped[i - 1]];
          tryOrder(swapped);
        }
      }
    }
    const shift = positions[anchor].x - points[anchor].x;
    for (const {id} of graph.nodes) points[id].x += shift;
    points[anchor] = {...positions[anchor]};
    return points;
  }

  const algorithms = [
    {id: "compact", label: "Compact starting layout", layout: compact},
    {id: "layered", label: "Top-down layers", layout: layered},
    {id: "fit-plus-plus", label: "PhysicsKG Fit++", layout: fitBaseline},
    {id: "angular", label: "A · Angular Fit++", layout: angular},
    {id: "angular-scan", label: "A2 · Full ray scan", layout: input => angular(input, {fullScan: true})},
    {id: "angular-order", label: "A3 · Compact sibling order", layout: compactSiblings},
    {id: "progressive", label: "A4 · Progressive scoring", layout: input => compactSiblings(input, true)},
    {id: "hierarchy", label: "B · Ordered hierarchy", layout: hierarchy},
    {id: "staggered", label: "C · Staggered layers", layout: staggered},
    {id: "nudged", label: "C2 · Staggered + nudge", layout: input => nudge(input, staggered(input))}
  ];

  function rectangle(position, bounds) {
    return {
      left: position.x - bounds.left, right: position.x + bounds.right,
      top: position.y - bounds.top, bottom: position.y + bounds.bottom
    };
  }

  function overlaps(a, b, gap = 0) {
    return Math.max(a.left, b.left) < Math.min(a.right, b.right) + gap &&
      Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom) + gap;
  }

  function edgeSegment(from, to, radius = nodeRadius) {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 2 * radius) return null;
    const x = radius * dx / distance;
    const y = radius * dy / distance;
    return [{x: from.x + x, y: from.y + y}, {x: to.x - x, y: to.y - y}];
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
      circleHits: circleConflicts(graph, positions, nodeRadius).length,
      siblingChanges: siblingOrder(graph, startPositions)(positions)};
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
        if (Math.abs(before) > 1e-6 && Math.abs(after) > 1e-6 && before * after < 0) reversals++;
      }
    });
    const segments = graph.edges.map(edge => ({...edge,
      segment: edgeSegment(positions[edge.from], positions[edge.to])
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
    const upward = graph.edges.filter(({from, to}) => positions[to].y < positions[from].y - 1e-6).length;
    const width = Math.max(...boxes.map(([, b]) => b.right)) - Math.min(...boxes.map(([, b]) => b.left));
    const height = Math.max(...boxes.map(([, b]) => b.bottom)) - Math.min(...boxes.map(([, b]) => b.top));
    return {movement, reversals, overlaps: overlapCount, upward, crossings, edgeThroughNode, width, height};
  }

  return {parseDot, gridPositions, nodeBounds, nodeRadius, labelLines, labelLineHeight, captureStart, decodeCase, encodeCase,
    algorithms, rectangle, edgeSegment, measure, reachableGraph, nudge};
})();

if (typeof module !== "undefined") module.exports = workbench;
