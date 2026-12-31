# Layout workbench

Open [index.html](index.html) directly in a browser. The workbench runs locally
and needs no viewer build, package install, server, or network access.

1. Pick an example, open a DOT file, or paste DOT and click **Load DOT**.
2. Click a node in **Start** or use the **Anchor** menu to choose the fixed
   node. The workbench immediately fits the anchor and everything reachable
   by following outgoing arrows to any depth. Only this context participates
   in layout and measurements. The menu always lists the full graph, even
   in **Result**. Changing the anchor clears the result and returns to **Start**.
   After dragging nodes in **Start**, use **Save start** to keep the edits or **Reset** to
   restore saved coordinates. Both keep the current anchor.
3. Choose an algorithm and click **Run layout**. Each run starts from the saved
   coordinates. Switching between **Start** and **Result** fits each layout
   independently. Use + and − to zoom and drag the background to pan.
   **Fit** recentres and scales the visible layout to fill the available space.
4. Drag nodes in **Result** to try adjustments and see the measurements
   update live. Switching views keeps the adjustments. **Run layout** replaces
   them with a fresh result from the saved start.
5. Use **Save case** to download the full DOT, all saved starting coordinates (including
   hidden nodes) and current anchor as one JSON file. **Open case** restores
   it for another session.

## Trying incremental layout (C10 and C11)

Choose one of the five **Incremental · C10 / C11** examples at the bottom of the
Example menu. **Before** shows the original C9 layout. **Start** shows the
changed context with the new concepts highlighted in green. **Run layout**
places them. Switch between the three views to compare positions at the same
scale. C11 is selected by default. Choose C10 to compare single-node moves or
C9 for a fresh layout of the changed graph.

| Anchor | Change | Retained | Added |
| --- | --- | ---: | ---: |
| GR-1.6 | Open MATHS-2 | 5 | 3 |
| SR-3.6 | Open SR-1 | 6 | 2 |
| GR-5.6 | Open GR-3 | 12 | 3 |
| SR-6.12 | Open SR-4 and SR-3 | 13 | 7 |
| GR-1.6 | Increase depth from one to two hops | 3 | 6 |

The expansion cases use the mixed examples below. Offsets from the module
centres and the new links were captured in PhysicsKG. The growth case gives
siblings the same starting point below their parent. All five use a fixed
anchor. Save case preserves the previous graph and its coordinates in the
optional `previous` field. Ordinary single-graph cases continue to use C9 by
default. Both incremental algorithms require a previous graph and are excluded from
single-graph benchmarks.

C10 locks retained nodes at their Start positions, including any manual
adjustments. It probes nearby positions for new nodes, then revisits them in
reverse order with all links present. It rejects footprint overlaps and
prefers fewer obstructed edges, then fewer upward links, then lower movement
plus mean incident edge length. Keeping the search local can leave upward
edges and crossings. The movement rows compare retained nodes with Before
and additions with their preferred Start positions, in graph units.

C11 follows C10 with one pass over added nodes. When a single added neighbour
blocks a preferred position, C11 tries shifting that neighbour just far enough
to clear it, by at most one concept radius. It checks both axes and rejects
increases in overlaps, edge hits on shapes, upward edges, crossings, mean
movement or total edge length. Retained nodes stay fixed. To see this, open
SR-6.12 and compare the edge from SR-6.5 to SR-3.5 in C10 and C11.

## Input and measurements

The DOT subset supports a single directed graph, named nodes, directed edge
chains, comments, optional separators, and node or edge attributes. The tool
uses a node's `label` attribute if present and otherwise displays “Node A”
for ID `A`. Use `\n` in a label to start a new line, as in `"SR-1.11\nLight cone"`.
Circles have a radius of 27 graph units. Names wider than two circle diameters
wrap at the word boundary that minimises the wider line. Explicit breaks are
preserved. Automatic wrapping adds at most one line, up to three lines total
including the identifier. Bounds use the widest line and the full label height.
Styling attributes are ignored. Subgraphs, ports, HTML labels and
self-edges are outside the subset. The original 15-node SR example retains
its earlier numbering for comparisons with prior experiments.

The four larger examples are standalone snapshots from the SR and GR
domains. Each follows all outgoing Foundations edges within its own domain
from the named anchor, merging duplicate endpoint pairs. Labels and IDs
come from each domain's `data/nodes.csv`, edges from `data/edges.csv` using
the prerequisite and derivation roles in `data/edges_key.csv`. Coordinates
from each `layout.json` are relative to the anchor, halved and rounded.
SR-5.1 and SR-5.2 use plain names because the workbench does not render TeX.

