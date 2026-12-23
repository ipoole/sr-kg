"use strict";

const {
  parseDot, gridPositions, nodeBounds, captureStart, decodeCase, encodeCase,
  algorithms, rectangle, visibleSegment, measure, nodeRadius, labelLines, labelLineHeight, labelOffset, labelWidthSlack, reachableGraph
} = workbench;
const byId = id => document.getElementById(id);
const svg = byId("graph");
const anchorInput = byId("anchor");
const context = document.createElement("canvas").getContext("2d");
context.font = "600 13px system-ui, sans-serif";

let loadedDot;
let fullGraph;
let graph;
let bounds;
let start;
let draft;
let result;
let resultBounds;
let dirty = false;
let view = "start";
let camera;
let drag;

function status(text = dirty ? "Save the starting layout before running an algorithm." : "", error = false) {
  const output = byId("status");
  const counts = `Context: ${graph.nodes.length} of ${fullGraph.nodes.length} nodes · ${graph.edges.length} edges`;
  output.textContent = error ? text : [counts, text].filter(Boolean).join(" · ");
  output.classList.toggle("error", error);
}

function svgElement(name, attributes) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function visiblePositions() {
  return view === "result" ? result : draft.positions;
}

function collisionBounds() {
  if (result) return resultBounds;
  const selected = algorithms.find(item => item.id === byId("algorithm").value);
  return selected.bounds ? selected.bounds(graph) : bounds;
}

function showGraph() {
  const positions = visiblePositions();
  const boxes = collisionBounds();
  const shapes = new Map(graph.nodes.map(n => [n.id, n.roundedBox]));
  const lines = graph.edges.flatMap(({from, to}) => {
    const segment = visibleSegment(positions[from], positions[to], shapes.get(from), shapes.get(to));
    if (!segment) return [];
    const [a, b] = segment;
    return [svgElement("line", {
      x1: a.x, y1: a.y, x2: b.x, y2: b.y, "marker-end": "url(#arrow)"
    })];
  });
  byId("edges").replaceChildren(...lines);
  const items = graph.nodes.map(({id, lines, roundedBox: box, fontSize}) => {
    const {x, y} = positions[id];
    const group = svgElement("g", {
      "data-node": id,
      transform: `translate(${x} ${y})`,
      class: id === draft.anchor ? "anchor" : ""
    });
    if (byId("show-bounds").checked) {
      const {left, right, top, bottom} = boxes[id];
      group.append(svgElement("rect", {
        x: -left, y: -top, width: left + right, height: top + bottom
      }));
    }
    group.append(box ? svgElement("rect", {
      class: "module", x: -box.halfWidth, y: -box.halfHeight,
      width: 2 * box.halfWidth, height: 2 * box.halfHeight, rx: box.radius
    }) : svgElement("circle", {r: nodeRadius}));
    lines.forEach((line, index) => {
      const y = box ? (index - (lines.length - 1) / 2) * fontSize * 1.25
        : nodeRadius + labelOffset + index * labelLineHeight;
      const text = svgElement("text", {y});
      if (box) {
        text.style.fontSize = fontSize + "px";
        text.setAttribute("dominant-baseline", "central");
      }
      text.textContent = line;
      group.append(text);
    });
    return group;
  });
  byId("nodes").replaceChildren(...items);
}

const measurements = [
  ["Mean node movement", "movement", value => value.toFixed(1)],
  ["Total edge length", "edgeLength", Math.round],
  ["Left–right reversals", "reversals"],
  ["Parents with reordered children", "siblingChanges"],
  ["Node and label overlaps", "overlaps"],
  ["Upward edges", "upward"],
  ["Edge crossings", "crossings"],
  ["Edge hits on node shapes", "circleHits"],
  ["Edge hits on nodes or labels", "edgeThroughNode"],
  ["Layout width × height", "size", data => `${Math.round(data.width)} × ${Math.round(data.height)}`]
];

function showMeasurements() {
  const boxes = collisionBounds();
  // A fixed grid slot can be much smaller than the module it represents.
  // Count overlaps using the full module even for the fixed-grid baselines.
  const footprints = Object.fromEntries(graph.nodes.map(({id, roundedBox}) =>
    [id, roundedBox ? bounds[id] : boxes[id]]));
  const before = measure(graph, draft.positions, footprints);
  const after = result && measure(graph, result, footprints, start.positions);
  const rows = measurements.map(([label, key, format = String]) => {
    const row = document.createElement("tr");
    const cell = document.createElement("th");
    cell.scope = "row";
    cell.textContent = label;
    row.append(cell);
    for (const data of [before, after]) {
      const value = document.createElement("td");
      value.textContent = data ? format(key === "size" ? data : data[key]) : "—";
      row.append(value);
    }
    return row;
  });
  byId("measurements").replaceChildren(...rows);
}

