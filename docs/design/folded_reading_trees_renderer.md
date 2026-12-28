# Folded reading trees: shared viewer implementation

11 November 2026 · stage 3, initially reviewed in a Maths-only build.

The [design](folded_reading_trees_design.md) defines the contract; the
[schema record](folded_reading_trees_schema.md) describes the optional statement
field and existing local/legacy syntax. Canonical authored CSV remains the source.
The standalone paper is retained as a design experiment, not a second viewer.

## Shared block rendering

`viewer.js:renderOwnerContentBlock` adapts an owned block or a tree occurrence
into `content_markup.js:renderContentUnit`. Title, kind and actions lead the
summary, followed by the statement while folded. Opening hides the statement
and shows the body. Missing statements
produce no empty placeholder and are never inferred from body text. Kind tints
apply to the whole box. Local clarifications and personal notes use the same
full-size bold headings and normal body typography, with colour identifying origin.

Both placements use `shared_explanations.js` for the same source body, graphics,
read toggle and note actions. Repeated SVGs have namespaced IDs. Canonical block
IDs remain in read/notes records; occurrence IDs control DOM identity and folding.
The first authored Definition supplies the concept preview.

`content_markup.js` carries reading context through named local clarifications.
Named slots retain canonical local-note scope. A legacy owned-block call within
a generated tree becomes a contribution/source preview, not another recursive
branch. Native legacy sharing remains supported until its authoring migration.
No edges or statements are inferred from those calls.

## Reading-tree controller

`reading_trees.js` owns recipe metadata, independent cards, lazy concept branches,
depth and full-width focus. It receives the actual `computeViewerContext` result;
its available edge IDs exactly match the shared Context algorithm for the loaded
edition. Missing block kinds are skipped and ancestor cycles stop explicitly.

The experimental Detailed teaching tree is a continuous post-order document.
Before descending into unseen foundations, preview the first statement in
teaching order, preferring Definition. Teach each foundation once, in authored
edge order, before returning to the parent. Reserving the section first also
terminates cyclic input. Each section occupies the full reading width.

A single initially open recap before the teaching blocks pairs each immediate
foundation statement with the authored justification for this relationship.
Each foundation name links back to its lesson. Record the originating recap
link per lesson so nested visits can return to the exact referring statement.
Changing depth clears these links. These summaries have no read
state or note controls. Leaves go straight to their teaching blocks. Only the
Derivation tree retains folded concept branches and parent-first order.

The controller captures open occurrences before a same-page refresh, rebuilds
only previously opened paths, then lets the shared renderer restore block/local
state. Programmatic restoration does not move Reading position or detach sync.
Full-width focus moves the same DOM; note editing can rebuild and restore the
focus path. Changing a tree's depth rebuilds only that tree. A first-level concept
has no full-width action; deeper concepts/local clarifications can offer it.

Each card has Depth and Synchronise graph. Synchronisation starts
off. Enabling it keeps Selection at the root, sets the recipe’s Context/depth,
enters Auto layout and reveals its context modules. Depth changes use
incremental placement. Unchecking restores the prior graph mode unless a
subsequent graph mode choice superseded it. Mode changes keep the marker. Details-only
view becomes Both so the map is visible; graph-only view stays unchanged. Only one card
can synchronise. Manual selection/context changes, closing that card or reading
in another unsynchronised tree detach the marker; the graph settings remain.

In the synchronised Detailed teaching tree, the section one third of the way
down the visible reading pane sets the position. Earlier lessons have thin teal
rings. The current lesson or forward summary has a gold ring. A preview leaves
the count at the number of preceding lessons. Scrolling back rewinds the rings.
Folded modules only show the current marker because they may combine earlier
and later lessons. Tutorial framing retains its explicit target. The Derivation
tree continues to follow opened and focused concepts.
Reading position is transient and does not mark content read. Rings are drawn
after graph nodes, separately from selection styling. A folded module represents
an enclosed reading position; its tooltip names the actual concept. No pulsing,
automatic expansion or camera movement follows subsequent Reading-position changes.

Blocks are grouped in recipe-kind order; blocks of the same kind retain their
authored sequence. The native concept view retains its full authored order.
Unread folded blocks have disabled read controls; checked controls can be cleared
while folded. The heading keeps its read checkbox; an identical checkbox appears
in the bottom footer while open. Both use the same canonical record and update
together. End controls fold content back to its heading, preserving descendants
and canonical progress. Folding a focused item first returns it to the enclosing
reading view. This applies to every occurrence of the canonical block. Native
graphics start open with image and caption only; their existing prose and note
anchors remain in the KB, and saved notes still render. Reading occurrences stay
folded. Concept Unfold/Fold all affects only native top-level blocks.

## Compatibility and review

Maths-only generation reads no excluded domain packages and retains the existing
missing-domain warnings. There is no new personal-data storage format. Stable
block IDs and named local slots preserve reading ticks, notes and sync identity.

The initial Tensor transformation law demonstration is now extended across
Maths: every block has a statement, and every concept offers content for both
recipes. The [stage 4 audit](../../domains/math/docs/reading_tree_authoring_review.md)
records the self-contained bodies, removed owned-block calls and reviewed graph
supports. Canonical block IDs and existing local clarification slots are retained.

Focused checks live in `tests/browser/test_reading_trees.py`: graph parity,
folded defaults, missing statements, independent cards, canonical notes/read
ticks through full-width focus, explicit nonspatial synchronisation and detachment.
Legacy sharing and real-Maths MathJax tests remain in their existing files.

Reading trees initially use three hops. Recipe depth choices persist across concept
navigation within the session; Home restores the defaults. Full tree remains an
explicit option, and a boundary offers extension when further support exists.

Guided tutorial checkpoints capture transient tree occurrences, depth preferences,
reading position and full-width focus. Restoring a checkpoint rebuilds the same
occurrence identities without changing canonical notes or read records. The
introductory tutorial uses a semantic open-reading-tree command; it does not
change Selection to move the reading marker.
