/* Project the viewer's context onto its visible representatives. A folded
 * module can merge several parallel edges, or both ends of a single edge. */
var kgContextGrid = (function() {
  "use strict";
  // Viewer concepts have a nominal radius of 100 graph units. Keep the
  // workbench grid in its own units until the final translation and scale.
  var scale = 100 / kgGridLayout.nodeRadius;

  function project(nodeIds, edges, representedIds) {
    var outgoing = new Map(nodeIds.map(function(id) { return [id, new Set()]; }));
    var directed = [];
    edges.forEach(function(edge) {
      if (!edge) { return; }
      var sources = representedIds([String(edge.from)]);
      var targets = representedIds([String(edge.to)]);
      if (sources.length !== 1 || targets.length !== 1) { return; }
      var from = String(sources[0]), to = String(targets[0]);
      if (from === to || !outgoing.has(from) || !outgoing.has(to) || outgoing.get(from).has(to)) { return; }
      outgoing.get(from).add(to);
      directed.push({from: from, to: to});
    });
    return {nodes: nodeIds.map(function(id) { return {id: id}; }), edges: directed};
  }

  function incrementalPoints(input, change, origin) {
    const {graph, positions} = input;
    const previous = {};
    const pending = new Set();
    for (const {id} of graph.nodes) {
      const point = change.live[id];
      if (!point) {
        pending.add(id);
        continue;
      }
      positions[id] = {x: (point.x - origin.x) / scale, y: (point.y - origin.y) / scale};
      if (!change.exposed.has(id)) previous[id] = positions[id];
    }
    // New context nodes have no displayed positions. Seed each wave from
    // adjacent nodes already on screen, following incoming links upwards.
    while (pending.size) {
      const wave = new Map();
      for (const {from, to} of graph.edges) {
        if (pending.has(from) === pending.has(to)) continue;
        const [id, near, direction] = pending.has(to) ? [to, from, 1] : [from, to, -1];
        const base = positions[near];
        if (!wave.has(id)) wave.set(id, []);
        wave.get(id).push({x: base.x, y: base.y + direction * 2 * kgGridLayout.nodeRadius});
      }
      if (!wave.size) {
        // Disconnected module members can have no link to a retained node.
        for (const id of pending) positions[id] = {x: 0, y: 0};
        break;
      }
      for (const [id, neighbours] of wave) {
        const mean = axis => neighbours.reduce((sum, p) => sum + p[axis], 0) / neighbours.length;
        positions[id] = {x: mean("x"), y: mean("y")};
        pending.delete(id);
      }
    }
    // A smaller context may only drop nodes. Leave even sub-pixel drags intact.
    if (Object.keys(previous).length === graph.nodes.length) return positions;
    return kgGridLayout.pairedLayout({...input, previous});
  }

  function layout(candidate, positions, displayId, change) {
    var compare = kgGridLayout.nodeNumberOrder;
    var anchor = positions[candidate.anchorId];
    // Context traversal can enumerate equally ranked parents in different
    // orders. Use public numbering for placement and for breaking ties.
    function order(a, b) { return compare(displayId(a), displayId(b)) || compare(a, b); }
    var graph = candidate.graph;
    var input = {
      graph: {
        nodes: graph.nodes.slice().sort((a, b) => order(a.id, b.id)),
        edges: graph.edges.slice().sort((a, b) => order(a.from, b.from) || order(a.to, b.to))
      },
      anchor: candidate.anchorId,
      positions: {[candidate.anchorId]: {x: 0, y: 0}}
    };
    let points;
    if (!change || change.fresh) {
      points = kgGridLayout.sizeAwareGrid(input, {order});
      if (change) {
        // Use the fresh grid as preferences for everything except manual placements.
        const previous = {};
        for (const id of change.pinned) {
          const p = change.live[id];
          previous[id] = points[id] = {x: (p.x - anchor.x) / scale, y: (p.y - anchor.y) / scale};
        }
        points = kgGridLayout.pairedLayout({...input, positions: points, previous});
      }
    } else {
      points = incrementalPoints(input, change, anchor);
    }
    Object.entries(points).forEach(function([id, point]) {
      if (change && change.live[id] && (change.fresh ? change.pinned.includes(id) : !change.exposed.has(id))) {
        points[id] = {...change.live[id]};
        return;
      }
      point.x = anchor.x + point.x * scale;
      point.y = anchor.y + point.y * scale;
    });
    return points;
  }

  return {project: project, layout: layout, scale: scale};
})();

