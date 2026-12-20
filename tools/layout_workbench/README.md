# Layout workbench

Open [index.html](index.html) directly in a browser. The workbench runs locally
and needs no viewer build, package install, server, or network access.

1. Pick an example, open a DOT file, or paste DOT and click **Load DOT**.
2. Click a node in **Start** or use the **Anchor** menu to choose the fixed
   node. The workbench immediately fits the anchor and everything reachable
   by following outgoing arrows to any depth. Only this context participates
   in layout and measurements. The menu always lists the full graph, even
   in **Result**. Changing the anchor clears the result and returns to **Start**.
   After dragging nodes, use **Save start** to keep the edits or **Reset** to
   restore saved coordinates. Both keep the current anchor.
3. Choose an algorithm and click **Run layout**. Each run starts from the saved
   coordinates. Switching between **Start** and **Result** fits each layout
   independently. Use + and − to zoom and drag the background to pan.
   **Fit** recentres and scales the visible layout to fill the available space.
4. Use **Save case** to download the full DOT, all saved coordinates (including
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

| Anchor | Example | Nodes | Edges |
| --- | --- | ---: | ---: |
| SR-6.6 | Noether's theorem | 17 | 25 |
| SR-6.12 | Radiation reaction | 35 | 63 |
| GR-5.6 | Einstein field equations | 17 | 24 |
| GR-7.7 | Perihelion precession | 27 | 40 |

**Show bounds** displays the collision rectangles used by Fit++ and the
overlap count. They sit halfway between the original circle-and-label bounds
and the previous Fit++ spacing. Each side and the bottom use 95% of the
original extent plus 15 units, with a minimum of the original extent for
very long labels. The top adds 15 units. Other layouts can leave extra space.

Each algorithm receives the directed graph, the saved positions, the selected
node ID, and rectangular bounds measured from the circle and its label. It
returns a position per node in the same coordinate space.

- **Compact starting layout** moves nodes toward the anchor in steps that
  keep their bounds clear.
- **Top-down layers** arranges nodes in deterministic layers, breaking cycles
  in input order.
- **PhysicsKG Fit++** ports the v5.4.0 placement algorithm. It follows edges
  in both directions, working outwards from the anchor one hop at a time.
  Each node moves towards its nearest placed shortest-path parent until it
  meets an obstacle. A node starting inside the clearance zone can move
  outwards instead. Disconnected nodes stay at their starting positions.
  PhysicsKG uses different clearance rules and accounts for viewer zoom,
  folded modules and fixed module footers.
- **A · Angular Fit++** visits nodes in Fit++ hop order. It tests directions
  up to 60° either side of the original ray at 15° intervals, considering both
  the contracted point and a halfway point. Each choice is final for that run.
- **A2 · Full ray scan** keeps A's candidates and searches every clear interval
  along each of the nine rays towards the parent, including gaps beyond
  intervening nodes. It checks both ends and the interior of each gap, with
  samples every 20 graph units or closer, capped at 128 steps per gap for
  very large coordinates. It uses the same scoring as A.
- **A3 · Compact sibling order** runs three full scans so early placements
  can close gaps left by later moves. It weights short edges and a small
  footprint more heavily, keeping the same collision rectangles. It favours
  the original clockwise order of each parent's outgoing DOT neighbours.
  The whole group can rotate freely. For two children it favours keeping
  the shorter turn between them clockwise or anticlockwise, ignoring pairs
  that started collinear. The comparison counts affected parents once each.
- **A4 · Progressive scoring** uses A3's three passes and weights. Each pass
  starts with the anchor alone. A placement scores only the candidate, the
  nodes already placed in this pass and all edges between them. Sibling
  order is compared with the saved start for those children only.
- **B · Ordered hierarchy** starts with directed layers. Four alternating
  sweeps align nodes with neighbours above and below, keeping a preference
  for their original horizontal positions. Each row can also swap adjacent
  nodes. The layout packs each row with space for the labels.
- **C · Staggered layers** starts with Top-down layers and halves the vertical
  distance between row centres. It works downwards, spreading each row from
  the centre out to clear earlier rectangles while keeping the original
  left-to-right order. A centre node favours its original side of a parent
  in the preceding row when choosing between two clear positions. Edges
  that skip rows can still pass through intermediate nodes.
- **C2 · Staggered + nudge** runs C unchanged, then visits each non-anchor
  node once. If an unrelated edge comes within 6 units of its circle, it
  tries perpendicular, horizontal and vertical moves in increasing order
  of distance. Moves are limited to twice the target centre clearance.
  A move must clear a conflict without introducing a new one, turning a
  near miss into a circle hit or turning a downward edge upwards. Boxes may
  overlap by up to 10% of the smaller width or height on the corresponding
  axis. The original boxes and overlap count still show these intersections.

A, A2 and B favour fewer left–right reversals, with an extra penalty
for changing sides of the anchor. A through A4 and B penalise overlaps, edge hits,
crossings, edges pointing upwards, incident edges less than 15° apart,
long edges and large layouts. The weights are experimental. A reversal
counts once for each pair whose horizontal order flips between Start and
Result. Pairs tied in either view contribute zero.

The comparison shows mean displacement in graph units, bounding-box overlaps,
upward edges, proper edge crossings, and intersections between clipped straight
edges and other nodes. Circle hits count actual intersections with the circles.
The broader node/label count uses rectangular footprints as a conservative
approximation. Parallel or coincident edges are visible in the
graph but have no separate score here. Layout width and height include labels.

Add a candidate to the algorithm list in `layout.js`. The page and the
measurements will use it through the same position interface. PhysicsKG's
Fit++ integration is tracked separately in issue #27.

Run the standalone tests from the repository root with a recent Node.js:

```sh
node --test tools/layout_workbench/layout.test.js
```
