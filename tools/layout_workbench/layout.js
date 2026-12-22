"use strict";

const workbench = (() => {
  // Shared drawing and collision geometry, in graph units.
  const nodeRadius = 27;     // Used both to draw circles and clip edges.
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
    heightFraction: 0.5,    // Fraction of the original row spacing to retain.
    allowedOverlap: 0.10,   // Fraction of the smaller box dimension on either axis.
    edgeMargin: 6,          // Gap between a circle and an unrelated edge.
    maxMoveFactor: 2        // Maximum axis move in multiples of target clearance.
  };

  // C5 and C6 use integer slots until nudging. A box spans more than one step
  // but less than two on each axis, so only adjacent slots are excluded.
  const grid = {columnStep: 60, rowStep: 75};
  const gridBox = Object.freeze({left: 55, right: 55, top: 35, bottom: 85});

  function gridBounds(graph) {
    return Object.fromEntries(graph.nodes.map(({id}) => [id, gridBox]));
  }

  // A4 tries turns in this order, retaining the first candidate on a tie.
  const progressive = {
    passes: 3,              // Revisit placements after neighbours have moved.
    turns: [0, -15, 15, -30, 30, -45, 45, -60, 60], // Degrees from the parent ray.
    minimumRadius: 1,       // Give coincident starting points a direction.
    crowdedAngle: 15,       // Smaller angles in degrees count as crowded.
    degreesPerPoint: 20,    // Turn needed for one penalty point.
    lengthUnit: 110,        // Graph units per unit of total edge length.
    spanUnit: 80,           // Graph units per unit of width plus height.
    // Added cost per event or normalised unit. Lower total cost wins.
    weights: {
      overlap: 1000,       // Intersecting collision boxes.
      edgeHit: 10,         // Edge through an unrelated node or label box.
      crossing: 5,         // Crossing between edges without a shared endpoint.
      crowdedPair: 6,      // Incident edges closer than crowdedAngle.
      upwardEdge: 6,       // Edge pointing back up the drawing.
      reorderedParent: 40, // Parent whose children changed angular order.
      edgeLength: 3,       // Per lengthUnit of combined edge length.
      span: 9              // Per spanUnit of layout width plus height.
    }
  };
  const crowdedCosine = Math.cos(progressive.crowdedAngle * Math.PI / 180);

  // Numerical tolerances for coincident points, rays and nearly tied turns.
  const distanceEpsilon = 1e-6;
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

  const nodeNumberOrder = new Intl.Collator("en", {numeric: true}).compare;

  function directedRows({graph, positions}, compare = (a, b) => positions[a].x - positions[b].x) {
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

    return rows.map(row => row.sort(compare));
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
        if (gap < clearance - distanceEpsilon) {
          conflicts.push({edge, id, nx, ny, distance, gap});
        }
      }
    }
    return conflicts;
  }

  function excessiveOverlap(a, b) {
    const width = Math.min(a.right - a.left, b.right - b.left);
    const height = Math.min(a.bottom - a.top, b.bottom - b.top);
    return Math.min(a.right, b.right) - Math.max(a.left, b.left) > width * layers.allowedOverlap &&
      Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > height * layers.allowedOverlap;
  }

  function nudge({graph, bounds, anchor}, points) {
    const clearance = nodeRadius + layers.edgeMargin;
    const maxMove = layers.maxMoveFactor * clearance;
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
          if (Math.abs(offset) <= maxMove * Math.abs(nx)) moves.push({x: offset / nx, y: 0});
          if (Math.abs(offset) <= maxMove * Math.abs(ny)) moves.push({x: 0, y: offset / ny});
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
          if (Math.cos(angle - angles[i]) > crowdedCosine) crowded++;
        }
      });
    }
    const w = progressive.weights;
    const span = (m.width + m.height) / progressive.spanUnit;
    const preference = w.reorderedParent * siblingChanges(points) +
      w.edgeLength * length / progressive.lengthUnit + w.span * span;
    return w.overlap * m.overlaps + w.edgeHit * m.edgeThroughNode + w.crossing * m.crossings +
      w.crowdedPair * crowded + w.upwardEdge * m.upward + preference;
  }

  function progressivePass(input, originalPositions) {
    const {positions} = input;
    const placed = new Set([input.anchor]);
    return fitBaseline(input, (id, target, obstacles, points, contract, scanRay) => {
      // Only the candidate and already placed nodes contribute to the score.
      placed.add(id);
      const nodes = input.graph.nodes.filter(node => placed.has(node.id));
      const edges = input.graph.edges.filter(({from, to}) => placed.has(from) && placed.has(to));
      const scoring = {...input, graph: {nodes, edges}};
      const orderPenalty = siblingOrder(scoring.graph, originalPositions);
      const start = positions[id];
      const dx = start.x - target.x;
      const dy = start.y - target.y;
      const direction = Math.atan2(dy, dx);
      const radius = Math.max(progressive.minimumRadius, Math.hypot(dx, dy));
      let best = start;
      let bestScore = Infinity;
      function consider(point, turn) {
        if (obstacles.some(box => point.x > box.left && point.x < box.right &&
            point.y > box.top && point.y < box.bottom)) return;
        points[id] = point;
        const score = candidateScore(scoring, points, orderPenalty) + Math.abs(turn) / progressive.degreesPerPoint;
        if (score < bestScore) {
          bestScore = score;
          best = point;
        }
      }
      consider(start, 0);
      for (const turn of progressive.turns) {
        const angle = direction + turn * Math.PI / 180;
        const ray = {x: target.x + radius * Math.cos(angle), y: target.y + radius * Math.sin(angle)};
        const end = contract(ray, target, obstacles);
        consider(end, turn);
        consider({x: (end.x + ray.x) / 2, y: (end.y + ray.y) / 2}, turn);
        scanRay(ray, target, obstacles, point => consider(point, turn));
      }
      return best;
    });
  }

  function progressiveFit(input) {
    let positions = input.positions;
    for (let pass = 0; pass < progressive.passes; pass++) {
      positions = progressivePass({...input, positions}, input.positions);
    }
    return positions;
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

  function gridDistance(a, b) {
    return Math.hypot((a.column - b.column) * grid.columnStep, (a.level - b.level) * grid.rowStep);
  }

  // Grow outwards from a central node or an even split, leaving one
  // empty column between neighbours. Prefer the right on equal offsets.
  function rowColumns(size, blocked, centreIndex) {
    const columns = new Array(size);
    let left = -1, right = 1;
    if (centreIndex !== undefined) {
      let offset = 0;
      while (blocked.has(offset) && blocked.has(-offset)) offset++;
      const centre = blocked.has(offset) ? -offset : offset;
      columns[centreIndex] = centre;
      left = Math.min(-2, centre - 2);
      right = Math.max(2, centre + 2);
    }
    for (let i = (centreIndex ?? size / 2) - 1; i >= 0; i--) {
      while (blocked.has(left)) left--;
      columns[i] = left;
      left -= 2;
    }
    for (let i = centreIndex === undefined ? size / 2 : centreIndex + 1; i < size; i++) {
      while (blocked.has(right)) right++;
      columns[i] = right;
      right += 2;
    }
    return columns;
  }

  function assignSlots(rows, incident, tryCentre) {
    const slots = Object.create(null);
    let blocked = new Set();
    for (const [level, row] of rows.entries()) {
      const middle = Math.floor(row.length / 2);
      function parentLength(columns) {
        let length = 0;
        for (const [index, id] of row.entries()) {
          for (const {from, to} of incident.get(id)) {
            if (to === id && slots[from]) length += gridDistance(slots[from], {column: columns[index], level});
          }
        }
        return length;
      }
      let columns = rowColumns(row.length, blocked, row.length % 2 ? middle : undefined);
      // C6 also tries either middle node at zero. Prefer C5 on ties.
      if (tryCentre && row.length % 2 === 0 && !blocked.has(0)) {
        let best = parentLength(columns);
        for (const index of [middle, middle - 1]) {
          const trial = rowColumns(row.length, blocked, index);
          const length = parentLength(trial);
          if (length < best - distanceEpsilon) {
            columns = trial;
            best = length;
          }
        }
      }
      // Only the preceding row can obstruct the next one.
      blocked = new Set();
      for (const [index, column] of columns.entries()) {
        slots[row[index]] = {column, level};
        for (let dx = -1; dx <= 1; dx++) blocked.add(column + dx);
      }
    }
    return slots;
  }

  function shortenGridEdges(rows, slots, incident) {
    // Swapping equal boxes never displaces other nodes. Only edges incident
    // to the pair change length, and any shared edge has constant length.
    function length(id) {
      let sum = 0;
      for (const {from, to} of incident.get(id)) {
        sum += gridDistance(slots[from], slots[to]);
      }
      return sum;
    }
    for (const row of rows) {
      for (let i = 1; i < row.length; i++) {
        const a = row[i - 1], b = row[i];
        const before = length(a) + length(b);
        [slots[a], slots[b]] = [slots[b], slots[a]];
        if (length(a) + length(b) < before - distanceEpsilon) {
          [row[i - 1], row[i]] = [b, a];
        } else {
          [slots[a], slots[b]] = [slots[b], slots[a]];
        }
      }
    }
  }

  function layoutGrid({graph, anchor}, rows, origin, {tryCentre = false} = {}) {
    const incident = new Map(graph.nodes.map(({id}) => [id, []]));
    for (const edge of graph.edges) {
      incident.get(edge.from).push(edge);
      incident.get(edge.to).push(edge);
    }
    const slots = assignSlots(rows, incident, tryCentre);
    shortenGridEdges(rows, slots, incident);
    const points = Object.fromEntries(graph.nodes.map(({id}) => [id, {
      x: origin.x + (slots[id].column - slots[anchor].column) * grid.columnStep,
      y: origin.y + (slots[id].level - slots[anchor].level) * grid.rowStep
    }]));
    return nudge({graph, anchor, bounds: gridBounds(graph)}, points);
  }

  function gridHierarchy(input) {
    return layoutGrid(input, directedRows(input), input.positions[input.anchor]);
  }

  function numberedGrid(input) {
    // C6 computes everything at the origin, including floating-point nudge
    // comparisons. Only the final translation uses the starting layout.
    const rows = directedRows(input, nodeNumberOrder);
    const points = layoutGrid(input, rows, {x: 0, y: 0}, {tryCentre: true});
    const anchor = input.positions[input.anchor];
    for (const point of Object.values(points)) {
      point.x += anchor.x;
      point.y += anchor.y;
    }
    return points;
  }

  const algorithms = [
    {id: "fit-plus-plus", label: "PhysicsKG Fit++", layout: fitBaseline},
    {id: "progressive", label: "Progressive Fit++ (A4)", layout: progressiveFit},
    {id: "nudged", label: "Staggered hierarchy (C2)", layout: input => nudge(input, staggered(input))},
    {id: "narrow-gaps", label: "Staggered hierarchy with narrow gaps (C3)",
      layout: input => nudge(input, staggered(input, {tryNarrowGaps: true}))},
    {id: "shorter-edges", label: "Staggered hierarchy with shorter edges (C4)", layout: shortenEdges},
    {id: "grid", label: "Grid hierarchy (C5)", layout: gridHierarchy, bounds: gridBounds},
    {id: "grid-centre", label: "Grid hierarchy with centre choice (C6)", layout: numberedGrid, bounds: gridBounds}
  ];

  function rectangle(position, bounds) {
    return {
      left: position.x - bounds.left, right: position.x + bounds.right,
      top: position.y - bounds.top, bottom: position.y + bounds.bottom
    };
  }

  function overlaps(a, b) {
    return Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
      Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom);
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
      edgeLength: totalEdgeLength(graph, positions),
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
        if (Math.abs(before) > distanceEpsilon && Math.abs(after) > distanceEpsilon && before * after < 0) reversals++;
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
    const upward = graph.edges.filter(({from, to}) => positions[to].y < positions[from].y - distanceEpsilon).length;
    const width = Math.max(...boxes.map(([, b]) => b.right)) - Math.min(...boxes.map(([, b]) => b.left));
    const height = Math.max(...boxes.map(([, b]) => b.bottom)) - Math.min(...boxes.map(([, b]) => b.top));
    return {movement, reversals, overlaps: overlapCount, upward, crossings, edgeThroughNode, width, height};
  }

  return {parseDot, gridPositions, nodeBounds, nodeRadius, labelLines, labelLineHeight, labelOffset, labelWidthSlack,
    captureStart, decodeCase, encodeCase,
    algorithms, rectangle, edgeSegment, measure, reachableGraph, nudge};
})();

if (typeof module !== "undefined") module.exports = workbench;