function refresh() {
  svg.dataset.view = view;
  anchorInput.value = draft.anchor;
  byId("show-start").setAttribute("aria-pressed", String(view === "start"));
  byId("show-result").setAttribute("aria-pressed", String(view === "result"));
  byId("show-result").disabled = !result;
  byId("save-start").disabled = !dirty;
  byId("save-case").disabled = dirty;
  byId("run").disabled = dirty;
  showGraph();
  showMeasurements();
}

function fit() {
  const positions = visiblePositions();
  const boxes = graph.nodes.map(({id}) => rectangle(positions[id], bounds[id]));
  // A fixed grid box can extend beyond a short label or fall inside a long one.
  const collision = collisionBounds();
  if (collision !== bounds) {
    for (const {id} of graph.nodes) boxes.push(rectangle(positions[id], collision[id]));
  }
  const left = Math.min(...boxes.map(box => box.left));
  const right = Math.max(...boxes.map(box => box.right));
  const top = Math.min(...boxes.map(box => box.top));
  const bottom = Math.max(...boxes.map(box => box.bottom));
  // Leave a small margin at any scale. SVG centres the unused dimension.
  const width = right - left;
  const height = bottom - top;
  setCamera({x: left - width * 0.03, y: top - height * 0.03, width: width * 1.06, height: height * 1.06});
}

function setCamera(next) {
  camera = next;
  const {x, y, width, height} = camera;
  svg.setAttribute("viewBox", `${x} ${y} ${width} ${height}`);
  // Extend the grid past the fitted region where the aspect ratios differ.
  const grid = byId("grid-background");
  grid.setAttribute("x", x - width * 10);
  grid.setAttribute("y", y - height * 10);
  grid.setAttribute("width", width * 21);
  grid.setAttribute("height", height * 21);
}

function zoom(factor) {
  const {x, y, width, height} = camera;
  const scale = Math.max(30 / width, Math.min(4e6 / width, factor));
  setCamera({
    x: x + width * (1 - scale) / 2,
    y: y + height * (1 - scale) / 2,
    width: width * scale,
    height: height * scale
  });
}

function load(dot, data = {}) {
  const nextGraph = data.graph ?? parseDot(dot);
  const textWidth = text => context.measureText(text).width;
  const nextBounds = Object.fromEntries(nextGraph.nodes.map(node => {
    if (node.roundedBox) {
      const {halfWidth: w, halfHeight: h} = node.roundedBox;
      node.lines = [];
      for (const line of node.label.split("\n")) {
        let current = "";
        for (const word of line.split(/\s+/)) {
          const next = current ? current + " " + word : word;
          if (current && textWidth(next) > w * 1.2) {
            node.lines.push(current);
            current = word;
          } else current = next;
        }
        node.lines.push(current);
      }
      const widest = Math.max(1, ...node.lines.map(textWidth));
      node.fontSize = Math.min(22, 13 * 1.7 * w / widest, 1.3 * h / node.lines.length);
      return [node.id, {left: w, right: w, top: h, bottom: h}];
    }
    node.lines = labelLines(node.label, textWidth);
    const width = Math.max(...node.lines.map(textWidth));
    return [node.id, nodeBounds(width + labelWidthSlack, nodeRadius, node.lines.length)];
  }));
  const nextStart = data.start ?? captureStart(
    gridPositions(nextGraph, nextBounds), nextGraph.nodes[0].id
  );
  fullGraph = nextGraph;
  graph = reachableGraph(fullGraph, nextStart.anchor);
  bounds = nextBounds;
  loadedDot = dot;
  start = nextStart;
  draft = captureStart(start.positions, start.anchor);
  result = null;
  dirty = false;
  view = "start";
  byId("dot").value = dot;
  anchorInput.replaceChildren(...fullGraph.nodes.map(({id, label}) => new Option(label.replaceAll("\n", " ") || id, id)));
  fit();
  refresh();
  status();
}

function loadExample() {
  const example = layoutExamples[Number(byId("example").value)];
  const start = example.positions && captureStart(example.positions, example.anchor);
  load(example.dot, {start});
}

function selectAnchor(id) {
  if (draft.anchor === id) return;
  start.anchor = id;
  draft.anchor = id;
  graph = reachableGraph(fullGraph, id);
  result = null;
  view = "start";
  fit();
  refresh();
  status();
}

function onFile(input, useText) {
  input.addEventListener("change", async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      useText(await file.text());
      byId("example").selectedIndex = -1;
    } catch (error) {
      status(error.message, true);
    } finally {
      input.value = "";
    }
  });
}

