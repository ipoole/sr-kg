# Viewer UI model

Status: implemented, including the [UI simplifications](ui_simplifications_plan.md).
Terms are defined in [Viewer state terminology](viewer_terminology.md).
The [Quick start](viewer_quick_start.md) introduces the controls;
[Viewer behaviour](viewer.md) describes the running interface.

## Independent axes

1. **Selection**: always one concept or module.
2. **Context rule**: relations, directions and a shared depth.
3. **Graph**: Overview, Context + background, Context only or Auto layout.
4. **Module representation**: each module folded or expanded.
5. **View**: Both, Graph or Details.

Selecting a concept in Overview switches Graph to Context + background.
Selecting a module preserves the Graph mode, and selection preserves folding.
Changing View preserves selection, context, camera, layout, splitter and
reading state. In Auto layout, changing context also arranges and fits the graph. Explicit combined actions, such as Show in graph, are labelled as actions.

## Controls

The header groups Tools and Search, View, and Graph. Graph-specific controls are
hidden in Details-only. The graph toolbar groups Context/Depth and Frame/Fit.
Its compact summary counts semantic context concepts; Expand context reveals
folded modules representing those concepts.

| Context | Traversals |
| --- | --- |
| Connections | Every relation, both directions where directed |
| Prerequisites | Outgoing `REQUIRES` |
| Derivation | Outgoing `DERIVES_FROM` and `CONSTRUCTED_FROM` |
| Foundations | Outgoing `REQUIRES`, `DERIVES_FROM`, `CONSTRUCTED_FROM` |
| Uses | Incoming `REQUIRES`, `DERIVES_FROM`, `CONSTRUCTED_FROM` |
| Related | Undirected `RELATED` |
| Custom | Explicit relation/direction choices |

Depth is one hop, two hops, three hops or Transitive. Traversal is cycle-safe. A concept
selection supplies one seed; a module selection supplies every member concept.
The selection and a selected module's members are always in the context.

In both whole-graph modes, the Context relation set filters eligible edges
across the whole graph. Direction and depth determine the context, rather than
restricting that global edge set. Overview puts all eligible objects in
foreground, with coloured edges. Context + background emphasises the context
and subdues the rest. Context only excludes the background. Context counts,
expansion and Fit context remain meaningful in every mode.

## Selection and representation

Graph objects, search, details links and history share one selection transition.
It updates details, context, URL/history and active section, clears inspection,
and preserves View, context rule, folding and saved layout. Outside Auto
layout, it preserves zoom and pans only to
reveal the selected object's representation. Empty-space clicks retain selection;
there is no Clear action.

Module corner buttons, module-detail controls and Tools fold or expand modules.
Semantic context is computed before folded-module substitution. A selected
concept inside a folded module keeps its circular concept face and title within
the module; module selection instead thickens the module boundary. Expanded
modules retain a faint selectable outline. Folding changes representation,
without changing selection or semantic context.

## Camera, details and layout

**Fit context** frames the selection and its context in the three saved-layout
modes. Repeated presses only adjust the camera. **Auto layout** replaces
that button with **Re-layout**. Entering Auto layout or changing the
selection starts a new arrangement. Context and depth changes
keep surviving nodes in place. Re-layout respects manual placements and
integrates newly exposed concepts around the existing graph.
Leaving the mode restores saved positions and fits the context. Home returns
to Overview.

A selection already on screen keeps its graph coordinates as the new anchor.
For an expanded module the first member in numerical order anchors the layout
at the module centre. A fresh one-node layout centres the node. See [Layout](layout.md)
for module expansion and temporary adjustments.

Details use authored individual section folds. Opening or scrolling sections
does not change the graph. A separate Folded reading mode is retired; global
Collapse/Expand sections remains deferred.

Show in graph in Derived from or Where this is used explicitly sets Derivation
or Uses and the section's one-hop/Full-tree depth. It changes Details-only to
Both, sets Frame Context and fits after the panes resize. It preserves Graph
mode, selection and module folding. In Auto layout it arranges the new context.
Synchronise graph enters Auto layout, applies the reading tree's preset and
depth, and expands the modules needed by that context. The graph marks the
current reading position. Changing tree depth keeps shared nodes in place
in Auto layout. Unchecking restores the previous graph mode unless the user
has chosen another mode while synchronised. The context and expanded modules
remain. Changing selection or context cancels any pending fit.
Concept previews and edge inspection are temporary inspection, with explicit
endpoint selection actions; they do not replace the main selection details.

Ordinary browsing locks dragging. Tools → Layouts enables Personal editing,
which saves browser-local positions. Auto layout suspends Personal editing while its
context nodes are temporarily draggable, then restores the previous setting.
View changes never initiate layout changes or automatic fitting.

## Startup and history

Startup selects SR-6 Fields, Matter and Conservation in the full atlas. Other
collections use their configured selection or the first available module or
concept. The default controls are Both, Overview, 2-hop Foundations and Fit
context, with authored module folding and layout editing off. Desktop starts
with a 2:1 graph-to-details split. Initial load fits once. A valid concept link
selects the concept and shows Context + background.
A valid module link retains Overview. Home restores the default selection and
Overview.

Browser Back/Forward and the viewer history buttons retrace selections.
They preserve View, Context rule and module representation. Revisiting a
concept from Overview follows the same transition as selecting it directly.

Tutorials explicitly specify View and Graph. Explore/Resume and Exit restore
presentation snapshots, including graph scope, pane choice, reading state and
camera. Restoring a concept checkpoint preserves its recorded Graph mode.
Personal data is independent of playback and graph presentation.

## Deliberate simplifications

There is no hidden graph scope, null selection, Clear action, separate reading
mode, automatic lens or details-scroll context change, per-relation depth,
automatic temporary expansion, or implicit refit on folding, pane or context
changes. The graph edge filter always follows the Context relation set.
These choices keep controls predictable while allowing explicit shortcuts.
