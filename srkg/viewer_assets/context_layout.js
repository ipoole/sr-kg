/* Project the viewer's context onto its visible representatives. A folded
 * module can merge several parallel edges, or both ends of a single edge. */
var kgContextGrid = (function() {
  "use strict";
  // Viewer concepts have a nominal radius of 100 graph units. Keep the
  // workbench grid in its own units until the final translation and scale.
  var scale = 100 / kgGridLayout.nodeRadius;
  // Leave a 5% inset on each side of the uniform slot for the rounded box.
  var box = kgGridLayout.gridBox;
  var moduleSize = Object.freeze({
    width: (box.left + box.right) * scale * 0.9,
    height: (box.top + box.bottom) * scale * 0.9
  });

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

  function layout(candidate, positions, displayId) {
    var compare = kgGridLayout.nodeNumberOrder;
    return kgGridLayout.numberedGrid({
      graph: candidate.graph, anchor: candidate.anchorId, positions: positions
    }, {
      scale: scale,
      order: function(a, b) { return compare(displayId(a), displayId(b)) || compare(a, b); }
    });
  }

  return {project: project, layout: layout, scale: scale, moduleSize: moduleSize};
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
  var showNotice = options.notice;
  function showTemporaryNotice() {
    showNotice("Temporary draggable layout", "context-contracted");
  }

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
  function setContractionState(next) {
    // A checkpoint can change which modules are compact. Rebuild only the
    // affected shapes, leaving the authored module geometry untouched.
    var previous = contextContractionState;
    contextContractionState = next;
    var ids = new Set(Object.keys(previous ? previous.finalPositions : {})
      .concat(Object.keys(next ? next.finalPositions : {})));
    ids.forEach(function(id) {
      var moduleId = moduleIdFromGraphNodeId(id);
      if (moduleId && selectedModuleIsFolded(moduleId)) { options.refreshModuleShape(moduleId); }
    });
  }
  function canMove(id) {
    return Boolean(contextContractionState && Object.prototype.hasOwnProperty.call(contextContractionState.finalPositions, String(id)));
  }
  function recordDrag(id, position) {
    if (canMove(id) && validLayoutPosition(position)) {
      contextContractionState.finalPositions[String(id)] = copyLayoutPosition(position);
    }
  }
  function movementSnapshot() {
    return contextContractionState ? {anchorId:contextContractionState.anchorId,
      positions:JSON.parse(JSON.stringify(contextContractionState.finalPositions))} : null;
  }
  function placeNode(id, anchorId, offset) {
    if (!contextContractionState || String(anchorId) !== contextContractionState.anchorId || !canMove(id)) {
      throw new Error('Node placement requires the recorded Fit++ context and anchor.');
    }
    if (!offset || !['x', 'y'].every(function(axis) {
      return typeof offset[axis] === 'number' && Number.isFinite(offset[axis]) && Math.abs(offset[axis]) <= 10000000;
    })) { throw new Error('Node placement needs finite graph offsets.'); }
    var anchor = graphPositionForNode(anchorId);
    if (!validLayoutPosition(anchor)) { throw new Error('The Fit++ anchor is unavailable.'); }
    var position = {x:anchor.x + offset.x, y:anchor.y + offset.y};
    network.moveNode(id, position.x, position.y); recordDrag(id, position);
    updateNodeLabelPositions(); showTemporaryNotice();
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
    setContractionState(checkpoint.contraction ? JSON.parse(JSON.stringify(checkpoint.contraction)) : null);
    if (!contextContractionState) { return; }
    Object.keys(contextContractionState.finalPositions).forEach(function(id) {
      var position = contextContractionState.finalPositions[id];
      if (nodes.get(id) && validLayoutPosition(position)) { network.moveNode(id, position.x, position.y); }
    });
    showTemporaryNotice();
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
    var primed = hasTarget && Boolean(contextFitPrimedKey);
    button.disabled = !hasTarget;
    button.textContent = primed ? "Fit++" : "Fit context";
    button.setAttribute("data-fit-action", primed ? "contract" : "fit");
    button.setAttribute(
      "aria-label",
      !hasTarget
        ? "No context available to fit"
        : primed ? "Temporarily contract and fit this context" : "Fit context"
    );
    button.title = !hasTarget
      ? "No context is available to fit"
      : primed
        ? "Temporarily compact the context around the selection, then fit it into view. Navigate away to restore the layout."
        : "Fit the selected context into view. Press again for a temporary compact arrangement.";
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
    setContractionState(null);
    var notice = document.getElementById("kg_context_notice");
    if (notice && notice.getAttribute("data-kind") === "context-contracted") {
      showNotice("", "context-contracted");
    }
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
      setContractionState(null);
      var notice = document.getElementById("kg_context_notice");
      if (notice && notice.getAttribute("data-kind") === "context-contracted") {
        showNotice("", "context-contracted");
      }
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
    var nodeIds = representedNodeIds(lastGraphRender.contextNodeIds);
    if (anchorIds.length !== 1 || nodeIds.length < 2) { return null; }
    var anchorId = String(anchorIds[0]);
    if (nodeIds.indexOf(anchorId) === -1 || !visibleGraphNode(anchorId)) { return null; }
    nodeIds = nodeIds.map(String).filter(function(id, index, values) {
      return visibleGraphNode(id) && values.indexOf(id) === index;
    });
    if (nodeIds.length < 2) { return null; }
    var contextEdges = (lastGraphRender.contextEdgeIds || []).map(function(edgeId) {
      return originalEdges[String(edgeId)] || edges.get(String(edgeId));
    });
    var graph = kgContextGrid.project(nodeIds, contextEdges, representedNodeIds);
    graph.nodes.forEach(function(node) {
      if (moduleIdFromGraphNodeId(node.id)) {
        var size = kgContextGrid.moduleSize;
        node.roundedBox = {
          halfWidth: size.width / (2 * kgContextGrid.scale),
          halfHeight: size.height / (2 * kgContextGrid.scale),
          radius: options.moduleCornerRadius(size.width, size.height) / kgContextGrid.scale
        };
      }
    });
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

  function arrangeCurrentContext(candidate) {
    // On a repeat fit the live anchor may have been dragged, or differ
    // slightly from the saved coordinates due to vis-network rounding.
    var anchor = graphPositionForNode(candidate.anchorId);
    if (!validLayoutPosition(anchor)) { return false; }
    restoreContextContractionPositions();
    var restorePositions = {};
    candidate.nodeIds.forEach(function(nodeId) {
      var position = underlyingContextNodePosition(nodeId);
      if (validLayoutPosition(position)) {
        restorePositions[nodeId] = copyLayoutPosition(position);
      }
    });
    // C6 needs only the live anchor position. Other positions are saved
    // exclusively for restoring the user's layout after temporary exploration.
    var positions = kgContextGrid.layout(candidate, {[candidate.anchorId]: anchor}, options.displayId);
    candidate.nodeIds.forEach(function(id) {
      network.moveNode(id, positions[id].x, positions[id].y);
    });
    setContractionState({
      key: candidate.key,
      anchorId: candidate.anchorId,
      restorePositions: restorePositions,
      finalPositions: positions
    });
    updateGraphViewControls();
    updateNodeLabelPositions();
    showTemporaryNotice();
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
    var contractionCandidate = target === "context"
      ? contextContractionCandidate()
      : null;
    if (
      contractionCandidate &&
      contextFitPrimedKey === contractionCandidate.key
    ) {
      clearContextFitPriming();
      if (arrangeCurrentContext(contractionCandidate)) {
        ids = contractionCandidate.nodeIds;
      }
      fitNodesToAvailableRect(ids, {maxScale: 0.85, animation: animate});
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
    updateFitApplyButton: updateFitApplyButton,
    clearContextFitPriming: clearContextFitPriming,
    resetContextFitInteraction: resetContextFitInteraction,
    fitViewerTarget: fitViewerTarget,
    isActive: isActive,
    showTemporaryNotice: showTemporaryNotice,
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
