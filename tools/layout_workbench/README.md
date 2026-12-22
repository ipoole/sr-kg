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

**Show bounds** displays the collision rectangles used for the overlap
count. C5 and C6 use fixed boxes for both Start and Result. Long labels can extend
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
- **Progressive Fit++ (A4)** uses the same traversal. It searches clear gaps
  along nine rays, including gaps beyond intervening obstacles. Each placement
  scores only the candidate and the nodes already placed in the current pass.
  Three passes use the saved start as the reference for sibling order.
- **Staggered hierarchy (C2)** is the default. Each node sits one rank below
  its deepest parent. Cycles are broken in DOT order. Rows start in their
  original horizontal order, with half the usual vertical separation. Nodes
  spread outwards to clear earlier boxes. A single pass then nudges nodes
  away from unrelated edges, trying the shortest moves first. The anchor
  stays fixed. A nudge cannot create a new circle conflict or upward edge.
  The visible boxes and overlap count include permitted shallow overlaps.
- **Staggered hierarchy with narrow gaps (C3)** also tries centring a node
  between two obstacles before pushing it past the gap. C3 allows up to 10%
  box overlap here as well as during nudging. C2 allows it only during nudging.
- **Staggered hierarchy with shorter edges (C4)** starts with C3 placement.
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

## Why C6 is the preferred candidate

At `bd909df`, we compared all seven algorithms on each example's reachable
graph using these anchors in workbench order:

| Example | Anchors |
| --- | --- |
| Branching | A, B, C |
| Special relativity | SR-1.9, SR-2.3, SR-1.7 |
| Noether's theorem | SR-6.6, SR-4.9, SR-4.3 |
| Radiation reaction | SR-6.12, SR-5.7, SR-6.5 |
| Einstein field equations | GR-5.6, GR-4.4, GR-5.4 |
| GR-7.7 | GR-7.7, GR-3.9, GR-4.7 |

Across 18 contexts (351 edge instances), C6 kept every edge downward
or level and was the only algorithm to reproduce all 18 layouts when
the starting coordinates were reflected horizontally about the anchor.
Compared with C5, circle hits fell from 28 to 14 and crossings from 214
to 196. Mean edge length fell from 192 to 182 units, weighting each
context equally.

The trade-off is visible at SR-6.12. Crossings rose from 87 to 96 while
circle hits fell from 20 to 8. The labels for SR-5.9 and SR-6.7 slightly
overlap there. We accepted that crowding to retain the compact grid.

## Regenerating the interactive comparison

Run from the repository root with the project's Playwright Chromium environment:

```sh
conda run --no-capture-output -n sr-kg python tools/layout_workbench/benchmark/run.py
```

Allow several minutes, particularly for A4 on SR-6.12. The command opens
the local workbench in headless Chromium, measures every registered algorithm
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

- [layout.js](layout.js) defines label and padding geometry and C2–C4 spacing.
- [grid_layout.js](../../srkg/viewer_assets/grid_layout.js) supplies the shared
  circle geometry, grid placement and nudging code for the workbench and viewer.
  C5 and C6 use `grid` and `gridBox`. Each box dimension must be larger than one
  grid step and smaller than two. Both share the nudging settings in `layers`.
  Its 10% overlap limit applies to
  the smaller box dimension on either axis. The default target clearance is
  the circle radius plus 6 units. Axis moves are capped at twice that distance.
  `progressive` controls A4 passes, turns, angle threshold and scoring. Larger
  weights discourage a feature more strongly. Larger length, span or turn
  units reduce their corresponding cost.
- [fit_plus_plus.js](fit_plus_plus.js) defines `contraction` for both Fit++
  variants and `raySampling` for A4. The latter controls how closely each
  gap is sampled and bounds the work for very long rays.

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
