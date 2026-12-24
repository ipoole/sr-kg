/* Fit++ and shared grid geometry. No viewer, DOM or workbench dependencies. */
var kgGridLayout = (() => {
  "use strict";
  const nodeRadius = 27;     // Used both to draw circles and clip edges.
  const distanceEpsilon = 1e-6;
  const layers = {
    allowedOverlap: 0.10,   // Fraction of the smaller box dimension on either axis.
    edgeMargin: 6,          // Gap between a circle and an unrelated edge.
    maxMoveFactor: 2        // Maximum axis move in multiples of target clearance.
  };

  // C5 and C6 use integer slots until nudging. A box spans more than one step
  // but less than two on each axis, so only adjacent slots are excluded.
  const grid = {columnStep: 60, rowStep: 75};
  const gridBox = Object.freeze({left: 55, right: 55, top: 35, bottom: 85});
  // Concept centres sit above their labels. A module fills the same slot
  // with a centred title, so its centre is lower than the concept circle.
  const centreOffset = (gridBox.bottom - gridBox.top) / 2;
  const centredBox = {...gridBox, top: gridBox.top + centreOffset, bottom: gridBox.bottom - centreOffset};

  function gridBounds(graph) {
    return Object.fromEntries(graph.nodes.map(({id, roundedBox}) => [id, roundedBox ? centredBox : gridBox]));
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

  // Track individual edge/node pairs so clearing one cannot hide a new hit.
  function edgeConflicts(graph, points, margin) {
    const conflicts = [];
    for (const edge of graph.edges) {
      const segment = edgeSegment(points[edge.from], points[edge.to]);
      if (!segment) continue;
      const [a, b] = segment;
      const length = Math.hypot(b.x - a.x, b.y - a.y);
      const nx = (a.y - b.y) / length;
      const ny = (b.x - a.x) / length;
      for (const {id, roundedBox} of graph.nodes) {
        if (id === edge.from || id === edge.to) continue;
        const dx = points[id].x - a.x;
        const dy = points[id].y - a.y;
        const along = dx * ny - dy * nx;
        const distance = dx * nx + dy * ny;
        let extent = nodeRadius;
        let gap = Math.hypot(distance, Math.max(0, -along, along - length)) - extent;
        if (roundedBox) {
          // Project the straight-sided core onto the edge normal, then add
          // the corner radius. Reject edges ending short of the box.
          const {halfWidth, halfHeight, radius} = roundedBox;
          extent = (halfWidth - radius) * Math.abs(nx) + (halfHeight - radius) * Math.abs(ny) + radius;
          gap = Math.max(Math.abs(distance) - extent,
            Math.min(a.x, b.x) - points[id].x - halfWidth, points[id].x - Math.max(a.x, b.x) - halfWidth,
            Math.min(a.y, b.y) - points[id].y - halfHeight, points[id].y - Math.max(a.y, b.y) - halfHeight);
        }
        if (gap < margin - distanceEpsilon) {
          conflicts.push({edge, id, nx, ny, distance, gap, clearance: extent + margin});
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
    let conflicts = edgeConflicts(graph, points, layers.edgeMargin);
    for (const {id} of graph.nodes) {
      if (id === anchor) continue;
      const moves = [];
      for (const hit of conflicts) {
        if (hit.id !== id) continue;
        const {nx, ny, distance, clearance} = hit;
        const maxMove = layers.maxMoveFactor * clearance;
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
        const remaining = edgeConflicts(graph, next, layers.edgeMargin);
        if (remaining.length >= conflicts.length) continue;
        const createsHit = remaining.some(hit => {
          const old = conflicts.find(item => item.id === hit.id && item.edge === hit.edge);
          return !old || (old.gap >= 0 && hit.gap < 0);
        });
        if (createsHit) continue;
        points[id] = next[id];
        conflicts = remaining;
        break;
      }
    }
    return points;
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
    const bounds = gridBounds(graph);
    const points = Object.fromEntries(graph.nodes.map(({id}) => [id, {
      x: origin.x + (slots[id].column - slots[anchor].column) * grid.columnStep,
      y: origin.y + (slots[id].level - slots[anchor].level) * grid.rowStep + (bounds[id].top - bounds[anchor].top)
    }]));
    return nudge({graph, anchor, bounds}, points);
  }

  function gridHierarchy(input) {
    return layoutGrid(input, directedRows(input), input.positions[input.anchor]);
  }

  function numberedGrid(input, {scale = 1, order = nodeNumberOrder} = {}) {
    // C6 computes everything at the origin, including floating-point nudge
    // comparisons. Only the final translation uses the starting layout.
    const rows = directedRows(input, order);
    const points = layoutGrid(input, rows, {x: 0, y: 0}, {tryCentre: true});
    const anchor = input.positions[input.anchor];
    for (const point of Object.values(points)) {
      point.x = anchor.x + point.x * scale;
      point.y = anchor.y + point.y * scale;
    }
    return points;
  }

  function rectangle(position, bounds) {
    return {
      left: position.x - bounds.left, right: position.x + bounds.right,
      top: position.y - bounds.top, bottom: position.y + bounds.bottom
    };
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

  // Spacing for the staggered seed on mixed-size graphs.
  const spacing = {
    horizontalGap: 16,      // Space between boxes packed along a row.
    verticalGap: 32,        // Space between full rows before compression.
    heightFraction: 0.5     // Fraction of the original row spacing to retain.
  };

  function overlaps(a, b) {
    return Math.max(a.left, b.left) < Math.min(a.right, b.right) &&
      Math.max(a.top, b.top) < Math.min(a.bottom, b.bottom);
  }

  function centredRows({graph, positions, anchor, bounds}, rows) {
    const placed = Object.create(null);
    let y = 0;
    for (const row of rows) {
      y += Math.max(...row.map(id => bounds[id].top));
      const totalWidth = row.reduce((sum, id) =>
        sum + bounds[id].left + bounds[id].right + spacing.horizontalGap, -spacing.horizontalGap);
      let x = -totalWidth / 2;
      for (const id of row) {
        placed[id] = {x: x + bounds[id].left, y};
        x += bounds[id].left + bounds[id].right + spacing.horizontalGap;
      }
      y += Math.max(...row.map(id => bounds[id].bottom)) + spacing.verticalGap;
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
      point.y = anchorY + (point.y - anchorY) * spacing.heightFraction;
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
        return right ? other.right + bounds[id].left + spacing.horizontalGap : other.left - bounds[id].right - spacing.horizontalGap;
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

  function sizedBounds(graph) {
    // Leave one concept radius between facing module edges for the arrow.
    const margin = nodeRadius / 2;
    const boxes = gridBounds(graph);
    for (const {id, roundedBox} of graph.nodes) {
      if (!roundedBox) continue;
      const {halfWidth: w, halfHeight: h} = roundedBox;
      boxes[id] = {left: w + margin, right: w + margin, top: h + margin, bottom: h + margin};
    }
    return boxes;
  }

  // C7 starts with C6. Keep its small edge-clearance adjustments until a
  // node moves. All vacant destinations are on the anchor-relative grid.
  function flexibleGrid(input, {horizontal = false, sizeAware = false, order = nodeNumberOrder} = {}) {
    const {graph, anchor} = input;
    const mixed = sizeAware && graph.nodes.some(n => n.roundedBox);
    const boxes = mixed ? sizedBounds(graph) : gridBounds(graph);
    const seed = numberedGrid(input, {order});
    // Preserve C6's row order, but unpack the boxes using C2's clearance
    // rules before optimisation. Uniform cases take the exact C8 path.
    const points = mixed ? staggered({graph, anchor, positions: seed, bounds: boxes}) : seed;
    const origin = points[anchor];
    const ids = graph.nodes.map(n => n.id).sort(order);
    const incident = new Map(ids.map(id => [id, []]));
    for (const edge of graph.edges) {
      incident.get(edge.from).push(edge);
      incident.get(edge.to).push(edge);
    }
    // Use C6 pitches. Coarsen only for unusually large imported modules
    // so one box cannot add thousands of candidate rows or columns.
    const width = Math.max(...ids.map(i => boxes[i].left + boxes[i].right));
    const height = Math.max(...ids.map(i => boxes[i].top + boxes[i].bottom));
    const dx = Math.max(grid.columnStep, width / 10), dy = Math.max(grid.rowStep, height / 10);
    const maxPasses = 8; // Bound interactive work on dense graphs.
    const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const moduleNodes = graph.nodes.filter(n => n.roundedBox);
    const modules = new Set(moduleNodes.map(n => n.id));
    function shapeHits(layout) {
      return edgeConflicts(graph, layout, 0).length;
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

    let clearObstructions = false;
    for (let pass = 0; pass < maxPasses; pass++) {
      let changed = false;
      for (const id of ids) {
        if (id === anchor) continue;
        let best = distanceEpsilon, destination, partner;
        // A shorter edge hidden behind a node is little use. Prefer
        // fewer blocked edges first, then the greatest length reduction.
        let hits = clearObstructions ? shapeHits(points) : 0;
        function consider(target, other) {
          let gain = saving(id, target, other);
          if (other) gain += saving(other, points[id], id);
          if (!Number.isFinite(gain) || (!hits && gain <= best)) return;
          const trial = {...points, [id]: target};
          if (other) trial[other] = points[id];
          if ((!other || mixed) && clashes(id, target, trial)) return;
          if (other && mixed && clashes(other, trial[other], trial)) return;
          if (horizontal && !adjacent(trial)) return;
          const blocked = clearObstructions ? shapeHits(trial) : 0;
          if (blocked > hits || (blocked === hits && gain <= best)) return;
          hits = blocked;
          best = gain;
          destination = target;
          partner = other;
        }
        for (const other of ids) {
          if (other !== id && other !== anchor) consider(points[other], other);
        }
        // Once shortening stalls, allow room to move past a blocking node.
        const span = Math.ceil(Math.max(...ids.map(i => Math.abs(points[i].x - origin.x))) / dx)
          + (clearObstructions ? Math.ceil(width / dx) : 0);
        const depth = Math.ceil(Math.max(...ids.map(i => points[i].y - origin.y)) / dy)
          + (clearObstructions ? Math.ceil(height / dy) : 2);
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
        if (!mixed || clearObstructions || !shapeHits(points)) break;
        const trial = nudged();
        if (!shapeHits(trial)) return trial;
        clearObstructions = true;
      }
    }
    return nudged();
  }

  function sizeAwareGrid(input, {order = nodeNumberOrder} = {}) {
    return flexibleGrid(input, {horizontal: true, sizeAware: true, order});
  }

  function totalEdgeLength(graph, points) {
    let length = 0;
    for (const {from, to} of graph.edges) {
      length += Math.hypot(points[from].x - points[to].x, points[from].y - points[to].y);
    }
    return length;
  }

  // C10 uses the exposed concept centres as preferences. Retained nodes
  // (including manual adjustments) are immutable obstacles, never candidates.
  function incrementalLayout({graph, positions, anchor, previous}) {
    const bounds = sizedBounds(graph);
    const points = Object.fromEntries(graph.nodes.map(({id}) => [id, {...positions[id]}]));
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

  // C11 adds one pass over C10. Try the smallest separating translation
  // on each axis when exactly one new neighbour blocks a preferred site.
  function pairedLayout(input) {
    const {graph, positions, previous, anchor} = input;
    const bounds = sizedBounds(graph);
    const movable = id => id !== anchor && !Object.hasOwn(previous, id);
    let points = incrementalLayout(input);
    let best = geometry(graph, points, bounds, positions);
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
        const score = geometry(graph, trial, bounds, positions);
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
    return {edgeLength: totalEdgeLength(graph, positions), circleHits: edgeConflicts(graph, positions, 0).length,
      movement, reversals, overlaps: overlapCount, upward, crossings, edgeThroughNode, width, height};
  }

  return {incrementalLayout, pairedLayout, geometry, visibleSegment, totalEdgeLength,
    staggered, overlaps, sizedBounds, flexibleGrid, sizeAwareGrid, gridBox, nodeNumberOrder, nodeRadius, distanceEpsilon, gridBounds, directedRows, edgeConflicts, excessiveOverlap,
    nudge, gridHierarchy, numberedGrid, rectangle, edgeSegment};
})();

if (typeof module !== "undefined") module.exports = kgGridLayout;