/* Temporary Fit++ state, drag membership and checkpoint ownership; never persists personal layout. */
function kgCreateContextLayout(options) {
  "use strict";
  var network = options.network, nodes = options.nodes, edges = options.edges;
  var originalEdges = options.originalEdges;
  var graphCamera = options.camera;
  var fitNodesToAvailableRect = graphCamera.fitNodesToAvailableRect;
  var cameraAnimationEnabled = graphCamera.cameraAnimationEnabled;
  var revealViewerSelection = options.revealSelection;
  var updateGraphViewControls = options.onControlsChange, updateNodeLabelPositions = options.onPositionsChange;

  var contextFitPrimedKey = null, contextContractionState = null;
  var viewerSelectionSnapshot = options.graph.viewerSelectionSnapshot;
  var representedNodeIds = options.graph.representedNodeIds;
  var selectionRepresentationNodeIds = options.graph.selectionRepresentationNodeIds;
  var visibleGraphNode = options.graph.visibleGraphNode;
  var graphPositionForNode = options.graph.graphPositionForNode;
  var moduleIdFromGraphNodeId = options.graph.moduleIdFromGraphNodeId;
  var selectedModuleIsFolded = options.graph.selectedModuleIsFolded;
  var moduleGraphNodePosition = options.graph.moduleGraphNodePosition;
  var getConcept = options.graph.getConcept;
  var effectiveConceptPosition = options.graph.effectiveConceptPosition;
  var validLayoutPosition = kgLayoutGeometry.validLayoutPosition;
  var copyLayoutPosition = kgLayoutGeometry.copyLayoutPosition;

  function isActive() { return Boolean(contextContractionState); }
  // Read the rendered footprint, including any personal size override.
  function layoutNode(id) {
    var node = nodes.get(id);
    if (!node || !node.isModuleNode) { return {id: id}; }
    var scale = kgContextGrid.scale;
    return {id: id, roundedBox: {
      halfWidth: node.moduleFootprintWidth / (2 * scale),
      halfHeight: node.moduleFootprintHeight / (2 * scale),
      radius: node.shapeProperties.borderRadius / scale
    }};
  }
  function drawCollisionBoxes(ctx) {
    if (!isActive()) { return; }
    var ids = Object.keys(contextContractionState.finalPositions);
    var bounds = kgGridLayout.sizedBounds({nodes: ids.map(layoutNode)});
    var positions = network.getPositions(ids);
    var scale = kgContextGrid.scale;
    ctx.save();
    ctx.strokeStyle = "rgba(128, 135, 145, 0.65)";
    ctx.lineWidth = 1 / network.getScale();
    ids.forEach(function(id) {
      var point = positions[id], box = bounds[id];
      if (!point) { return; }
      ctx.strokeRect(point.x - box.left * scale, point.y - box.top * scale,
        (box.left + box.right) * scale, (box.top + box.bottom) * scale);
    });
    ctx.restore();
  }
  function canMove(id) {
    return Boolean(contextContractionState && Object.prototype.hasOwnProperty.call(contextContractionState.finalPositions, String(id)));
  }
  function hasGroups() {
    return isActive() && Object.keys(contextContractionState.groups).length > 0;
  }
  function group(moduleId) {
    return contextContractionState && contextContractionState.groups[moduleId];
  }
  function memberGroup(id) {
    return isActive() && Object.values(contextContractionState.groups).find(g => g.members.includes(id));
  }
  // Exchange one folded representative for its visible members. Keep the
  // displacement local to this fit, separate from the saved module geometry.
  function openGroup(moduleId, nodeId, members) {
    if (!canMove(nodeId) || !members.length) return false;
    var state = contextContractionState;
    var centre = graphPositionForNode(nodeId);
    var base = moduleGraphNodePosition(moduleId);
    var offset = {x: centre.x - base.x, y: centre.y - base.y};
    state.groups[moduleId] = {members: members, centre: centre};
    delete state.finalPositions[nodeId];
    delete state.restorePositions[nodeId];
    members.forEach(function(id) {
      var p = effectiveConceptPosition(id);
      state.restorePositions[id] = copyLayoutPosition(p);
      state.finalPositions[id] = {x: p.x + offset.x, y: p.y + offset.y};
    });
    return true;
  }
  function closeGroup(moduleId, nodeId) {
    var opened = group(moduleId);
    if (!opened) return false;
    var state = contextContractionState;
    opened.members.forEach(function(id) {
      var p = state.restorePositions[id];
      network.moveNode(id, p.x, p.y);
      delete state.finalPositions[id];
      delete state.restorePositions[id];
    });
    state.finalPositions[nodeId] = opened.centre;
    state.restorePositions[nodeId] = moduleGraphNodePosition(moduleId);
    delete state.groups[moduleId];
    return true;
  }
  function moveGroup(opened, dx, dy) {
    if (!opened || (!dx && !dy)) return;
    opened.centre.x += dx;
    opened.centre.y += dy;
    opened.members.forEach(function(id) {
      var p = contextContractionState.finalPositions[id];
      p.x += dx;
      p.y += dy;
      network.moveNode(id, p.x, p.y);
    });
  }
  function followMember(id) {
    var opened = memberGroup(id);
    if (!opened) return;
    var current = graphPositionForNode(id), previous = contextContractionState.finalPositions[id];
    moveGroup(opened, current.x - previous.x, current.y - previous.y);
  }
  function reapplyPositions() {
    if (!isActive()) return;
    var positions = contextContractionState.finalPositions;
    Object.keys(positions).forEach(function(id) {
      var p = positions[id];
      if (nodes.get(id) && validLayoutPosition(p)) network.moveNode(id, p.x, p.y);
    });
  }
  function primeAfterFold() {
    var candidate = contextContractionCandidate();
    if (!candidate) { resetContextFitInteraction(); return; }
    contextContractionState.anchorId = candidate.anchorId;
    contextFitPrimedKey = candidate.key;
    updateFitApplyButton();
  }
  function recordDrag(id, position) {
    if (canMove(id) && validLayoutPosition(position)) {
      contextContractionState.finalPositions[String(id)] = copyLayoutPosition(position);
      if (options.autoLayout() && !memberGroup(id)) {
        const pinned = contextContractionState.pinned ||= [];
        if (!pinned.includes(id)) pinned.push(id);
      }
    }
  }
  function movementSnapshot() {
    return contextContractionState ? {anchorId:contextContractionState.anchorId,
      positions:JSON.parse(JSON.stringify(contextContractionState.finalPositions))} : null;
  }
  function placeNode(id, anchorId, offset) {
    if (!contextContractionState || String(anchorId) !== contextContractionState.anchorId || !canMove(id)) {
      throw new Error('Node placement requires the recorded layout context and anchor.');
    }
    if (!offset || !['x', 'y'].every(function(axis) {
      return typeof offset[axis] === 'number' && Number.isFinite(offset[axis]) && Math.abs(offset[axis]) <= 10000000;
    })) { throw new Error('Node placement needs finite graph offsets.'); }
    var anchor = graphPositionForNode(anchorId);
    if (!validLayoutPosition(anchor)) { throw new Error('The layout anchor is unavailable.'); }
    var position = {x:anchor.x + offset.x, y:anchor.y + offset.y};
    network.moveNode(id, position.x, position.y);
    followMember(id);
    recordDrag(id, position);
    updateNodeLabelPositions();
  }
  function capture() {
    return {primedKey: contextFitPrimedKey, contraction: contextContractionState
      ? Object.assign(JSON.parse(JSON.stringify(contextContractionState)), {
          finalPositions: Object.fromEntries(Object.keys(contextContractionState.finalPositions).map(function(id) {
            return [id, graphPositionForNode(id)];
          }))}) : null};
  }
  function restoreCheckpoint(checkpoint) {
    contextFitPrimedKey = checkpoint.primedKey || null;
    if (!options.contextOnly() && !options.autoLayout()) { return; }
    contextContractionState = checkpoint.contraction ? JSON.parse(JSON.stringify(checkpoint.contraction)) : null;
    if (!contextContractionState) { return; }
    reapplyPositions();
  }
  function preserveDuringLayoutReload(reload) {
    var state = contextContractionState;
    var positions = state ? network.getPositions(Object.keys(state.finalPositions)) : null;
    reload();
    if (!state) { return; }
    // Sync changes the base, not this temporary display. Restore the latest
    // merged positions on navigation, preserving even a drag still in progress.
    Object.keys(state.restorePositions).forEach(function(id) {
      var position = underlyingContextNodePosition(id);
      if (validLayoutPosition(position)) { state.restorePositions[id] = copyLayoutPosition(position); }
    });
    Object.keys(positions).forEach(function(id) {
      var position = positions[id];
      if (nodes.get(id) && validLayoutPosition(position)) {
        network.moveNode(id, position.x, position.y);
        state.finalPositions[id] = copyLayoutPosition(position);
      }
    });
    updateNodeLabelPositions();
  }
  function snapshot() {
    return {primed: Boolean(contextFitPrimedKey), active: isActive(),
      anchorId: contextContractionState ? contextContractionState.anchorId : null,
      nodeIds: contextContractionState ? Object.keys(contextContractionState.finalPositions) : []};
  }

  function updateFitApplyButton() {
    var lastGraphRender = options.renderedGraph();
    var button = document.getElementById("kg_fit_apply");
    if (!button) { return; }
    var selection = viewerSelectionSnapshot();
    var hasTarget = selection.type !== "none" && representedNodeIds(
      lastGraphRender ? lastGraphRender.contextNodeIds : []
    ).length > 0;
    var auto = options.autoLayout();
    button.disabled = !hasTarget;
    button.textContent = auto ? "Re-layout" : "Fit context";
    button.setAttribute("data-fit-action", auto ? "relayout" : "fit");
    button.setAttribute("aria-label", hasTarget ? button.textContent : "No context available to fit");
    button.title = !hasTarget ? "No context is available to fit"
      : auto && hasGroups() ? "Place the exposed concepts around existing nodes. Drag the group to guide placement."
      : auto ? "Arrange around manually moved nodes. Leave Auto layout to clear adjustments."
      : "Fit the selected context into view without moving nodes.";
    document.getElementById("kg_fit_help").textContent = button.title;
  }

  function clearContextFitPriming() {
    contextFitPrimedKey = null;
    updateFitApplyButton();
  }

  function restoreContextContractionPositions() {
    if (!contextContractionState) { return false; }
    Object.keys(contextContractionState.restorePositions).forEach(function(nodeId) {
      var position = contextContractionState.restorePositions[nodeId];
      if (nodes.get(nodeId) && validLayoutPosition(position)) {
        network.moveNode(nodeId, position.x, position.y);
      }
    });
    contextContractionState = null;
    updateGraphViewControls();
    updateNodeLabelPositions();
    return true;
  }

  function underlyingContextNodePosition(nodeId) {
    var moduleId = moduleIdFromGraphNodeId(nodeId);
    if (moduleId && selectedModuleIsFolded(moduleId)) {
      return moduleGraphNodePosition(moduleId);
    }
    if (getConcept(nodeId)) {
      return effectiveConceptPosition(nodeId);
    }
    return graphPositionForNode(nodeId);
  }

  function resetContextFitInteraction(options) {
    options = options || {};
    if (options.restore !== false) {
      restoreContextContractionPositions();
    } else {
      contextContractionState = null;
      updateGraphViewControls();
    }
    clearContextFitPriming();
  }

  function contextContractionCandidate() {
    var lastGraphRender = options.renderedGraph();
    var selection = viewerSelectionSnapshot();
    if (
      selection.type === "none" ||
      !lastGraphRender
    ) {
      return null;
    }
    var anchorIds = selectionRepresentationNodeIds(selection);
    if (selection.type === "module" && (options.autoLayout() || group(selection.id)) && anchorIds.length > 1) {
      anchorIds = anchorIds.sort((a, b) => kgGridLayout.nodeNumberOrder(options.displayId(a), options.displayId(b))).slice(0, 1);
    }
    var nodeIds = representedNodeIds(lastGraphRender.contextNodeIds);
    if (anchorIds.length !== 1) { return null; }
    var anchorId = String(anchorIds[0]);
    if (nodeIds.indexOf(anchorId) === -1 || !visibleGraphNode(anchorId)) { return null; }
    nodeIds = nodeIds.map(String).filter(function(id, index, values) {
      return visibleGraphNode(id) && values.indexOf(id) === index;
    });
    if (nodeIds.length < (options.autoLayout() ? 1 : 2)) { return null; }
    var contextEdges = (lastGraphRender.contextEdgeIds || []).map(function(edgeId) {
      return originalEdges[String(edgeId)] || edges.get(String(edgeId));
    });
    var graph = kgContextGrid.project(nodeIds, contextEdges, representedNodeIds);
    graph.nodes = nodeIds.map(layoutNode);
    return {
      anchorId: anchorId,
      nodeIds: nodeIds,
      graph: graph,
      key: JSON.stringify({
        selection: selection,
        contextRule: options.contextRule(),
        nodeIds: nodeIds.slice().sort()
      })
    };
  }

  // Capture before resetting the temporary arrangement. A just-opened
  // member has a preferred position, but is free to move within C11.
  function incrementalStart() {
    if (!isActive()) return null;
    const live = Object.fromEntries(Object.keys(contextContractionState.finalPositions)
      .map(id => [id, graphPositionForNode(id)]));
    const exposed = new Set(Object.values(contextContractionState.groups).flatMap(g => g.members));
    return {live, exposed, pinned: contextContractionState.pinned || []};
  }

  function arrangeCurrentContext(candidate, anchorPosition, change) {
    // On a repeat fit the live anchor may have been dragged, or differ
    // slightly from the saved coordinates due to vis-network rounding.
    var anchor = (change && change.live[candidate.anchorId]) || anchorPosition || graphPositionForNode(candidate.anchorId);
    if (!validLayoutPosition(anchor)) { return false; }
    var removeBackground = hasGroups();
    restoreContextContractionPositions();
    if (removeBackground) { options.renderGraph(); }
    var restorePositions = {};
    candidate.nodeIds.forEach(function(nodeId) {
      var position = underlyingContextNodePosition(nodeId);
      if (validLayoutPosition(position)) {
        restorePositions[nodeId] = copyLayoutPosition(position);
      }
    });
    var positions = kgContextGrid.layout(candidate, {[candidate.anchorId]: anchor}, options.displayId, change);
    candidate.nodeIds.forEach(function(id) {
      network.moveNode(id, positions[id].x, positions[id].y);
    });
    contextContractionState = {
      groups: {},
      pinned: change ? change.pinned.filter(id => Object.hasOwn(positions, id)) : [],
      key: candidate.key,
      anchorId: candidate.anchorId,
      restorePositions: restorePositions,
      finalPositions: positions
    };
    updateGraphViewControls();
    updateNodeLabelPositions();

    return true;
  }

  function fitViewerTarget(target, fitOptions) {
    var lastGraphRender = options.renderedGraph();
    // An explicit fit supersedes any pending pane-resize restoration.
    graphCamera.cancelPendingRestore();
    var animate = !(fitOptions && fitOptions.animation === false) && cameraAnimationEnabled();
    var selection = viewerSelectionSnapshot();
    var ids = [];
    if (target === "reveal") {
      revealViewerSelection({animation: animate});
      return;
    } else if (target === "selection") {
      ids = selectionRepresentationNodeIds(selection);
    } else if (target === "displayed") {
      ids = lastGraphRender ? lastGraphRender.fitIds.slice() : [];
    } else {
      ids = representedNodeIds(lastGraphRender ? lastGraphRender.contextNodeIds : []);
    }
    // Only old command sequences use consecutive context fits for placement.
    // The interactive control always follows the selected graph mode.
    if (target === "context" && options.autoLayout()) {
      var candidate = contextContractionCandidate();
      var change = fitOptions && fitOptions.change;
      if (!change && isActive() && (hasGroups() || contextContractionState.pinned?.length)) {
        change = incrementalStart();
        change.fresh = !hasGroups();
      }
      if (candidate) { arrangeCurrentContext(candidate, fitOptions && fitOptions.anchorPosition, change); }
      fitNodesToAvailableRect(ids, {maxScale: 0.85, animation: animate, duration: 250, preserveView: !!change && !change.fresh});
      return;
    }
    var contractionCandidate = target === "context" && fitOptions && fitOptions.legacy
      ? contextContractionCandidate()
      : null;
    if (
      contractionCandidate &&
      contextFitPrimedKey === contractionCandidate.key
    ) {
      options.beforeFitPlus();
      clearContextFitPriming();
      if (arrangeCurrentContext(contractionCandidate)) {
        ids = contractionCandidate.nodeIds;
      }
      fitNodesToAvailableRect(ids, {maxScale: 0.85, animation: animate, duration: 250});
      return;
    }
    clearContextFitPriming();
    fitNodesToAvailableRect(ids, {maxScale: target === "selection" ? 0.75 : 0.85, animation: animate});
    if (contractionCandidate) {
      contextFitPrimedKey = contractionCandidate.key;
      updateFitApplyButton();
    }
  }

  return {
    incrementalStart, hasGroups, group, openGroup, closeGroup, moveGroup, followMember, reapplyPositions, primeAfterFold,
    drawCollisionBoxes: drawCollisionBoxes,
    updateFitApplyButton: updateFitApplyButton,
    clearContextFitPriming: clearContextFitPriming,
    resetContextFitInteraction: resetContextFitInteraction,
    fitViewerTarget: fitViewerTarget,
    isActive: isActive,
    canMove: canMove,
    recordDrag: recordDrag,
    movementSnapshot: movementSnapshot,
    placeNode: placeNode,
    capture: capture,
    preserveDuringLayoutReload: preserveDuringLayoutReload,
    restoreCheckpoint: restoreCheckpoint,
    snapshot: snapshot
  };
}