function downloadCase() {
  const href = URL.createObjectURL(new Blob([encodeCase(loadedDot, start)], {type: "application/json"}));
  const link = document.createElement("a");
  link.href = href;
  link.download = "layout-case.json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function graphPoint(event) {
  return new DOMPoint(event.clientX, event.clientY).matrixTransform(svg.getScreenCTM().inverse());
}

svg.addEventListener("pointerdown", event => {
  if (event.button !== 0 || drag) return;
  const id = event.target.closest("[data-node]")?.dataset.node;
  const point = graphPoint(event);
  drag = {id, pointer: event.pointerId, clientX: event.clientX, clientY: event.clientY, moved: false};
  if (id === undefined) {
    drag.pan = {camera, point, matrix: svg.getScreenCTM().inverse()};
  } else {
    drag.positions = visiblePositions();
    drag.offsetX = drag.positions[id].x - point.x;
    drag.offsetY = drag.positions[id].y - point.y;
  }
  svg.setPointerCapture(event.pointerId);
});

svg.addEventListener("pointermove", event => {
  if (!drag || event.pointerId !== drag.pointer) return;
  const distance = Math.hypot(event.clientX - drag.clientX, event.clientY - drag.clientY);
  if (!drag.moved && distance < 4) return;
  drag.moved = true;
  svg.classList.add("dragging");
  if (drag.pan) {
    const {camera: original, point, matrix} = drag.pan;
    const current = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix);
    setCamera({...original, x: original.x + point.x - current.x, y: original.y + point.y - current.y});
    return;
  }
  const point = graphPoint(event);
  drag.positions[drag.id] = {
    x: Math.max(-1e6, Math.min(1e6, point.x + drag.offsetX)),
    y: Math.max(-1e6, Math.min(1e6, point.y + drag.offsetY))
  };
  showGraph();
  if (view === "result") showMeasurements();
});

function endDrag(event) {
  if (!drag || event.pointerId !== drag.pointer) return;
  const {id, moved, pan} = drag;
  drag = null;
  svg.classList.remove("dragging");
  if (pan) return;
  if (view === "result") {
    // A click must not change the anchor and discard the adjusted result.
    if (moved) status("Result adjusted. Run layout again to replace it.");
    return;
  }
  if (moved) {
    dirty = true;
    result = null;
    refresh();
    status();
  } else if (event.type === "pointerup") selectAnchor(id);
}
svg.addEventListener("pointerup", endDrag);
svg.addEventListener("pointercancel", endDrag);
svg.addEventListener("lostpointercapture", endDrag);

byId("example").replaceChildren(...layoutExamples.map(({title}, i) => new Option(title, i)));
byId("algorithm").replaceChildren(...algorithms.map(({label, id}) => new Option(label, id)));
byId("algorithm").value = "grid-sized";
byId("algorithm").addEventListener("change", () => {
  if (!result) refresh();
});
byId("example").addEventListener("change", loadExample);
byId("load-dot").addEventListener("click", () => {
  try {
    load(byId("dot").value);
    byId("example").selectedIndex = -1;
  } catch (error) {
    status(error.message, true);
  }
});
byId("open-dot").addEventListener("click", () => byId("dot-file").click());
onFile(byId("dot-file"), text => load(text));
byId("open-case").addEventListener("click", () => byId("case-file").click());
onFile(byId("case-file"), text => {
  const data = decodeCase(text);
  load(data.dot, data);
});
byId("save-case").addEventListener("click", downloadCase);
anchorInput.addEventListener("change", () => selectAnchor(anchorInput.value));
byId("fit").addEventListener("click", fit);
byId("show-bounds").addEventListener("change", showGraph);
byId("zoom-out").addEventListener("click", () => zoom(1.25));
byId("zoom-in").addEventListener("click", () => zoom(0.8));
for (const next of ["start", "result"]) {
  byId(`show-${next}`).addEventListener("click", () => {
    if (view === next) return;
    view = next;
    fit();
    refresh();
  });
}
byId("save-start").addEventListener("click", () => {
  start = captureStart(draft.positions, draft.anchor);
  dirty = false;
  refresh();
  status("Starting layout saved.");
});
byId("reset").addEventListener("click", () => {
  draft = captureStart(start.positions, start.anchor);
  result = null;
  dirty = false;
  view = "start";
  fit();
  refresh();
  status("Starting layout restored.");
});
byId("run").addEventListener("click", () => {
  const algorithm = algorithms.find(({id}) => id === byId("algorithm").value);
  const positions = Object.fromEntries(graph.nodes.map(({id}) => [id, {...start.positions[id]}]));
  resultBounds = algorithm.bounds ? algorithm.bounds(graph) : bounds;
  result = algorithm.layout({graph, bounds: resultBounds, positions, anchor: start.anchor});
  view = "result";
  fit();
  refresh();
  status(algorithm.label);
});

loadExample();
