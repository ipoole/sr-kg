/* Graph-generated reading views. Canonical content/personal data stay in the
 * shared block renderer; this controller owns only transient occurrences. */
function kgCreateReadingTrees(options) {
  "use strict";
  var escape = options.markup.escapeHtml;
  var recipes = {
    derivation: {title: "Derivation tree", preset: "derivation",
      statement: "Trace the derivation of {concept} through its supporting concepts, recursively.",
      kinds: ["definition", "derivation"]},
    teaching: {title: "Detailed teaching tree", preset: "foundations",
      statement: "Read from the foundations up to {concept}, one concept at a time.",
      kinds: ["definition", "explanation", "intuition", "example"]}
  };
  var root = null, entries = new Map(), entryIds = new Map(), quietToggles = new WeakMap(), serial = 0, trees = {};
  var previousScope = null, synchronised = null, position = null, activeRecipe = null;
  var preferredDepths = {}, pendingCheckpoint = null;
  var focusStack = [], resumeFocus = [];
  var blockOwners = {};
  Object.keys(options.concepts).forEach(function(id) {
    options.blocks(options.concepts[id]).forEach(function(block) { blockOwners[block.block_id] = id; });
  });
  function tag(name, attrs, body) {
    return "<" + name + Object.keys(attrs || {}).map(function(key) {
      var value = attrs[key];
      return value === undefined || value === null || value === false ? "" :
        " " + key + (value === true ? "" : '="' + escape(value) + '"');
    }).join("") + ">" + (body || "") + "</" + name + ">";
  }
  function label(id) { return options.label(id); }
  function entry(key, spec) {
    var encoded = JSON.stringify(key);
    if (!entries.has(encoded)) {
      var found = Object.assign({id: "kg-reading-" + (++serial), open: false}, spec);
      entries.set(encoded, found); entryIds.set(found.id, found);
    }
    return entries.get(encoded);
  }
  function treeRule(tree) { return {preset: recipes[tree.recipe].preset, depth: tree.depth}; }
  function plan(tree) {
    if (!tree.plan) { tree.plan = options.context(root, treeRule(tree)); }
    return tree.plan;
  }
  function matchingBlocks(id, tree) {
    var blocks = options.blocks(options.concepts[id]);
    return recipes[tree.recipe].kinds.reduce(function(result, kind) {
      return result.concat(blocks.filter(function(block) { return block.kind === kind; }));
    }, []);
  }
  // A forward summary points ahead without advancing to that lesson.
  var previewAt = null;
  function progress() {
    var order = trees.teaching && trees.teaching.order;
    if (synchronised !== "teaching" || !order) { return null; }
    var index = previewAt === null ? order.indexOf(position) : previewAt;
    if (index < 0) { return null; }
    return {step: previewAt === null ? index + 1 : null, total: order.length,
      earlier: order.slice(0, index)};
  }
  function visit(tree, id, preview) {
    if (synchronised && synchronised !== tree.recipe) { detach(); }
    previewAt = preview === undefined ? null : preview;
    activeRecipe = tree.recipe; position = id;
    updateControls();
    options.onPosition();
  }
  function updateControls() {
    var stage = progress();
    document.querySelectorAll(".kg-reading-sync").forEach(function(input) {
      input.checked = input.getAttribute("data-reading-recipe") === synchronised;
    });
    document.querySelectorAll(".kg-reading-position").forEach(function(status) {
      status.textContent = status.getAttribute("data-reading-recipe") === activeRecipe && position
        ? (stage ? (stage.step ? stage.step + " / " + stage.total : "Preview") + " · " : "Reading: ") +
          label(position) : "";
    });
  }
  function detach() {
    previousScope = null;
    synchronised = null; updateControls(); options.onPosition();
  }
  // Explicitly unchecking restores the mode. Navigation and closing the
  // tree only detach its marker, leaving the current graph alone.
  function unsynchronise() {
    var scope = previousScope;
    detach();
    if (scope && scope !== options.graphScope()) options.restoreScope(scope);
  }
  function synchronise(tree) {
    var entering = !synchronised;
    if (entering) previousScope = options.graphScope();
    synchronised = tree.recipe; activeRecipe = tree.recipe; position = position || root;
    var ready = options.onSynchronise(root, treeRule(tree), entering);
    updateControls(); options.onPosition();
    return ready;
  }
  function beginPage(id, panel) {
    resumeFocus = focusStack.map(function(item) { return item.targetId; });
    leaveFocus(true);
    if (pendingCheckpoint && pendingCheckpoint.root === id) {
      var saved = pendingCheckpoint; pendingCheckpoint = null;
      root = id; serial = saved.serial; entries.clear(); entryIds.clear(); trees = {};
      preferredDepths = Object.assign({}, saved.depthChoices);
      Object.keys(saved.depths).forEach(function(recipe) {
        trees[recipe] = {recipe: recipe, depth: saved.depths[recipe], plan: null};
      });
      saved.entries.forEach(function(record) {
        var found = Object.assign({}, record[1]), recipe = found.recipe;
        delete found.recipe; found.tree = trees[recipe];
        entries.set(record[0], found); entryIds.set(found.id, found);
        if (found.kind === "tree") { trees[recipe].entry = found; }
      });
      previousScope = saved.previousScope || null;
      synchronised = saved.synchronised; position = saved.position;
      previewAt = saved.previewAt == null ? null : saved.previewAt;
      activeRecipe = saved.activeRecipe; resumeFocus = saved.focus.slice();
      return;
    }
    if (root !== id) {
      detach(); root = id; entries.clear(); entryIds.clear(); serial = 0; trees = {};
      position = null; activeRecipe = null; resumeFocus = []; previewAt = null;
      return;
    }
    panel.querySelectorAll("details[data-reading-entry]").forEach(function(element) {
      var found = entryIds.get(element.id);
      if (found) { found.open = element.open; }
    });
  }
  function focusButton(targetId, context) {
    if (!context.readingTree || Number(context.readingDepth || 0) < 2) { return ""; }
    return tag("button", {type: "button", "class": "kg-reading-focus-button",
      "data-reading-focus": targetId}, "Read at full width");
  }
  function ownedBlock(id, block, tree, path, depth) {
    var found = entry([root, tree.recipe, path, "block", block.block_id], {kind: "block"});
    var context = options.shared.rootContext(block.block_id, found.id);
    context.rootId = "reading-tree:" + root + ":" + tree.recipe;
    context.steps = path.map(function(edgeId) { return ["edge", edgeId]; }).concat([["block", block.block_id]]);
    context.readingTree = true; context.readingDepth = depth;
    return options.renderBlock(id, block, {id: found.id, context: context, reading: true});
  }
  // A preview is a statement, not another editable or trackable block.
  function conceptStatement(id, tree) {
    var block = matchingBlocks(id, tree).find(function(item) {
      return item.statement && item.statement.trim();
    });
    return block ? options.markup.renderBodyLines(block.statement, "kg-content-statement kg-reading-statement") : "";
  }
  function justification(edge) {
    var source = String(edge.from);
    var verb = options.phrase(edge);
    return tag("div", {"class": "justification"},
      tag("div", {"class": "kg-reading-edge-intro"},
        escape(options.concepts[source].display_id || source) +
        tag("span", {"class": "kg-reading-wide-name"}, " " + options.markup.renderConceptText(options.concepts[source].label || "")) +
        " " + escape(verb) + " this concept because:") +
      (edge.note ? options.markup.renderConceptText(edge.note) :
        tag("span", {"class": "kg-reading-gap"}, "No justification has been authored yet.")));
  }
  function branch(edge, tree, path, ancestors, depth) {
    var id = String(edge.to), cyclic = ancestors.indexOf(id) >= 0;
    var found = entry([root, tree.recipe, path.concat([String(edge.id)]), "concept"],
      {kind: "concept", tree: tree, node: id, path: path.concat([String(edge.id)]),
        ancestors: ancestors.concat([id]), depth: depth});
    var title = cyclic ? escape(label(id)) : tag("button", {type: "button",
      "class": "kg-reading-concept-toggle", "data-reading-toggle": found.id,
      "aria-expanded": found.open ? "true" : "false", "aria-controls": found.id + "-body"},
      tag("span", {"class": "kg-reading-chevron", "aria-hidden": "true"}, found.open ? "▾" : "▸") +
      tag("span", {}, escape(label(id))) + tag("small", {}, "Concept"));
    var body = cyclic ? tag("p", {"class": "kg-reading-boundary"}, "Already on this reading path; cycle stops here.") :
      tag("details", {"class": "kg-reading-concept", id: found.id,
        "data-reading-entry": "concept", "data-reading-node": id, open: found.open},
        tag("summary", {hidden: true}, escape(label(id))) +
        tag("div", {"class": "kg-reading-concept-body", id: found.id + "-body",
          "data-reading-node": id, style: "--reading-indent:" + (depth < 3 ? "0.6em" : "0.15em")},
          focusButton(found.id, {readingTree: true, readingDepth: depth}) +
          tag("div", {"class": "kg-reading-source"})));
    return tag("section", {"class": "kg-reading-concept-container", "data-reading-concept": id,
      "data-reading-edge": String(edge.id)},
      tag("h3", {"class": "kg-reading-concept-title"}, title) +
      justification(edge) + body);
  }
  function recap(id, tree, edges, lessons) {
    if (!edges.length) { return ""; }
    var found = entry([root, tree.recipe, id, "recap"], {kind: "recap", tree: tree, open: true});
    var items = edges.map(function(edge, index) {
      var child = String(edge.to);
      var link = tag("button", {type: "button", id: found.id + "-source-" + index,
        title: "Revisit " + label(child), "data-reading-revisit": lessons.get(child)},
        escape(label(child)));
      return tag("li", {"data-reading-edge": String(edge.id)}, link + conceptStatement(child, tree) +
        (edge.note ? tag("div", {"class": "kg-reading-reason"}, options.markup.renderConceptText(edge.note)) : ""));
    }).join("");
    return tag("details", {id: found.id, "class": "kg-reading-recap", open: found.open},
      tag("summary", {}, "Bringing the foundations together") + tag("ul", {}, items));
  }

  function returnLink(lesson) {
    return lesson.origin ? tag("button", {type: "button", "data-reading-back": lesson.origin.link},
      "↩ Back to " + escape(label(lesson.origin.node))) : "";
  }

  // Emit sibling sections. Reserve a lesson before descending so shared
  // foundations are taught once and even cyclic input terminates.
  function teachingSequence(tree) {
    var lessons = new Map(), parts = [], truncated = false;
    tree.order = [];
    function append(id) {
      if (lessons.has(id)) { return; }
      var lesson = entry([root, tree.recipe, id, "lesson"], {kind: "lesson", node: id});
      lessons.set(id, lesson.id);
      var support = foundations(id, tree);
      truncated = truncated || support.truncated;
      if (support.edges.some(function(edge) { return !lessons.has(String(edge.to)); })) {
        parts.push(tag("aside", {"class": "kg-reading-preview", "data-preview-node": id,
          "data-preview-at": tree.order.length},
          tag("strong", {}, (id === root ? "Our goal · " : "On the way · ") + escape(label(id))) +
          conceptStatement(id, tree)));
        support.edges.forEach(function(edge) { append(String(edge.to)); });
      }
      tree.order.push(id);
      parts.push(tag("section", {id: lesson.id, "class": "kg-reading-lesson",
        "data-reading-node": id, "data-reading-concept": id},
        tag("h3", {"class": "kg-reading-concept-title", tabindex: "-1"}, escape(label(id))) +
        returnLink(lesson) + recap(id, tree, support.edges, lessons) + material(id, tree, [], 0)));
    }
    append(root);
    return parts.join("") + (truncated ? boundary(tree) : "");
  }

  // Follow the text in the upper third of the visible pane. A heading may
  // already have scrolled away while its explanation is still being read.
  var panel = document.getElementById("info_panel"), scrollFrame = 0, jumpTop = null;
  var framing = false;
  panel.addEventListener("scroll", function() {
    if (synchronised !== "teaching" || framing || scrollFrame) { return; }
    scrollFrame = requestAnimationFrame(function() {
      scrollFrame = 0;
      if (synchronised !== "teaching" || framing || focusStack.length || options.inTutorial()) { return; }
      if (panel.scrollTop === jumpTop) { return; }
      jumpTop = null;
      var documentRoot = panel.querySelector(".kg-reading-teaching[open] .kg-reading-root");
      if (!documentRoot || !panel.clientHeight) { return; }
      var bounds = panel.getBoundingClientRect(), header = panel.querySelector(".concept-sticky-header");
      var top = header ? Math.max(bounds.top, header.getBoundingClientRect().bottom) : bounds.top;
      var line = top + (bounds.bottom - top) / 3;
      var area = documentRoot.getBoundingClientRect();
      if (area.top > line) {
        if (area.top < bounds.bottom && (position !== root || previewAt !== 0)) {
          visit(trees.teaching, root, 0);
        }
        return;
      }
      if (area.bottom < top) { return; }
      var sections = documentRoot.children, lo = 0, hi = sections.length;
      while (lo < hi) {
        var mid = (lo + hi) >> 1;
        if (sections[mid].getBoundingClientRect().top <= line) { lo = mid + 1; }
        else { hi = mid; }
      }
      var item = sections[Math.max(0, lo - 1)].dataset;
      var id = item.readingNode || item.previewNode;
      var preview = item.previewNode ? Number(item.previewAt) : null;
      if (id && (position !== id || previewAt !== preview)) { visit(trees.teaching, id, preview); }
    });
  });

  function material(id, tree, path, depth) {
    var blocks = matchingBlocks(id, tree);
    if (!blocks.length) { return tag("p", {"class": "kg-reading-gap"}, "No matching blocks are available."); }
    return blocks.map(function(block) { return ownedBlock(id, block, tree, path, depth); }).join("");
  }
  function foundations(id, tree) {
    var relations = new Set(options.traversals(treeRule(tree)).map(function(traversal) {
      return traversal.relation;
    }));
    var eligible = options.edges.filter(function(edge) {
      return String(edge.from) === id && relations.has(options.relation(edge));
    });
    var allowedIds = plan(tree).edgeIds;
    var allowed = eligible.filter(function(edge) { return allowedIds.indexOf(String(edge.id)) >= 0; });
    return {edges: allowed, truncated: eligible.length > allowed.length};
  }
  function boundary(tree) {
    return tag("p", {"class": "kg-reading-boundary"}, "Further support is beyond this tree’s depth. " +
      tag("button", {type: "button", "data-reading-extend": tree.recipe}, "Extend to full tree"));
  }
  function content(id, tree, path, ancestors, depth) {
    if (tree.recipe === "teaching") { return teachingSequence(tree); }
    var support = foundations(id, tree);
    return material(id, tree, path, depth) + support.edges.map(function(edge) {
      return branch(edge, tree, path, ancestors, depth + 1);
    }).join("") + (support.truncated ? boundary(tree) : "");
  }
  function controls(tree) {
    var depths = [["one-hop", "1 hop"], ["two-hops", "2 hops"], ["three-hops", "3 hops"], ["transitive", "Full tree"]];
    return tag("div", {"class": "kg-reading-controls"},
      tag("label", {}, "Depth " + tag("select", {"data-reading-depth": tree.recipe,
        "aria-label": recipes[tree.recipe].title + " depth"},
        depths.map(function(item) { return tag("option", {value: item[0], selected: tree.depth === item[0]}, item[1]); }).join(""))) +
      tag("label", {}, tag("input", {type: "checkbox", "class": "kg-reading-sync",
        "data-reading-recipe": tree.recipe, checked: synchronised === tree.recipe}) + " Synchronise graph") +
      tag("span", {"class": "kg-reading-position", "data-reading-recipe": tree.recipe, "aria-live": "polite"}));
  }
  function render(id) {
    if (!root || root !== id) { return ""; }
    var cards = Object.keys(recipes).map(function(recipe) {
      var tree = trees[recipe] || (trees[recipe] = {recipe: recipe, depth: preferredDepths[recipe] || "three-hops", plan: null});
      var found = entry([root, recipe, "tree"], {kind: "tree", tree: tree});
      tree.entry = found;
      return tag("details", {id: found.id, "class": "kg-reading-tree kg-reading-" + recipe,
        "data-reading-entry": "tree", "data-reading-recipe": recipe, open: found.open},
        tag("summary", {}, tag("span", {"class": "content-block-title-line"}, escape(recipes[recipe].title) +
            tag("small", {"class": "kg-reading-badge"}, "Reading tree")) +
          tag("span", {"class": "kg-content-statement"},
            escape(recipes[recipe].statement.replace("{concept}", options.concepts[id].label || id)))) +
        tag("div", {"class": "kg-reading-tree-body"}, controls(tree) +
          tag("div", {"class": "kg-reading-root"})));
    }).join("");
    return tag("section", {"class": "kg-reading-trees"},
      tag("h3", {}, "Explore through connected concepts") + cards);
  }
  function hydrate(element) {
    if (!element.open || element.hasAttribute("data-reading-loaded")) { return; }
    var found = entryIds.get(element.id);
    if (!found) { return; }
    if (found.kind === "tree") {
      element.querySelector(":scope > .kg-reading-tree-body > .kg-reading-root").innerHTML =
        content(root, found.tree, [], [root], 0);
    } else if (found.kind === "concept") {
      element.querySelector(":scope > .kg-reading-concept-body > .kg-reading-source").innerHTML =
        content(found.node, found.tree, found.path, found.ancestors, found.depth);
    }
    element.setAttribute("data-reading-loaded", "true");
  }
  function afterRender(panel) {
    var changed;
    do {
      changed = false;
      panel.querySelectorAll("details[data-reading-entry][open]").forEach(function(element) {
        if (!element.hasAttribute("data-reading-loaded")) { hydrate(element); changed = true; }
      });
    } while (changed);
    updateControls();
  }
  function restored(panel) {
    panel.querySelectorAll(".kg-reading-trees details, #kg-reading-focus details").forEach(function(element) {
      quietToggles.set(element, element.open);
    });
  }
  function treeFor(element) {
    var host = element.closest("[data-reading-recipe]");
    return host ? trees[host.getAttribute("data-reading-recipe")] : null;
  }
  function toggled(element) {
    if (!element.isConnected) { return; }
    var tree = treeFor(element);
    if (!tree) { return; }
    var quiet = quietToggles.has(element) && quietToggles.get(element) === element.open;
    quietToggles.delete(element);
    var found = entryIds.get(element.id);
    if (found) {
      found.open = element.open;
      if (found.kind === "recap") {
        if (!quiet) { visit(tree, element.closest(".kg-reading-lesson").dataset.readingNode); }
        if (element.open && !quiet) { options.typeset(element); }
        return;
      }
      if (found.kind === "concept") {
        var toggle = element.parentElement.querySelector(":scope > .kg-reading-concept-title > button");
        if (toggle) {
          toggle.setAttribute("aria-expanded", String(element.open));
          toggle.querySelector(".kg-reading-chevron").textContent = element.open ? "▾" : "▸";
        }
      }
    }
    if (quiet) { return; }
    if (element.classList.contains("kg-reading-tree") && !element.open) {
      if (synchronised === tree.recipe) { detach(); }
      return;
    }
    hydrate(element); afterRender(element); restored(element);
    var owner = blockOwners[element.getAttribute("data-content-block-id") || element.getAttribute("data-content-source-id")];
    var enclosing = element.open && element.hasAttribute("data-reading-node") ? element :
      element.parentElement.closest(".kg-reading-concept[open], .kg-reading-concept-body, .kg-reading-lesson");
    visit(tree, owner || (enclosing && enclosing.getAttribute("data-reading-node")) || root,
      element.classList.contains("kg-reading-teaching") ? 0 : null);
    options.typeset(element);
  }
  function setDepth(tree, depth) {
    leaveFocus(true);
    // Changing depth can remove a recap or change its list of supports.
    if (tree.recipe === "teaching") {
      entries.forEach(function(item) { if (item.kind === "lesson") { delete item.origin; } });
    }
    options.shared.beginPage("concept", root, document.getElementById("info_panel"));
    preferredDepths[tree.recipe] = depth;
    tree.depth = depth; tree.plan = null;
    var element = document.getElementById(tree.entry.id);
    options.clearMath(element.querySelector(".kg-reading-root"));
    element.removeAttribute("data-reading-loaded");
    hydrate(element); afterRender(element);
    visit(tree, root, tree.recipe === "teaching" ? 0 : null);
    if (synchronised === tree.recipe) { synchronise(tree); }
    options.shared.afterRender(element); restored(element); options.typeset(element);
  }
  function focus(targetId, silent) {
    var target = document.getElementById(targetId);
    if (!target) { return; }
    var tree = treeFor(target), panel = document.getElementById("info_panel");
    if (!tree) { return; }
    // Keep a local clarification's canonical note scope and heading/actions
    // together when focusing it; a concept body already contains its blocks.
    var body = target.classList.contains("kg-local-explanation") ? target :
      target.querySelector(":scope > .kg-reading-concept-body, :scope > .kg-content-body");
    if (!body) { return; }
    var marker = document.createComment("reading return");
    body.replaceWith(marker);
    focusStack.push({body: body, marker: marker, targetId: targetId, tree: tree});
    var host = document.getElementById("kg-reading-focus");
    if (!host) {
      host = document.createElement("section"); host.id = "kg-reading-focus";
      host.innerHTML = '<button type="button" class="kg-reading-return">← Return to enclosing reading</button><div class="kg-reading-focus-host"></div>';
      panel.appendChild(host);
    }
    host.setAttribute("data-reading-recipe", tree.recipe);
    host.querySelector(".kg-reading-focus-host").replaceChildren(body);
    panel.classList.add("kg-reading-focus-active");
    if (!silent) { host.querySelector("button").focus(); }
    visit(tree, body.getAttribute("data-reading-node") || blockOwners[target.getAttribute("data-content-source-id")] || root);
    options.typeset(body);
  }
  function returnFocus(silent) {
    var found = focusStack.pop();
    if (!found) { return; }
    found.marker.replaceWith(found.body);
    var host = document.getElementById("kg-reading-focus");
    if (focusStack.length) {
      var previous = focusStack[focusStack.length - 1];
      host.setAttribute("data-reading-recipe", previous.tree.recipe);
      host.querySelector(".kg-reading-focus-host").replaceChildren(previous.body);
    } else {
      if (host) { host.remove(); }
      document.getElementById("info_panel").classList.remove("kg-reading-focus-active");
    }
    if (!silent) {
      var control = document.querySelector('[data-reading-focus="' + options.markup.cssAttributeValueEscape(found.targetId) + '"]');
      if (control) { control.focus(); }
    }
  }
  function leaveFocus(silent) { while (focusStack.length) { returnFocus(silent); } }
  function prepareFold(target) {
    var index = focusStack.findIndex(function(item) {
      return item.targetId === target.id || target.contains(item.marker);
    });
    if (index >= 0) {
      while (focusStack.length > index) { returnFocus(true); }
    }
  }
  function restoreFocus() {
    var saved = resumeFocus.slice(); resumeFocus = [];
    var savedPosition = position, savedRecipe = activeRecipe, savedPreview = previewAt;
    saved.forEach(function(id) { focus(id, true); });
    position = savedPosition; previewAt = savedPreview; activeRecipe = savedRecipe; updateControls();
  }
  function capture() {
    document.querySelectorAll(".kg-reading-trees details, #kg-reading-focus details").forEach(function(element) {
      var found = entryIds.get(element.id);
      if (found) { found.open = element.open; }
    });
    var depths = {}, records = [];
    Object.keys(trees).forEach(function(recipe) { depths[recipe] = trees[recipe].depth; });
    entries.forEach(function(found, key) {
      var record = Object.assign({}, found, {recipe: JSON.parse(key)[1]});
      delete record.tree; records.push([key, record]);
    });
    return {root: root, serial: serial, depthChoices: Object.assign({}, preferredDepths),
      depths: depths, entries: records, previousScope: previousScope, synchronised: synchronised, position: position,
      activeRecipe: activeRecipe, previewAt: previewAt, focus: focusStack.map(function(item) { return item.targetId; })};
  }
  async function openForTutorial(recipe, node, depth, sync, blockId, open) {
    // Pane resizing and scripted scrolling must not override the requested marker.
    framing = true;
    try {
      options.frameTarget(await tutorialTarget(recipe, node, depth, sync, blockId, open));
    } finally {
      jumpTop = panel.scrollTop;
      framing = false;
    }
  }
  async function tutorialTarget(recipe, node, depth, sync, blockId, open) {
    var tree = trees[recipe];
    if (!tree) { throw new Error("Reading tree is unavailable: " + recipe); }
    var card = document.getElementById(tree.entry.id), target = card;
    if (!card.open && recipe === "teaching") { visit(tree, root, 0); }
    card.open = true; tree.entry.open = true; hydrate(card); afterRender(card);
    if (depth && depth !== tree.depth) {
      setDepth(tree, depth); card.querySelector("[data-reading-depth]").value = depth;
    }
    if (node) {
      target = Array.from(card.querySelectorAll(".kg-reading-concept, .kg-reading-lesson")).find(function(item) {
        return item.getAttribute("data-reading-node") === node;
      });
      if (!target) { throw new Error("Reading support is unavailable: " + node); }
      if (target.matches("details")) {
        target.open = true; entryIds.get(target.id).open = true;
        hydrate(target); afterRender(target);
      }
      visit(tree, node);
    }
    if (blockId) {
      target = Array.from(target.querySelectorAll('[data-content-block-id]')).find(function(element) {
        return element.getAttribute('data-content-block-id') === blockId;
      });
      if (!target) { throw new Error('Reading block is unavailable: ' + blockId); }
    }
    if (open === false && target.matches("details")) { target.open = false; var closed = entryIds.get(target.id); if (closed) { closed.open = false; } }
    else if (blockId) {
      target.open = true;
      var opened = entryIds.get(target.id);
      if (opened) { opened.open = true; }
      if (!node) { visit(tree, root); }
    }
    restored(document.getElementById("info_panel"));
    // Quiet programmatic toggles skip the ordinary toggle/typeset handler.
    // Finish the lazy statements before the tutorial measures or frames them.
    await options.typeset(card);
    if (sync === true) { await synchronise(tree); }
    else if (sync === false) { unsynchronise(); }
    if (blockId && open !== false) { return target; }
    return node ? (target.closest(".kg-reading-lesson") || target.parentElement) : card;
  }
  function commandFor(element, open) {
    var tree = treeFor(element);
    if (!tree) { return null; }
    var command = {command:'open-reading-tree', recipe:tree.recipe};
    if (element.hasAttribute('data-reading-depth')) { command.depth = element.value; return command; }
    if (element.classList.contains('kg-reading-sync')) { command.synchronise = element.checked; return command; }
    var found = entryIds.get(element.id);
    if (!found || found.kind === "recap") { return null; }
    var parent = element.closest('.kg-reading-concept, .kg-reading-lesson');
    if (found.kind === 'concept') { command.target = 'concept:' + found.node; }
    else if (found.kind === 'block') {
      if (parent && parent.dataset.readingNode !== root) { command.target = 'concept:' + parent.dataset.readingNode; }
      command.block = 'block:' + element.getAttribute('data-content-block-id');
    }
    if (command.target && Array.from(document.getElementById(tree.entry.id).querySelectorAll('.kg-reading-concept')).filter(function(item) {
      return 'concept:' + item.dataset.readingNode === command.target;
    }).length > 1) { return null; }
    command.open = open;
    return command;
  }
  function moveToReadingItem(item) {
    var lesson = item.closest(".kg-reading-lesson");
    item.focus({preventScroll: true});
    item.scrollIntoView({block: "center"});
    jumpTop = panel.scrollTop;
    visit(treeFor(lesson), lesson.dataset.readingNode);
  }
  function click(event) {
    var back = event.target.closest("[data-reading-back]");
    if (back) {
      var source = document.getElementById(back.dataset.readingBack);
      delete entryIds.get(back.closest(".kg-reading-lesson").id).origin;
      back.remove();
      source.closest(".kg-reading-recap").open = true;
      moveToReadingItem(source);
      return true;
    }
    var revisit = event.target.closest("[data-reading-revisit]");
    if (revisit) {
      var lesson = document.getElementById(revisit.dataset.readingRevisit);
      var record = entryIds.get(lesson.id);
      record.origin = {link: revisit.id, node: revisit.closest(".kg-reading-lesson").dataset.readingNode};
      var previous = lesson.querySelector(":scope > [data-reading-back]");
      if (previous) { previous.remove(); }
      var heading = lesson.querySelector("h3");
      heading.insertAdjacentHTML("afterend", returnLink(record));
      moveToReadingItem(heading);
      return true;
    }
    var toggle = event.target.closest("[data-reading-toggle]");
    if (toggle) {
      var element = document.getElementById(toggle.getAttribute("data-reading-toggle"));
      element.open = !element.open;
      toggle.setAttribute("aria-expanded", String(element.open));
      return true;
    }
    var button = event.target.closest("[data-reading-focus]");
    if (button) { focus(button.getAttribute("data-reading-focus")); return true; }
    if (event.target.closest(".kg-reading-return")) { returnFocus(); return true; }
    button = event.target.closest("[data-reading-extend]");
    if (button) {
      var tree = trees[button.getAttribute("data-reading-extend")];
      setDepth(tree, "transitive");
      document.getElementById(tree.entry.id).querySelector("select").value = "transitive";
      return true;
    }
    return false;
  }
  function change(event) {
    var target = event.target;
    if (target.hasAttribute("data-reading-depth")) {
      setDepth(trees[target.getAttribute("data-reading-depth")], target.value); return true;
    }
    if (target.classList.contains("kg-reading-sync")) {
      var tree = trees[target.getAttribute("data-reading-recipe")];
      if (target.checked) { visit(tree, root, tree.recipe === "teaching" ? 0 : null); synchronise(tree); } else { unsynchronise(); }
      return true;
    }
    return false;
  }
  return {beginPage: beginPage, render: render, afterRender: afterRender, restored: restored, toggled: toggled,
    restoreFocus: restoreFocus, prepareFold: prepareFold, focusButton: focusButton, click: click, change: change, detach: detach,
    graphScopeChanged: function() { previousScope = null; },
    capture: capture, restore: function(checkpoint) { pendingCheckpoint = checkpoint || null; },
    openForTutorial: openForTutorial, commandFor:commandFor,
    reset: function() {
      leaveFocus(true); detach(); root = null; position = null; activeRecipe = null;
      entries.clear(); entryIds.clear(); trees = {}; preferredDepths = {}; pendingCheckpoint = null; resumeFocus = [];
    },
    snapshot: function() { return {root: root, synchronised: synchronised, position: position, progress: progress(),
      activeRecipe: activeRecipe, focusDepth: focusStack.length}; }};
}