| Anchor | Example | Nodes | Edges |
| --- | --- | ---: | ---: |
| SR-6.6 | Noether's theorem | 17 | 25 |
| SR-6.12 | Radiation reaction | 35 | 63 |
| GR-5.6 | Einstein field equations | 17 | 24 |
| GR-7.7 | Perihelion precession | 27 | 40 |
| GR-1.6 | Spacetime metric, two hops | 9 | 8 |

The four **Mixed** examples capture Foundations contexts in the viewer before
Fit++. GR-1.6 uses two hops with GR-1 open. SR-3.6, GR-5.6 and SR-6.12 use
three hops with SR-3, GR-5 and GR-4, or SR-6 and SR-5 open respectively.
All other modules are folded. The DOT attribute `module="width height radius"`
stores the normal footprint and corner radius. Positions relative to the
anchor and dimensions use 27 workbench units per 100 viewer units.

The mixed examples are separate from the circle-only benchmark below.
The fixed-grid algorithms still reserve a single slot for a module. Show
bounds displays that slot, while overlap counts use the full module size.

**Show bounds** displays the collision rectangles used for the overlap
count. C5 through C9 use fixed boxes for both Start and Result. Long labels can extend
outside these boxes. Other algorithms use measured boxes that sit halfway
between the original circle-and-label bounds
and the previous Fit++ spacing. Each side and the bottom use 95% of the
original extent plus 15 units, with a minimum of the original extent for
very long labels. The top adds 15 units. Other layouts can leave extra space.

Each algorithm receives the directed graph, the saved positions, the selected
node ID, and rectangular bounds measured from the circle and its label. It
returns a position per node in the same coordinate space.

## Layout algorithms

- **PhysicsKG Fit++** follows the v5.4.0 viewer's placement order. It walks
  outwards from the anchor in hops, traversing edges in either direction.
  Each node contracts towards the nearest placed parent on a shortest path
  until it meets an obstacle. A node inside an obstacle can move outwards.
  The workbench uses its own visible collision boxes and omits viewer zoom,
  folded modules and module footers.
- **Staggered hierarchy (C2)**. Each node sits one rank below
  its deepest parent. Cycles are broken in DOT order. Rows start in their
  original horizontal order, with half the usual vertical separation. Nodes
  spread outwards to clear earlier boxes. A single pass then nudges nodes
  away from unrelated edges, trying the shortest moves first. The anchor
  stays fixed. A nudge cannot create a new circle conflict or upward edge.
  The visible boxes and overlap count include permitted shallow overlaps.
- **Staggered hierarchy with shorter edges (C4)** starts with C2 placement,
  allowing up to 10% overlap when fitting into narrow gaps between obstacles.
  It tries each adjacent pair once, from the top row down and left to right.
  A swap stays only if the total centre-to-centre edge length falls after
  placing all rows again. The usual nudge pass runs once at the end.
  The table shows the final length, including any nudges or manual edits.
- **Grid hierarchy (C5)** starts with the same directed rows and horizontal
  order as C4. It places nodes from the centre out on a regular grid with
  60-unit columns and 75-unit rows. Each occupied slot excludes its eight
  neighbours. Every box is 110 × 120, so swapping two nodes leaves all slots
  intact. One sweep tries adjacent swaps within rows, accepting shorter
  combined incident edges. Finally, the usual nudge pass can move nodes
  off the grid. The anchor stays fixed.
- **Grid hierarchy with centre choice (C6)** starts each row in numeric
  node ID order (for example, SR-1.9 before SR-1.10). Only the final
  translation to the anchor uses the saved coordinates. For
  an even row with a free central slot, compare the normal split with placing
  either middle node in that slot. Choose the shortest combined edges to
  already placed parents, keeping the normal split on ties. The next row
  uses the chosen occupancy. Swapping and nudging then run as in C5.
- **Flexible grid hierarchy (C7)**. Starting
  from C6 including its nudges, try each non-anchor node in numeric order.
  Compare swaps with all other movable nodes and vacant grid positions
  across the current width and up to two rows below the graph. Accept
  the largest reduction in incident edge length that keeps edges pointing
  down and respects the existing collision tolerance. Stop after a pass
  without improvement or eight passes, then nudge again. Width and
  crossings are measured separately and can increase.
