# Modules

## Authored structure

Modules are stable teaching topics, each owned by one domain. Every concept has
one primary module in that domain. Explicit supports connect modules to useful
concepts or modules without changing ownership. Modules have their own ordered
content and detail pages. File contracts live in the [schema](kb_schema.md).

Membership is authored, not computed by the viewer. Partition analysis helps
review boundaries, but numerical cohesion does not guarantee a good teaching
topic. The adopted SR grouping keeps spacetime, particle mechanics, action,
electromagnetic structure, and field dynamics coherent; GR separates foundational
geometry, connections, curvature, matter equations, and applications.

## Ordering and diagnostics

Structural relations are `REQUIRES`, `DERIVES_FROM`, and `CONSTRUCTED_FROM`.
Edges point from dependent to prerequisite. Fundamental-first numbering reverses
that direction, using a stable topological order with authored member order as
the tie-breaker. Strongly connected concepts are grouped and flagged for review.
Display IDs identify the domain, module and member position; semantic IDs remain
stable when ordering changes.

Diagnostics check the contracted module graph for cycles, same-domain module
sequence against dependencies, and member order against internal prerequisites.
Cross-domain dependencies participate in cycle checks but do not compare domain-
local sequence values. These checks guide editorial review. A direct dependency
can carry meaning even when another path connects the same concepts; transitive
reduction must not silently remove that meaning.

## Folding and navigation

A folded module represents its members as one selectable graph object. Its
page remains accessible; expanding reveals concepts in place. Internal edges
are hidden while folded, and boundary edges retain the underlying concept links.
A native `+` control at a folded module's top-right corner expands it; a `−`
control at the corresponding corner of its expanded boundary folds it again.
In Context only with a concept selected, the `−` controls are hidden with the
expanded boundaries. Visible folded modules still offer their `+` controls.
These controls work consistently with mouse, touch and keyboard. Global
expand/collapse controls provide the same operations in bulk.

The viewer separates preferred folding from effective representation. Navigation
to a concept does not change folding: if its module is folded, the selected
concept's circular face and title replace the module artwork while the module
footer remains. Authored defaults initialise preferences. Selection may be a
concept, a module, or nothing; relationship details are temporary inspection.

Folded boxes follow the bounds of their concepts and labels. Folding changes
representation rather than stored coordinates. Movement and persistence follow
the [layout contract](layout.md).

Module artwork is optional. When present, a landscape icon occupies the upper
part of the folded box and a smaller title and concept count sit below it. The
box still follows the expanded member footprint: artwork never changes authored
positions, anchors, edge endpoints or persistence. Modules without artwork keep
the centred text presentation, so small modules need not carry graphics. While
a contained concept is selected, its standard circular face and title occupy
the upper area regardless of whether the module has authored artwork.

## Boundary edges

The viewer projects concept edges onto visible objects and aggregates links
across folded boundaries. A single relation retains its colour; mixed relations
use a neutral summary. Hover and relationship details expose the concrete links
so folding does not erase their meaning. No separate authored module-edge graph
is required.

In Full graph, the active Context relation set filters eligible edges before
boundary aggregation. With no selection all eligible edges keep their relation
colours; with a selection, reached context edges keep their colours and the
remaining eligible edges become light grey. Context-only display omits the
background. Folding changes only representation: a reached concept in a folded
module is represented by that module, without automatic expansion. This display
policy does not remove relationships from the KB or its detail pages.

## Future plans

Nested modules, overlapping ownership and automatic distant-module folding remain
deferred until a clear teaching need and usable navigation model justify them.
