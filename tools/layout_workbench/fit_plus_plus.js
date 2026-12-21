"use strict";

// PhysicsKG contraction limits, shared by original Fit++ and A4.
const contraction = {
  maxPushes: 24,          // Bound escape attempts when boxes overlap at the start.
  exitPadding: 0.5,       // Graph units beyond a blocking box on each push.
  minimumEscape: 0.001,   // Ignore smaller displacements as rounding noise.
  stopFraction: 0.0001    // Stop this fraction of the ray short of a collision.
};

// A4 samples each clear interval on a ray, including narrow gaps.
const raySampling = {
  endInset: 0.01,        // Stay just inside the free interval, in graph units.
  spacing: 20,           // Target maximum distance between samples.
  minSteps: 2,           // Include at least one interior point.
  maxSteps: 128          // Limit work on very long rays.
};

const rayEpsilon = 1e-6; // Treat negligible ray lengths or components as zero.

// PhysicsKG v5.4.0 placement using the workbench's visible collision boxes.
function fitPlusPlus({graph, positions, anchor, bounds}, choosePosition) {
  const neighbours = new Map(graph.nodes.map(({id}) => [id, new Set()]));
  for (const {from, to} of graph.edges) {
    neighbours.get(from).add(to);
    neighbours.get(to).add(from);
  }

  // Each frontier contains all nodes at one hop distance. Collect every
  // shortest-path parent before choosing the closest one in the placed layout.
  const result = Object.fromEntries(graph.nodes.map(({id}) => [id, {...positions[id]}]));
  const visited = new Set([anchor]);
  const placed = [{point: result[anchor], size: bounds[anchor]}];
  let frontier = [anchor];
  while (frontier.length) {
    const parents = new Map();
    for (const parent of frontier) {
      for (const id of neighbours.get(parent)) {
        if (visited.has(id)) continue;
        if (!parents.has(id)) parents.set(id, []);
        parents.get(id).push(parent);
      }
    }
    const layer = Array.from(parents, ([id, candidates]) => {
      const start = positions[id];
      const distance = parent => Math.hypot(start.x - result[parent].x, start.y - result[parent].y);
      const parent = candidates.sort((a, b) => distance(a) - distance(b) || a.localeCompare(b))[0];
      return {id, target: result[parent], distance: distance(parent)};
    });
    layer.sort((a, b) => a.distance - b.distance || a.id.localeCompare(b.id));
    frontier = [];
    for (const {id, target} of layer) {
      const size = bounds[id];
      const obstacles = placed.map(other => obstacleBounds(size, other));
      const point = choosePosition
        ? choosePosition(id, target, obstacles, result, contract, scanRay)
        : contract(positions[id], target, obstacles);
      result[id] = point;
      placed.push({point, size});
      visited.add(id);
      frontier.push(id);
    }
  }
  return result;

  // Expand each obstacle by the moving footprint so we can trace its centre.
  function obstacleBounds(size, {point, size: other}) {
    return {
      left: point.x - other.left - size.right,
      right: point.x + other.right + size.left,
      top: point.y - other.top - size.bottom,
      bottom: point.y + other.bottom + size.top
    };
  }

  function blockedInterval(start, end, box) {
    let entry = 0;
    let exit = 1;
    for (const [axis, low, high] of [["x", box.left, box.right], ["y", box.top, box.bottom]]) {
      const delta = end[axis] - start[axis];
      if (Math.abs(delta) < rayEpsilon) {
        if (start[axis] < low || start[axis] > high) return null;
        continue;
      }
      const a = (low - start[axis]) / delta;
      const b = (high - start[axis]) / delta;
      entry = Math.max(entry, Math.min(a, b));
      exit = Math.min(exit, Math.max(a, b));
      if (entry > exit) return null;
    }
    return {entry, exit};
  }

  // Walk the gaps in the union of the blocked intervals. Sample both ends
  // and the interior so even a gap narrower than the sample spacing is tried.
  function scanRay(start, end, obstacles, visit) {
    const dx = end.x - start.x;
    const dy = end.y - start.y;
    const length = Math.hypot(dx, dy);
    if (!length) return;
    const blocked = obstacles.map(box => blockedInterval(start, end, box))
      .filter(Boolean).sort((a, b) => a.entry - b.entry);
    let cursor = 0;
    function sample(until) {
      if (until <= cursor) return;
      const inset = Math.min(raySampling.endInset / length, (until - cursor) / 3);
      const first = cursor === 0 ? 0 : cursor + inset;
      const last = until - inset;
      const desired = Math.ceil((last - first) * length / raySampling.spacing);
      const steps = Math.min(raySampling.maxSteps, Math.max(raySampling.minSteps, desired));
      for (let i = 0; i <= steps; i++) {
        const t = first + (last - first) * i / steps;
        visit({x: start.x + t * dx, y: start.y + t * dy});
      }
    }
    for (const {entry, exit} of blocked) {
      sample(entry);
      cursor = Math.max(cursor, exit);
    }
    sample(1);
  }

  function exitDistance(position, direction, low, high) {
    if (direction > rayEpsilon) return (high - position) / direction;
    if (direction < -rayEpsilon) return (low - position) / direction;
    return Infinity;
  }

  function contract(start, target, obstacles) {
    const dx = start.x - target.x;
    const dy = start.y - target.y;
    const length = Math.hypot(dx, dy);
    if (length < rayEpsilon) return {...start};
    const ux = dx / length;
    const uy = dy / length;
    let {x, y} = start;
    // Fit++ pushes initially obstructed nodes away from their chosen parent.
    // Subsequent obstacles can require further steps along the same ray.
    for (let pass = 0; pass < contraction.maxPushes; pass++) {
      let travel = 0;
      for (const box of obstacles) {
        if (x <= box.left || x >= box.right || y <= box.top || y >= box.bottom) continue;
        const horizontal = exitDistance(x, ux, box.left, box.right);
        const vertical = exitDistance(y, uy, box.top, box.bottom);
        travel = Math.max(travel, Math.min(horizontal, vertical));
      }
      if (!travel || !Number.isFinite(travel)) break;
      x += ux * (travel + contraction.exitPadding);
      y += uy * (travel + contraction.exitPadding);
    }
    if (Math.hypot(x - start.x, y - start.y) > contraction.minimumEscape) return {x, y};

    let stop = 1;
    for (const box of obstacles) {
      const interval = blockedInterval(start, target, box);
      if (interval) stop = Math.min(stop, interval.entry);
    }
    stop = Math.max(0, stop - contraction.stopFraction);
    return {x: start.x - dx * stop, y: start.y - dy * stop};
  }
}

if (typeof module !== "undefined") module.exports = fitPlusPlus;