- **Flexible grid with horizontal edges (C8)**.
  C7 moves and swaps may now place connected nodes beside one another,
  including on the anchor row. Each horizontal edge must join immediate
  neighbours. A move cannot insert another node between them. There is no
  limit on the number of consecutive horizontal edges.
- **Size-aware grid (C9)** is the experimental default. Concept-only graphs
  follow C8 exactly. Mixed graphs start in C6 row order with C2 spacing.
  Moves and swaps reserve each module’s full rectangle plus half a concept
  radius on each side for arrow clearance. Only concept pairs
  can share padding. If shortening edges and nudging leave a node blocking
  an edge, the remaining passes favour fewer obstructions before length and
  extend the search by one module footprint. The eight-pass limit still applies.

## Benchmark contexts

[Open the archived C8 comparison](benchmark/c8-comparison/comparison.html). The accompanying CSVs and raw timings cover the seven algorithms tested before adding C9.

| Example | Anchors |
| --- | --- |
| Branching | A, B, C |
| Special relativity | SR-1.9, SR-2.3, SR-1.7 |
| Noether's theorem | SR-6.6, SR-4.9, SR-4.3 |
| Radiation reaction | SR-6.12, SR-5.7, SR-6.5 |
| Einstein field equations | GR-5.6, GR-4.4, GR-5.4 |
| GR-7.7 | GR-7.7, GR-3.9, GR-4.7 |
| Spacetime metric | GR-1.6, GR-1.2, MATHS-2.3 |

Across 21 contexts (365 edge instances), C8 produced 114 crossings, 10 circle
hits and 54 blocked edges. C7 produced 133, 13 and 57 respectively. Both
kept every edge downward or level and reproduced all layouts when reflected.
C8 had two visible node overlaps and C7 had none.

## Regenerating the interactive comparison

Run from the repository root with the project's Playwright Chromium environment:

```sh
conda run --no-capture-output -n sr-kg python tools/layout_workbench/benchmark/run.py
```

The command opens the local workbench in headless Chromium, measures
every registered algorithm
on the anchors above and checks the generated offline report. Open the printed
file URL to compare layouts and explore individual measurements.

The ignored `benchmark/results/` directory contains `comparison.html`,
`summary.csv`, `measurements.csv` and `runs.json` (inputs, positions, text
bounds and batch timings). Copy this directory before a fresh run if you
want to keep earlier results. Append `--report-only` to rebuild the report
and CSVs from the last run without repeating the benchmark.

Browser timings exclude rendering and vary with the machine and system load.
The mirror check runs separately from timing in the same browser. The report
uses actual SVG text boxes and circles for cross-algorithm comparisons.
The CSV also includes the workbench's own padded collision measurements.

## Layout tuning

Edit the commented settings at the tops of the two source files and reload
the page. Distances are in graph units unless specified.

- [layout.js](layout.js) defines label and padding geometry.
- [grid_layout.js](../../srkg/viewer_assets/grid_layout.js) supplies the shared
  circle geometry, staggered spacing, grid placement and nudging code for the workbench and viewer.
  C10 and C11 also live here. They take preferred positions and a map of previous
  positions in workbench units. The viewer currently runs C9 for every fresh layout.
  C5 through C9 use `grid` and `gridBox`. Each box dimension must be larger than one
  grid step and smaller than two. Both share the nudging settings in `layers`.
  Its 10% overlap limit applies to
  the smaller box dimension on either axis. The default target clearance is
  the circle radius plus 6 units. Axis moves are capped at twice that distance.
- [fit_plus_plus.js](fit_plus_plus.js) defines the original Fit++ contraction limits.

## Reading the measurements

A horizontal reversal counts once for each pair whose left-to-right order
flips. Ties in either view contribute zero. Sibling order compares the
clockwise order of outgoing neighbours, allowing the group to rotate.
For two children it compares the direction of the shorter turn, ignoring
pairs that started collinear.

The comparison shows mean displacement in graph units, bounding-box overlaps,
upward edges, proper edge crossings, and intersections between clipped straight
edges and other nodes. Circle hits count actual intersections with the circles.
The broader node/label count uses rectangular footprints as a conservative
approximation. Parallel or coincident edges are visible in the
graph but have no separate score here. Layout width and height include labels.

Add a candidate to the algorithm list in `layout.js`. The page and the
measurements will use it through the same position interface. PhysicsKG's
Fit++ integration is tracked separately in issue #75.

Run the standalone tests from the repository root with a recent Node.js:

```sh
node --test tools/layout_workbench/layout.test.js
```
