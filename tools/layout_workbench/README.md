# Layout workbench

Open [index.html](index.html) directly in a browser. The workbench runs locally
and needs no viewer build, package install, server, or network access.

1. Pick an example, open a DOT file, or paste DOT and click **Load DOT**.
2. Drag nodes and click a node or use the **Anchor** menu to choose the fixed
   node. Use **Save start** to keep those edits, or **Reset** to restore the last
   saved coordinates and anchor.
3. Choose an algorithm and click **Run layout**. Each run starts from the saved
   coordinates. Use **Start** and **Result** to toggle at the same zoom. **Fit**
   frames both arrangements when a result is available. Use + and − to zoom
   and drag the background to pan.
4. Use **Save case** to download the DOT, saved coordinates and anchor as one
   JSON file. **Open case** restores it for another session.

## Input and measurements

The DOT subset supports a single directed graph, named nodes, directed edge
chains, comments, optional separators, and node or edge attributes. The tool
uses a node's `label` attribute if present and otherwise displays “Node A”
for ID `A`. Use `\n` in a label to start a new line, as in `"SR-1.11\nLight cone"`.
Bounds use the widest line and the full label height.
Styling attributes are ignored. Subgraphs, ports, HTML labels and
self-edges are outside the subset. The PhysicsKG example includes 15 concepts
from SR-1 and SR-2, their prerequisite and derivation edges, and starting positions
scaled from the authored SR layout.

**Show bounds** outlines each circle and label with the same rectangle used
to count overlaps. Algorithms apply their own spacing to these bounds.
Fit++ reduces the side and bottom extents by 10% and adds clearance for
each pair of nodes.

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
  The port uses the workbench's circle and label bounds and the viewer's
  original clearance constants. Viewer zoom, folded modules and fixed module
  footers can produce different results in PhysicsKG.

The comparison shows mean displacement in graph units, bounding-box overlaps,
upward edges, proper edge crossings, and intersections between clipped straight
edges and other node/label bounds. Counts use rectangular footprints as a
conservative approximation. Parallel or coincident edges are visible in the
graph but have no separate score here. Layout width and height include labels.

Add a candidate to the algorithm list in `layout.js`. The page and the
measurements will use it through the same position interface. PhysicsKG's
Fit++ integration is tracked separately in issue #27.

Run the standalone tests from the repository root with a recent Node.js:

```sh
node --test tools/layout_workbench/layout.test.js
```
