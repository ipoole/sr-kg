// Evaluated by Playwright in the workbench page, after selecting an anchor.
({ index, rounds }) => {
  const select = (data) => Object.fromEntries(graph.nodes.map(({ id }) => [id, data[id]]));
  const positions = select(start.positions);
  const input = { graph, positions, anchor: start.anchor, bounds: select(bounds) };
  const saved = JSON.stringify(input);
  const textBoxes = {};
  for (const group of document.querySelectorAll("#nodes g")) {
    textBoxes[group.dataset.node] = Array.from(group.querySelectorAll("text"), (el) => {
      const { x, y, width, height } = el.getBBox();
      return [x, y, width, height];
    });
  }

  const reflected = Object.fromEntries(
    graph.nodes.map(({ id }) => [
      id,
      {
        x: 2 * positions[input.anchor].x - positions[id].x,
        y: positions[id].y,
      },
    ]),
  );
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const results = [];
  // Vary the first algorithm between contexts and rotate again between batches.
  const order = algorithms.map((_, j) => (index + j + graph.nodes.length) % algorithms.length);
  const tasks = order.map((j) => {
    const algorithm = algorithms[j];
    const run = () => algorithm.layout(input);
    const points = run();
    if (
      Object.keys(points).length !== graph.nodes.length ||
      graph.nodes.some(({ id }) => !Number.isFinite(points[id]?.x) || !Number.isFinite(points[id]?.y)) ||
      distance(points[input.anchor], positions[input.anchor]) > 1e-6
    ) {
      throw Error("Invalid layout or displaced anchor for " + algorithm.id);
    }
    const t = performance.now();
    const check = run();
    const elapsed = performance.now() - t;
    if (JSON.stringify(points) !== JSON.stringify(check) || saved !== JSON.stringify(input)) {
      throw Error("Unrepeatable layout for " + algorithm.id);
    }
    // Aim for at least 8 ms of work in each batch for fast algorithms.
    const batch = Math.max(1, Math.ceil(8 / Math.max(elapsed, 0.02)));
    const common = measure(graph, points, input.bounds, positions);
    const metrics = algorithm.bounds ? measure(graph, points, algorithm.bounds(graph), positions) : common;
    const name =
      algorithm.label.match(/\(([A-Z]\d+)\)$/)?.[1] ??
      (algorithm.id === "fit-plus-plus" ? "Fit++" : algorithm.label);
    const result = { algorithm: name, points, metrics, common, batch, times: [] };
    results[j] = result;
    return { run, result };
  });
  for (let round = 0; round < rounds; round++) {
    for (let k = 0; k < tasks.length; k++) {
      const { run, result } = tasks[(round + k) % tasks.length];
      const t = performance.now();
      for (let j = 0; j < result.batch; j++) run();
      result.times.push((performance.now() - t) / result.batch);
    }
  }
  if (saved !== JSON.stringify(input)) throw Error("Layout mutated its input");
  algorithms.forEach((algorithm, i) => {
    const mirrored = algorithm.layout({ ...input, positions: reflected });
    const result = results[i];
    result.mirrorMoved = graph.nodes.filter(
      ({ id }) => distance(mirrored[id], result.points[id]) > 1e-6,
    ).length;
  });
  return { title: layoutExamples[index].title, ...input, nodeRadius, textBoxes, results };
};
