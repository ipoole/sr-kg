/* Guided playback, pointer/spotlight state, narration and input locking; presentation is a separate port. */
function kgCreateGuidedTutorial(options) {
  "use strict";
  var tutorialData = options.routes;
  var resolveTutorialPointerTarget = options.targets.resolveTutorialPointerTarget;
  var executeViewerCommand = options.execute;
  var captureTutorialPresentation = options.presentation.capture;
  var restoreTutorialPresentation = options.presentation.restore;
  var replayTutorialCommands = options.presentation.replay;
  var nextAnimationFrames = options.settle;
  var hideNodeTooltip = options.hover.hide, restoreHoveredEdge = options.hover.restore;
  var clearReferenceInspection = options.inspection.clearReference;
  var dismissSplash = options.workspace.dismissSplash, setControlsVisible = options.workspace.setControlsVisible;
  var visualViewportRect = options.camera.visualViewportRect, intersectRects = options.camera.intersectRects;
  var replaceTypesetContent = options.details.replaceTypesetContent;
  var cssAttributeValueEscape = options.markup.cssAttributeValueEscape;
  var escapeHtml = options.markup.escapeHtml, renderConceptText = options.markup.renderConceptText;
  var tutorialPlayback = {
    selectedId: null,
    activeRoute: null,
    baseline: null,
    exploreSnapshot: null,
    exploring: false,
    stepIndex: -1,
    transitioning: false,
    errorMessage: ""
  };
  var voicePlayer = kgCreateTutorialAudioPlayer({getAudio:options.getAudio,
    changed:function() { positionTutorialNarration(); refreshTutorialPointerPosition(); }});
  var tutorialPointerState = {
    target: null,
    label: "",
    rect: null,
    visible: false
  };
  function isGuiding() { return Boolean(tutorialPlayback.activeRoute && !tutorialPlayback.exploring); }
  function canInspect() {
    return isGuiding() && !tutorialPlayback.transitioning && !options.inspection.authoredHoverVisible();
  }
  var inspectionLinkSelector = "a.concept-link[data-concept-id]:not([data-symbol-id]), a.kg-block-symbol[data-symbol-id]";
  var inspectionTap = null;
  var readingControlAttributes = new WeakMap();
  var readingPanelActive = false, readingPanelTabIndex = null, readingPointerFrame = null;

  function refreshReadingControls() {
    var panel = document.getElementById("info_panel"), active = isGuiding();
    if (!active && !readingPanelActive) { return; }
    if (active && !readingPanelActive) {
      readingPanelTabIndex = panel.getAttribute("tabindex");
      panel.setAttribute("tabindex", "0");
    } else if (!active && readingPanelActive) {
      if (readingPanelTabIndex === null) { panel.removeAttribute("tabindex"); }
      else { panel.setAttribute("tabindex", readingPanelTabIndex); }
    }
    readingPanelActive = active;
    panel.querySelectorAll('a, button, input, textarea, select, [contenteditable], [role="button"]').forEach(function(control) {
      if (control.matches("a.concept-toc-link, button.kg-content-refold")) { return; }
      var original = readingControlAttributes.get(control);
      if (active) {
        if (!original) {
          original = {};
          ["disabled", "tabindex", "aria-disabled", "contenteditable"].forEach(function(name) {
            original[name] = control.getAttribute(name);
          });
          readingControlAttributes.set(control, original);
        }
        if ("disabled" in control && !control.disabled) { control.disabled = true; }
        if (control.hasAttribute("contenteditable") && control.getAttribute("contenteditable") !== "false") {
          control.setAttribute("contenteditable", "false");
        }
        if (control.getAttribute("aria-disabled") !== "true") { control.setAttribute("aria-disabled", "true"); }
        if (control.getAttribute("tabindex") !== "-1") { control.setAttribute("tabindex", "-1"); }
      } else if (original) {
        Object.keys(original).forEach(function(name) {
          if (original[name] === null) { control.removeAttribute(name); }
          else { control.setAttribute(name, original[name]); }
        });
        readingControlAttributes.delete(control);
      }
    });
    if (!active && options.workspace.refreshReadControls) { options.workspace.refreshReadControls(); }
  }

  function scheduleReadingPointerRefresh() {
    if (!isGuiding() || tutorialPlayback.transitioning || readingPointerFrame !== null) { return; }
    readingPointerFrame = requestAnimationFrame(function() {
      readingPointerFrame = null;
      refreshTutorialPointerPosition();
    });
  }

  function tutorialMotionDuration() {
    return window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? 0
      : 360;
  }

  function positionTutorialPointer(resolved, target) {
    var pointer = document.getElementById("kg_tutorial_pointer");
    var halo = document.getElementById("kg_tutorial_halo");
    if (!pointer || !halo || !resolved) { return; }
    var rect = resolved.rect;
    var padding = 6;
    halo.hidden = false;
    halo.style.left = (rect.x - padding) + "px";
    halo.style.top = (rect.y - padding) + "px";
    halo.style.width = (rect.width + padding * 2) + "px";
    halo.style.height = (rect.height + padding * 2) + "px";
    halo.style.clipPath = "";
    pointer.style.visibility = "";
    if (String(target).indexOf("details:") === 0) {
      var panel = document.getElementById("info_panel"), clip = panel.getBoundingClientRect();
      var header = panel.querySelector(".concept-sticky-header");
      var top = clip.top;
      if (header && target !== "details:heading" && target !== "details:contents") {
        top = Math.max(top, header.getBoundingClientRect().bottom);
      }
      halo.style.clipPath = "inset(" + [
        Math.max(0, top - rect.y + padding),
        Math.max(0, rect.x + rect.width + padding - clip.right),
        Math.max(0, rect.y + rect.height + padding - clip.bottom),
        Math.max(0, clip.left - rect.x + padding)
      ].map(function(value) { return value + "px"; }).join(" ") + ")";
      var centreY = rect.y + rect.height / 2;
      if (centreY < top || centreY > clip.bottom) { pointer.style.visibility = "hidden"; }
    }
    pointer.hidden = false;
    pointer.style.transform = "translate3d(" +
      (rect.x + rect.width / 2 - 3) + "px," +
      (rect.y + rect.height / 2 - 2) + "px,0)";
    tutorialPointerState = {
      target: String(target || "narration"),
      label: resolved.label,
      rect: Object.assign({}, rect),
      visible: true
    };
    document.getElementById("kg_tutorial_target_description").textContent =
      "Target: " + resolved.label;
  }

  function refreshTutorialPointerPosition() {
    if (!tutorialPointerState.visible || !tutorialPointerState.target) { return; }
    var resolved = resolveTutorialPointerTarget(tutorialPointerState.target);
    if (resolved) { positionTutorialPointer(resolved, tutorialPointerState.target); }
  }

  async function moveTutorialPointer(target) {
    var resolved = resolveTutorialPointerTarget(target);
    if (!resolved) { throw new Error("Tutorial target is not available: " + target); }
    clearTutorialBlockSpotlight();
    if (String(target).indexOf("details:block:") === 0) {
      var spotlightBlockId = String(target).slice("details:block:".length);
      var spotlightBlock = document.querySelector(
        '#info_panel [data-content-block-id="' +
        cssAttributeValueEscape(spotlightBlockId) + '"]'
      );
      if (spotlightBlock) {
        spotlightBlock.classList.add("kg-tutorial-block-spotlight");
      }
    }
    var pointer = document.getElementById("kg_tutorial_pointer");
    if (pointer) { pointer.classList.remove("kg-settled"); }
    var duration = tutorialMotionDuration();
    if (pointer && !tutorialPointerState.visible && duration) {
      var narration = document.getElementById("kg_tutorial_narration");
      var start = narration ? narration.getBoundingClientRect() : null;
      if (start && start.width && start.height) {
        pointer.hidden = false;
        pointer.style.transform = "translate3d(" +
          (start.left + start.width / 2 - 3) + "px," +
          (start.top + 8) + "px,0)";
        void pointer.offsetWidth;
      }
    }
    positionTutorialPointer(resolved, target);
    if (duration) {
      await new Promise(function(resolve) { setTimeout(resolve, duration); });
    }
  }

  async function pulseTutorialPointer() {
    var pointer = document.getElementById("kg_tutorial_pointer");
    if (!pointer || pointer.hidden || tutorialMotionDuration() === 0) { return; }
    pointer.classList.remove("kg-clicking");
    void pointer.offsetWidth;
    pointer.classList.add("kg-clicking");
    await new Promise(function(resolve) { setTimeout(resolve, 240); });
    pointer.classList.remove("kg-clicking");
  }

  function hideTutorialPointer(options) {
    options = options || {};
    var previousState = tutorialPointerState;
    var pointer = document.getElementById("kg_tutorial_pointer");
    var halo = document.getElementById("kg_tutorial_halo");
    if (pointer) {
      pointer.hidden = true;
      pointer.classList.remove("kg-clicking");
    }
    if (halo) { halo.hidden = true; }
    clearTutorialBlockSpotlight();
    tutorialPointerState = options.preserveTarget
      ? {
          target: previousState.target,
          label: previousState.label,
          rect: previousState.rect,
          visible: false
        }
      : {target: null, label: "", rect: null, visible: false};
    document.getElementById("kg_tutorial_target_description").textContent = "";
  }

  function clearTutorialEmphasis(options) {
    inspectionTap = null;
    hideTutorialPointer(options);
    hideNodeTooltip();
    restoreHoveredEdge();
    clearReferenceInspection();
  }

  function tutorialActionIsHover(action) {
    var command = String(action && action.command || "");
    return command === "show-graph-concept-hover" ||
      command === "show-graph-edge-hover";
  }

  function tutorialPointerIsTransientAction(target) {
    target = String(target || "");
    return target.indexOf("control:") === 0 ||
      target === "details:derived-from-show-graph" ||
      target === "details:where-used-show-graph";
  }

  function settleTutorialPointer(target) {
    if (tutorialPointerIsTransientAction(target)) {
      hideTutorialPointer({preserveTarget: true});
    } else {
      refreshTutorialPointerPosition();
      document.getElementById("kg_tutorial_pointer").classList.add("kg-settled");
    }
  }

  function clearTutorialBlockSpotlight() {
    document.querySelectorAll(".kg-tutorial-block-spotlight").forEach(function(block) {
      block.classList.remove("kg-tutorial-block-spotlight");
    });
  }

  function setGuidedTutorialActive(active) {
    document.body.classList.toggle("kg-tutorial-active", Boolean(active));
    [
      "kg_app_header",
      "kg_graph_context_panel",
      "kg_controls",
      "kg_search_section",
      "kg_pane_splitter"
    ].forEach(function(id) {
      var element = document.getElementById(id);
      if (!element) { return; }
      element.inert = Boolean(active);
      if (active) { element.setAttribute("aria-disabled", "true"); }
      else { element.removeAttribute("aria-disabled"); }
    });
    refreshReadingControls();
  }

  function trackInspectionTap(event) {
    if (event.pointerType !== "touch") { return; }
    if (event.type === "pointerdown") {
      inspectionTap = event.isPrimary && canInspect()
        ? {id: event.pointerId, x: event.clientX, y: event.clientY} : null;
      return;
    }
    if (!inspectionTap || inspectionTap.id !== event.pointerId) { return; }
    if (event.type === "pointercancel" ||
        Math.hypot(event.clientX - inspectionTap.x, event.clientY - inspectionTap.y) > 10) {
      inspectionTap = null;
    } else if (event.type === "pointerup") {
      inspectionTap = null;
      var target = document.elementFromPoint(event.clientX, event.clientY);
      if (target && canInspect() && !target.closest(".kg-tutorial-narration")) {
        var link = target.closest("#info_panel") && target.closest(inspectionLinkSelector);
        options.inspection.tap(event, target, link);
      }
    }
  }

  function blockInteractionDuringGuidedTutorial(event) {
    if (!tutorialPlayback.activeRoute || tutorialPlayback.exploring) { return; }
    var target = event.target && event.target.closest
      ? event.target.closest(".kg-tutorial-narration")
      : null;
    if (target) { return; }
    var element = event.target && event.target.closest ? event.target : null;
    var details = element && element.closest("#info_panel");
    if (details && !tutorialPlayback.transitioning) {
      if (event.pointerType === "mouse" && (event.type === "pointerover" || event.type === "pointerout") &&
          element.closest(inspectionLinkSelector) &&
          canInspect()) { return; }
      if (["wheel", "touchstart", "touchmove", "pointerdown", "pointerup"].indexOf(event.type) !== -1) { return; }
      var interactive = element.closest('a, button, input, textarea, select, label, [contenteditable="true"], [role="button"]');
      var readingAction = (!interactive && element.closest("summary")) ||
        element.closest("a.concept-toc-link, button.kg-content-refold");
      if (event.type === "keydown" && (
        (!interactive && ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown", "Home", "End", " "].indexOf(event.key) !== -1) ||
        (readingAction && (event.key === "Enter" || event.key === " "))
      )) { return; }
      if (event.type === "click" || event.type === "dblclick") {
        if (readingAction) { return; }
        if (!interactive) {
          event.stopImmediatePropagation();
          return;
        }
      }
    }
    if (event.type === "keydown" && event.key === "Tab") { return; }
    if (event.type === "keydown" && (event.metaKey || event.ctrlKey || event.altKey)) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
  }

  function tutorialPointerSnapshot() {
    return {
      target: tutorialPointerState.target,
      label: tutorialPointerState.label,
      visible: tutorialPointerState.visible,
      x: tutorialPointerState.rect
        ? tutorialPointerState.rect.x + tutorialPointerState.rect.width / 2
        : null,
      y: tutorialPointerState.rect
        ? tutorialPointerState.rect.y + tutorialPointerState.rect.height / 2
        : null,
      halo: tutorialPointerState.rect ? Object.assign({}, tutorialPointerState.rect) : null
    };
  }

  function tutorialRouteById(tutorialId) {
    return (tutorialData || []).find(function(route) {
      return String(route.tutorial_id) === String(tutorialId);
    }) || (options.personalRouteById ? options.personalRouteById(tutorialId) : null);
  }

  var tutorialCommandsThrough = kgTutorialSequence.commandsThrough;
  var tutorialStepActions = kgTutorialSequence.actions;


  function renderTutorialList() {
    var list = document.getElementById("kg_tutorial_list");
    if (!list) { return; }
    if (!tutorialData || !tutorialData.length) {
      list.innerHTML = '<span class="kg-muted-label">No tutorials in this build.</span>';
      return;
    }
    var categories = [
      {id: "interface", title: "Using PhysicsKG"},
      {id: "physics", title: "Physics routes"}
    ];
    list.innerHTML = categories.map(function(category) {
      var routes = tutorialData.filter(function(route) {
        return route.category === category.id;
      });
      if (!routes.length) { return ""; }
      return '<div class="kg-tutorial-list-group">' + escapeHtml(category.title) + '</div>' +
        routes.map(function(route) {
          return '<button type="button" class="kg-tutorial-select" data-tutorial-id="' +
            escapeHtml(route.tutorial_id) + '" aria-current="false">' +
            '<span class="kg-tutorial-list-title">' + escapeHtml(route.title) + '</span>' +
            (String(route.summary || '').trim() ? '<span class="kg-tutorial-list-summary">' + escapeHtml(route.summary) + '</span>' : '') +
            '</button>';
        }).join("");
    }).join("");
  }

  function selectTutorialIntroduction(tutorialId) {
    var route = tutorialRouteById(tutorialId);
    if (!route) { return; }
    tutorialPlayback.selectedId = String(route.tutorial_id);
    document.querySelectorAll(".kg-tutorial-select").forEach(function(button) {
      button.setAttribute(
        "aria-current",
        String(button.getAttribute("data-tutorial-id")) === tutorialPlayback.selectedId
          ? "true"
          : "false"
      );
    });
    document.getElementById("kg_tutorial_intro_title").textContent = route.title;
    var launchUrl = new URL(window.location.href);
    launchUrl.hash = "";
    launchUrl.searchParams.set("tutorial", route.tutorial_id);
    document.getElementById("kg_tutorial_launch_link").href = launchUrl.href;
    var summary = document.getElementById("kg_tutorial_intro_summary");
    summary.textContent = route.summary || "";
    summary.hidden = !summary.textContent.trim();
    document.getElementById("kg_tutorial_intro_length").textContent =
      String((route.steps || []).length) +
      ((route.steps || []).length === 1 ? " step" : " steps");
    document.getElementById("kg_tutorial_intro").hidden = false;
    if (options.onIntroduction) { options.onIntroduction(route); }
    var voicedStart = document.getElementById('kg_tutorial_start_voice');
    voicedStart.hidden = !route.steps.some(function(step) { return Boolean(step.audio); });
    voicedStart.disabled = Boolean(options.canStart && !options.canStart(route));
  }

  function setTutorialTransitioning(value) {
    tutorialPlayback.transitioning = Boolean(value);
    renderTutorialNarration();
  }

  function renderTutorialNarration(errorMessage) {
    var card = document.getElementById("kg_tutorial_narration");
    if (!card) { return; }
    var route = tutorialPlayback.activeRoute;
    var active = Boolean(route && tutorialPlayback.stepIndex >= 0);
    card.hidden = !active;
    if (!active) { return; }
    var steps = route.steps || [];
    var step = steps[tutorialPlayback.stepIndex];
    document.getElementById("kg_tutorial_first_step_guidance").hidden =
      tutorialPlayback.stepIndex !== 0 || tutorialPlayback.exploring;
    document.getElementById("kg_tutorial_title").textContent = route.title;
    document.getElementById("kg_tutorial_progress").textContent =
      String(tutorialPlayback.stepIndex + 1) + " / " + String(steps.length);
    document.getElementById("kg_tutorial_step_title").textContent = step.title;
    var commentary = document.getElementById("kg_tutorial_commentary");
    replaceTypesetContent(commentary, renderConceptText(step.commentary || ""));
    commentary.hidden = !String(step.commentary || "").trim();
    var error = document.getElementById("kg_tutorial_error");
    if (errorMessage !== undefined) { tutorialPlayback.errorMessage = errorMessage; }
    error.hidden = !tutorialPlayback.errorMessage;
    error.textContent = tutorialPlayback.errorMessage;
    document.getElementById("kg_tutorial_back").disabled =
      tutorialPlayback.transitioning || tutorialPlayback.exploring ||
      tutorialPlayback.stepIndex <= 0;
    document.getElementById("kg_tutorial_next").disabled =
      tutorialPlayback.transitioning || tutorialPlayback.exploring ||
      tutorialPlayback.stepIndex >= steps.length - 1;
    document.getElementById("kg_tutorial_exit").disabled = tutorialPlayback.transitioning;
    var editButton = document.getElementById('kg_tutorial_edit');
    editButton.hidden = !canEditCurrentCard();
    editButton.disabled = tutorialPlayback.transitioning || tutorialPlayback.exploring;
    var exploreButton = document.getElementById("kg_tutorial_explore");
    exploreButton.disabled = tutorialPlayback.transitioning;
    exploreButton.textContent = tutorialPlayback.exploring
      ? "Resume"
      : "Explore";
    positionTutorialNarration();
    if (window.MathJax && MathJax.typesetPromise) {
      MathJax.typesetPromise([commentary]).catch(function(err) {
        console.warn("Tutorial MathJax typesetting failed:", err);
      }).then(function() {
        positionTutorialNarration();
      });
    }
  }

  function positionTutorialNarration() {
    var card = document.getElementById("kg_tutorial_narration");
    if (!card) { return; }
    var exploring = !card.hidden && tutorialPlayback.exploring;
    card.classList.toggle("kg-exploring", exploring);
    var docked = !card.hidden && !exploring && window.matchMedia("(max-width: 850px)").matches;
    document.body.classList.toggle("kg-tutorial-phone-docked", docked);
    if (!docked) {
      document.documentElement.style.removeProperty("--kg-tutorial-dock-height");
    }
    if (card.hidden) { return; }
    card.style.right = "auto";
    if (exploring) {
      var exploreViewport = visualViewportRect();
      card.style.top = "auto";
      card.style.bottom = (Math.max(0, window.innerHeight - exploreViewport.bottom) + 7) + "px";
      card.style.left = "auto";
      card.style.right = "7px";
      return;
    }
    if (docked) {
      var viewport = visualViewportRect();
      var bottomInset = Math.max(0, window.innerHeight - viewport.bottom) + 7;
      card.style.top = "auto";
      card.style.bottom = bottomInset + "px";
      card.style.left = (viewport.left + viewport.width / 2) + "px";
      document.documentElement.style.setProperty(
        "--kg-tutorial-dock-height", (card.offsetHeight + bottomInset + 7) + "px"
      );
      return;
    }
    var anchor = document.getElementById("kg_graph_pane");
    var rect = anchor ? anchor.getBoundingClientRect() : null;
    if (!rect || !rect.width || !rect.height) {
      anchor = document.getElementById("kg_workspace");
      rect = anchor ? anchor.getBoundingClientRect() : null;
    }
    if (!rect || !rect.width || !rect.height) { return; }
    var inset = window.matchMedia("(max-width: 850px)").matches ? 7 : 12;
    card.style.bottom = "auto";
    card.style.left = (rect.left + rect.width / 2) + "px";
    card.style.top = Math.max(
      rect.top + inset,
      rect.bottom - card.offsetHeight - inset
    ) + "px";
    var tooltip = document.getElementById("kg_node_tooltip");
    if (
      tooltip && options.inspection.authoredHoverVisible() &&
      intersectRects(card.getBoundingClientRect(), tooltip.getBoundingClientRect())
    ) {
      card.style.top = (rect.top + inset) + "px";
    }
  }

  function actionPointerTarget(item) {
    if (item.pointer) { return kgTutorialSequence.pointerTarget(item); }
    var action = item.action;
    if (action.command === "open-reading-tree" && action.block) {
      return "details:reading-block:" + action.recipe + ":" + action.block.replace(/^block:/, "");
    }
    return options.suggestPointer(action);
  }

  function canPointAtAction(item, target) {
    return Boolean(item.pointer || (target !== "narration" && resolveTutorialPointerTarget(target)));
  }

  async function playActions(actions, demonstrate) {
    for (var actionIndex = 0; actionIndex < actions.length; actionIndex += 1) {
      var item = actions[actionIndex];
      var point = demonstrate && !kgTutorialSequence.isPause(item);
      var target = actionPointerTarget(item);
      var pointBefore = point && (item.pointer ||
        (tutorialPointerIsTransientAction(target) && canPointAtAction(item, target)));
      if (point) { clearTutorialEmphasis(); }
      if (pointBefore) {
        await moveTutorialPointer(target); await pulseTutorialPointer();
      }
      await executeViewerCommand(item.action, {origin:'tutorial'});
      await nextAnimationFrames(2);
      // Inferred targets such as selected nodes and reading blocks can appear
      // only after the command has opened or framed them.
      if (point && !pointBefore && canPointAtAction(item, target)) {
        await moveTutorialPointer(target); await pulseTutorialPointer();
      }
      if (point && tutorialPointerState.visible) { settleTutorialPointer(target); }
      if (demonstrate && actionIndex < actions.length - 1 && item.pause_ms) {
        await new Promise(function(resolve) { setTimeout(resolve,item.pause_ms); });
      }
    }
  }
  async function restoreFinalEmphasis(step) {
    var item = kgTutorialSequence.finalAction(step);
    if (!item) { return; }
    var target = actionPointerTarget(item);
    var point = step.demonstrate !== false && canPointAtAction(item, target);
    if (point) { await moveTutorialPointer(target); }
    if (tutorialActionIsHover(item.action)) { await executeViewerCommand(item.action,{origin:'tutorial'}); }
    if (point) { settleTutorialPointer(target); }
  }

  async function runTutorialStep(stepIndex, replay) {
    if (
      tutorialPlayback.transitioning || tutorialPlayback.exploring ||
      !tutorialPlayback.activeRoute
    ) { return; }
    var route = tutorialPlayback.activeRoute;
    if (stepIndex < 0 || stepIndex >= route.steps.length) { return; }
    tutorialPlayback.errorMessage = "";
    voicePlayer.prepare(route.steps[stepIndex]);
    setTutorialTransitioning(true);
    clearTutorialEmphasis();
    try {
      if (replay) {
        tutorialPlayback.stepIndex = stepIndex;
        renderTutorialNarration();
        voicePlayer.settled(true, true);
        await replayTutorialCommands(
          tutorialPlayback.baseline,
          tutorialCommandsThrough(route, stepIndex)
        );
        setControlsVisible(false);
        await restoreFinalEmphasis(route.steps[stepIndex]);
      } else {
        var step = route.steps[stepIndex];
        tutorialPlayback.stepIndex = stepIndex;
        renderTutorialNarration();
        var prepare = step.prepare || [];
        for (var index = 0; index < prepare.length; index += 1) {
          await executeViewerCommand(prepare[index], {origin: "tutorial"});
        }
        var actions = tutorialStepActions(step);
        voicePlayer.settled(true, true);
        await playActions(actions, step.demonstrate !== false);
      }
      renderTutorialNarration();
    } catch (error) {
      voicePlayer.suspend();
      voicePlayer.settled(false, false);
      renderTutorialNarration("Card " + (stepIndex + 1) + " stopped: " + String(error.message || error));
    } finally {
      setTutorialTransitioning(false);
    }
  }

  async function startSelectedTutorial(playOptions) {
    playOptions = playOptions || {};
    if (tutorialPlayback.transitioning || tutorialPlayback.activeRoute) { return; }
    var route = tutorialRouteById(tutorialPlayback.selectedId);
    if (!route || !route.steps || !route.steps.length ||
        (options.canStart && !options.canStart(route))) { return; }
    var startIndex = Number.isInteger(playOptions.startIndex) ? playOptions.startIndex : 0;
    if (startIndex < 0 || startIndex >= route.steps.length) { return; }
    tutorialPlayback.errorMessage = "";
    tutorialPlayback.baseline = captureTutorialPresentation();
    tutorialPlayback.activeRoute = JSON.parse(JSON.stringify(route));
    voicePlayer.startRoute(route.steps.some(function(step) { return Boolean(step.audio); }), playOptions.voice);
    tutorialPlayback.exploreSnapshot = null;
    tutorialPlayback.exploring = false;
    tutorialPlayback.stepIndex = -1;
    setControlsVisible(false);
    setGuidedTutorialActive(true);
    if (startIndex > 0) {
      tutorialPlayback.stepIndex = startIndex;
      setTutorialTransitioning(true);
      try {
        await replayTutorialCommands(tutorialPlayback.baseline, tutorialCommandsThrough(tutorialPlayback.activeRoute, startIndex - 1));
        setControlsVisible(false);
      } catch (error) {
        renderTutorialNarration("Could not prepare card " + (startIndex + 1) + ": " + String(error.message || error));
        setTutorialTransitioning(false); return;
      }
      setTutorialTransitioning(false);
    }
    await runTutorialStep(startIndex, false);
  }

  function defaultGuidedTutorial() {
    return tutorialRouteById("using-physicskg") ||
      (tutorialData || []).find(function(route) { return route.category === "interface"; }) ||
      (tutorialData || [])[0] || null;
  }

  async function startTutorialById(tutorialId, playOptions) {
    if (tutorialPlayback.activeRoute || tutorialPlayback.transitioning) { return false; }
    var route = tutorialRouteById(tutorialId);
    if (!route) { return false; }
    selectTutorialIntroduction(route.tutorial_id);
    var dialog = document.getElementById("kg_splash_dialog");
    if (dialog && dialog.open) { dismissSplash(); }
    await startSelectedTutorial(playOptions);
    return Boolean(tutorialPlayback.activeRoute);
  }

  function requestedTutorialId() {
    try {
      return new URL(window.location.href).searchParams.get("tutorial");
    } catch (error) {
      return null;
    }
  }

  function canEditCurrentCard() {
    var route = tutorialPlayback.activeRoute;
    return Boolean(route && options.prepareCardEdit && options.personalRouteById &&
      options.personalRouteById(route.tutorial_id));
  }

  async function exitTutorial() {
    if (tutorialPlayback.transitioning || !tutorialPlayback.activeRoute) { return; }
    voicePlayer.stop();
    setTutorialTransitioning(true);
    await finishTutorial();
  }

  async function editCurrentCard() {
    if (tutorialPlayback.transitioning || tutorialPlayback.exploring || !canEditCurrentCard()) { return; }
    voicePlayer.stop();
    setTutorialTransitioning(true);
    try {
      var route = tutorialPlayback.activeRoute;
      var card = route.steps[tutorialPlayback.stepIndex];
      var edit = await options.prepareCardEdit(route.tutorial_id,card.step_id);
      await finishTutorial(edit);
    } catch (error) {
      voicePlayer.startRoute(route.steps.some(function(step) { return Boolean(step.audio); }));
      voicePlayer.prepare(card); voicePlayer.settled(true, false);
      renderTutorialNarration('Could not edit this card: ' + String(error.message || error));
      setTutorialTransitioning(false);
    }
  }

  async function finishTutorial(cardEdit) {
    voicePlayer.stop();
    var baseline = tutorialPlayback.baseline;
    try {
      clearTutorialEmphasis();
      await restoreTutorialPresentation(baseline);
      tutorialPlayback.activeRoute = null;
      tutorialPlayback.baseline = null;
      tutorialPlayback.exploreSnapshot = null;
      tutorialPlayback.exploring = false;
      tutorialPlayback.stepIndex = -1;
      document.getElementById("kg_tutorial_narration").hidden = true;
      positionTutorialNarration();
    } finally {
      setGuidedTutorialActive(false);
      tutorialPlayback.transitioning = false;
      if (options.onExit) { options.onExit(cardEdit); }
    }
  }

  async function toggleTutorialExploration() {
    if (tutorialPlayback.transitioning || !tutorialPlayback.activeRoute) { return; }
    if (!tutorialPlayback.exploring) {
      voicePlayer.suspend();
      tutorialPlayback.exploreSnapshot = captureTutorialPresentation();
      tutorialPlayback.exploring = true;
      clearTutorialEmphasis();
      setGuidedTutorialActive(false);
      renderTutorialNarration();
      return;
    }
    setTutorialTransitioning(true);
    try {
      tutorialPlayback.exploring = false;
      setGuidedTutorialActive(true);
      renderTutorialNarration();
      await nextAnimationFrames(2);
      await restoreTutorialPresentation(tutorialPlayback.exploreSnapshot);
      var step = tutorialPlayback.activeRoute.steps[tutorialPlayback.stepIndex];
      await restoreFinalEmphasis(step);
      renderTutorialNarration();
      tutorialPlayback.exploreSnapshot = null;
      voicePlayer.prepare(step);
      voicePlayer.settled(true, false);
    } catch (error) {
      tutorialPlayback.exploring = true;
      setGuidedTutorialActive(false);
      renderTutorialNarration(
        "Could not resume the tutorial: " + String(error.message || error)
      );
    } finally {
      setTutorialTransitioning(false);
    }
  }

  function tutorialPlaybackSnapshot() {
    return {
      active: Boolean(tutorialPlayback.activeRoute),
      tutorialId: tutorialPlayback.activeRoute
        ? tutorialPlayback.activeRoute.tutorial_id
        : null,
      selectedId: tutorialPlayback.selectedId,
      stepIndex: tutorialPlayback.stepIndex,
      exploring: tutorialPlayback.exploring,
      transitioning: tutorialPlayback.transitioning
    };
  }

  function initialiseTutorialPlayback() {
    renderTutorialList();
    var defaultRoute = defaultGuidedTutorial();
    var splashStart = document.getElementById("kg_splash_start_tutorial");
    splashStart.hidden = !defaultRoute;
    document.getElementById("kg_tutorials_section").addEventListener("click", function(event) {
      var button = event.target.closest(".kg-tutorial-select");
      if (button) { selectTutorialIntroduction(button.getAttribute("data-tutorial-id")); }
    });
    document.getElementById("kg_tutorial_start").addEventListener("click", function() { startSelectedTutorial({voice:false}); });
    document.getElementById('kg_tutorial_start_voice').addEventListener('click',function() { startSelectedTutorial({voice:true}); });
    document.getElementById("kg_tutorial_back").addEventListener("click", function() {
      runTutorialStep(tutorialPlayback.stepIndex - 1, true);
    });
    document.getElementById("kg_tutorial_next").addEventListener("click", function() {
      runTutorialStep(tutorialPlayback.stepIndex + 1, false);
    });
    document.getElementById("kg_tutorial_explore").addEventListener(
      "click", toggleTutorialExploration
    );
    document.getElementById("kg_tutorial_exit").addEventListener("click", exitTutorial);
    document.getElementById("kg_tutorial_edit").addEventListener("click", editCurrentCard);
    document.getElementById("info_panel").addEventListener("scroll", scheduleReadingPointerRefresh, true);
    splashStart.addEventListener("click", function() {
      if (defaultRoute) { startTutorialById(defaultRoute.tutorial_id); }
    });
  }

  ["pointerdown", "pointermove", "pointerup", "pointercancel"].forEach(function(eventName) {
    document.addEventListener(eventName, trackInspectionTap, {capture: true, passive: true});
  });
  [
    "click", "dblclick", "pointerdown", "pointerup", "touchstart",
    "touchmove", "wheel", "keydown", "input", "change", "submit",
    "pointerover", "pointerout", "focusin", "focusout"
  ].forEach(function(eventName) {
    document.addEventListener(
      eventName,
      blockInteractionDuringGuidedTutorial,
      {capture: true, passive: false}
    );
  });

  return {
    refreshTutorialPointerPosition: refreshTutorialPointerPosition,
    refreshReadingControls: refreshReadingControls,
    tutorialPointerSnapshot: tutorialPointerSnapshot,
    tutorialRouteById: tutorialRouteById,
    selectIntroduction: selectTutorialIntroduction,
    positionTutorialNarration: positionTutorialNarration,
    startTutorialById: startTutorialById,
    requestedTutorialId: requestedTutorialId,
    tutorialPlaybackSnapshot: tutorialPlaybackSnapshot,
    initialiseTutorialPlayback: initialiseTutorialPlayback,
    canInspect: canInspect,
    isGuiding: isGuiding
  };
}
