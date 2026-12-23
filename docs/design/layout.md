# Layout

## One global layout

Concepts have absolute graph-space coordinates and modules have persistent
anchors. Camera position, zoom, selection and visibility are separate from
layout.

Moving a concept changes its position without recalculating its module anchor.
Moving a folded module translates its members together. Folding and expansion
preserve coordinates; visible module boxes follow member and label bounds.
There is no automatic repacking or recentering after manual edits.

## Published defaults and generated fallbacks

The published layout is versioned in `data/layout.json`; its file contract is in
the [schema](kb_schema.md#layoutjson). Missing positions are resolved in order:

1. Generate module anchors from the structural module DAG.
2. Apply published anchors.
3. Place missing concepts in compact module-local islands around those anchors.
4. Apply published concept coordinates.

Local placement puts prerequisites below dependent concepts. Dependency rank
sets vertical position; authored member order breaks horizontal ties and wide
ranks wrap. Cross-module and non-structural edges do not distort an island.
Module-free library fixtures use a compact grid. These are deterministic
fallbacks, not a runtime reflow policy.

## Explicit editing

Dragging is disabled during ordinary browsing. **Tools → Layouts → Edit personal
layout** enables it; moves are saved as browser-local overrides. Editing is
independent of Full graph or Context-only display; Hidden display cannot be
edited. Changing display never automatically fits the camera.

**Auto layout** uses the size-aware C9 layout around a fixed anchor. Folded
modules keep their footprint with half a concept radius of extra clearance
on each side for arrows. Users can drag nodes to refine the temporary layout.
Changing selection or the context preset
starts a new layout. Depth changes retain the surviving nodes and use C11
to place additions near their connected neighbours. The camera pans only
as needed and zooms out only if the new extent requires it.

Re-layout keeps individually dragged nodes fixed for as long as they remain
in this context. It uses C9 to suggest positions for the other nodes and C11
to fit them around the fixed nodes. Leaving and re-entering Auto layout
clears manual adjustments.

Opening a fitted module exposes all its members at their relative layout
positions. Other members appear faded and selectable alongside the context.
Only internal background edges matching the active relationship filter appear.
Dragging the frame or any member carries the whole group. Folding restores the
box at its current centre. Re-layout drops the open boundaries and local
background. In this case C11 keeps all surviving representatives fixed and
uses the exposed concepts’ live positions as preferences. A group drag
guides placement without fixing every member in place.

While Auto layout is active, personal editing is suspended. Leaving the mode
restores saved coordinates and the previous editing setting.

## Personal persistence and publication

Browser-local overrides save Personal edits relative to the published layout and
survive reload. They form part of the unified [personal-data](personal_data.md)
profile and archive. They exclude camera, selection, display and Fit++ changes.
A published-revision mismatch displays a keep-or-reset warning under
**Tools → Layouts**. Existing personal positions are applied immediately;
the warning does not block their use pending a decision.

The layout controls export a complete repository-compatible layout keyed by
stable semantic IDs, or reset personal overrides to the published defaults.
Publishing is a separate repository action: validate the export and update the
published revision when adopting it. Browser editing never writes source files.

## Future plans

Separate layouts for different contexts remain deferred. Automatic repacking
would need an explicit interaction that preserves deliberate edits.
