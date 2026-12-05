# Native tutorial playback

Status: guided learner-facing playback implemented. Route loading and
validation, the shared semantic command interface, transient presentation
snapshot/replay, the Tutorials picker, narration card, semantic pointer,
target halo, block spotlight and temporary exploration are in place. Ordinary
viewer controls are unavailable during guided playback; the learner controls
it with Back, Next, Explore and Exit. The viewer
contains an interface orientation and physics routes on rest energy and time
dilation, all available in
Tools or through a `?tutorial=<tutorial-id>` URL.

Implementation ownership: `guided_tutorial.js` manages playback state and input
locking; `tutorial_targets.js` resolves live controls, blocks and graph hover
targets. The application supplies semantic command execution and a presentation
capture/restore bridge; camera and temporary Fit++ state remain with their own
controllers. See [Architecture](architecture.md) for those boundaries.

For selected-domain builds, subject routes requiring unloaded domains or graph/
block targets are omitted with generator diagnostics. Targets in loaded namespaces
and route syntax are still validated, even when a route is otherwise unavailable.
Common interface routes excluded by declared availability do not add missing
subject dependencies. See [selected-domain builds](missing_domain_builds.md).

## Purpose

PhysicsKG should support curated routes through the live viewer. A route may
teach either the interface (for example, how Context works) or physics (for
example, a path from Lorentz symmetry to electromagnetism). During playback an
animated pointer identifies the relevant control, graph object, or details
block; PhysicsKG performs the corresponding action and displays short authored
commentary. Subject exposition remains in the authored Details blocks: tutorial
dialogue directs attention rather than duplicating the physics.

The route must remain a real PhysicsKG session rather than a recording or a
clone. It therefore adapts to desktop, phone and tablet layouts, current graph
positions, and future editorial changes.

## Design principles

1. **Record meaning, not coordinates.** A route says `select concept X` or
   `set context to Foundations`, never `click at (320, 180)`.
2. **Reuse the viewer model.** Tutorials drive the existing Selection, Context,
   Display scope, Module representation, Details and Camera operations. They do
   not create alternative versions of those operations.
3. **Keep tutorial state transient.** Starting a route snapshots the current
   presentation. Exiting restores it. Playback does not alter notes, study
   attempts, reading marks, saved layouts or any other personal data.
4. **Make every action visible.** A pointer and short click pulse show what the
   route is doing. The resulting UI state remains the authoritative
   explanation.
5. **Prefer self-paced playback.** The learner advances after reading each
   step. Timed autoplay and branching are deliberately deferred.
6. **Build for touch, keyboard and slow devices from the start.** The pointer is
   illustrative rather than the only indication of a target.
7. **Point to the source.** Physics commentary tells the learner what to read or
   notice in an authored block; it does not become a second textbook.

## User experience

### Finding a tutorial

Add **Tutorials** to Tools. Its compact list shows a title, one-sentence
description and approximate length. Tutorials may optionally be grouped as:

- **Using PhysicsKG** — interface orientation;
- **Physics routes** — curated journeys through the knowledge graph.

Selecting a tutorial displays its introduction and a **Start** button. Merely
opening the list changes no viewer state.

The Quick Start dialog launches the default interface route. A stable URL such
as `PhysicsKG.html?tutorial=using-physicskg` starts a named route directly,
allowing the public home page or external material to link to guided playback.
Each route introduction exposes its direct launch link for opening, bookmarking
or copying. The link keeps the viewer's current deployment URL and removes the
current concept/module fragment.

### Playback

A compact narration card remains in a fixed position at the lower edge of the
graph pane.

The card uses a lavender tint, purple commentary and a persistent Guided
tutorial label to distinguish its instructions from teaching content. Every
route's first card explains Next, Explore, Resume and Exit, including
when playback starts through a direct URL. A demonstrated hover tooltip can
move the card to the upper edge to keep the preview readable.
The short physics routes frame their subject module on the first card.
Longer physics routes begin with a quiet introduction.

It contains:

- tutorial title and `step / total`;
- one short heading and commentary;
- **Back**, **Next**, **Explore** and **Exit**.

After a demonstrated action, the arrow becomes highly transparent so it does not
obscure reading; the block highlight remains visible.

The stable card is preferable to commentary which jumps between targets. The
pointer supplies the spatial connection. On a narrow phone the card occupies
a dedicated strip at the bottom of the screen, below both panes. The workspace
reserves its measured height, keeping the existing graph-row sizing and leaving
the remaining area for Details. Explore removes the strip and releases its
reserved space, leaving only a small Resume button over the
workspace. Exit restores the normal workspace. Desktop narration remains an
overlay, with Fit and Reveal accounting for its occupied space. The interface
tutorial expands and fits its module within one card. When the graph is hidden,
desktop narration is anchored to the workspace rather than the absent pane.

Author graph demonstrations in Graph only view so the canvas remains useful on
phones. The thirteen-card interface tour begins at Home, then fits an expanded
module in Graph. One card compares Both, Graph and Details with two seconds
between changes. The tour uses Details to show a graphic and a clarification,
then shows how the reading marker follows a supporting concept in Both.

The temporary Fit++ arrangement notice is suppressed during guided playback,
when manual dragging is unavailable. It reappears during Explore.

A card may contain a sequence of visible semantic actions. Each action can set
a pointer target and a pause before the next action (500 ms by default,
up to 5 seconds when the result needs longer inspection).
The card's teaching point and commentary remain fixed throughout. Navigation
and Explore stay unavailable until all its actions finish. Existing single-action
cards retain their behaviour. Back replays the entire sequence without its
authored pauses; Explore/Resume restores its completed checkpoint, including
Full-tree choices and the temporary Fit++ coordinates.

With **Action visibility** set to **Show**, actions without a recorded target
use the command's suggested target. Selections and reading blocks are
highlighted after the action brings them into view. An unavailable suggested
target leaves the action playable, and an explicit target takes precedence.

For example:

```yaml
actions:
  - action: {command: expand-context-modules}
    pointer: {target: 'control:expand-context'}
    pause_ms: 500
  - action: {command: fit, value: context}
    pointer: {target: 'control:fit'}
  - action: {command: fit, value: context}
    pointer: {target: 'control:fit'}
```

For each visible action:

1. the narration card updates;
2. the target receives a visible halo and an accessible textual name;
3. the pointer moves to it;
4. a brief pulse represents the click or gesture;
5. the semantic action is invoked directly;
6. playback waits for rendering, camera movement and MathJax as applicable;
7. **Next** becomes available.

The action is not implemented by synthesising a click. Pointer animation and
the action are separate: the pointer explains; the viewer command performs.

### Back, exit and exploration

**Back** reconstructs the previous tutorial checkpoint by restoring the route's
initial snapshot and replaying commands silently up to that step. This is safer
than trying to define an inverse for every command.
Replay applies camera fits immediately and lets pane changes settle before the
next command uses the graph's dimensions.

**Exit** restores the pre-tutorial snapshot, including:

- selection and selection URL;
- Context rule and depth;
- Display scope;
- every module's folded or expanded representation;
- Details mode, active block and details scroll position;
- reading-tree depth choices, open occurrences, full-width focus and reading position/synchronisation;
- workspace split;
- camera centre and scale.

It also cancels tutorial highlights and pointer animation. Authored, personal
and temporary layout coordinates are never modified by a route.

Playback is deliberately guided. Details permits vertical and horizontal
scrolling, text selection, Contents links, disclosure toggles and its existing
pinch/Ctrl-wheel text zoom. On a settled card, hover or tap to show read-only
previews for visible concept nodes, module nodes and graph edges, as well as
cross-references and block glossary symbols in Details. The help cursor marks
these targets with a mouse. On touch screens, tap the same target again or tap
elsewhere in the workspace to dismiss its preview. Authored hover demonstrations take priority.
Changing cards, entering Explore or exiting clears the learner's preview.
Other navigation, graph gestures, notes editing, reading ticks and study
answers remain locked until Explore.
The header and graph controls remain inert; Details uses a central event policy
and restores the original enabled/tab state of its controls after playback.
Pointer geometry follows reading scroll and zoom, with Details highlights clipped
to the reading pane. Text zoom remains a reader preference across steps.
Back, Next and Exit control the route; the learner need not guess an action.

**Explore** snapshots the current tutorial checkpoint, removes the
interaction lock and hides tutorial emphasis and narration. Only a small
**Resume** button remains; no narration space is reserved. The
learner may navigate, search and change any presentation
control. **Resume** restores Selection, Context, Display, module
representations, Details and Camera to the saved checkpoint. Notes, question
attempts, reading marks and other personal data created while exploring remain.

Browser Back while a route is active should first exit the tutorial and restore
the snapshot. Tutorial selections do not add browser-history entries.

## Route source format

Routes are authored content and belong under the data root, referenced by
`manifest.yaml`. A nested sequence is clearer in YAML than in several joined
CSV files, so the proposed source is `tutorials.yaml`. It is compiled into the
generated HTML with the other KB data.

Illustrative structure:

```yaml
schema_version: 1
tutorials:
  - tutorial_id: foundations-to-field-theory
    title: From spacetime to field theory
    category: physics
    summary: Follow the foundations used by relativistic field theory.
    sequence: 10
    steps:
      - step_id: begin-with-spacetime
        title: Begin with spacetime
        commentary: >-
          Special relativity starts by replacing separate space and time with
          one geometric structure.
        action:
          command: select
          target: concept:sr.spacetime
        pointer:
          target: graph:concept:sr.spacetime

      - step_id: reveal-foundations
        title: Ask for its foundations
        commentary: >-
          Foundations follows prerequisite, derivation and construction links
          towards the ideas supporting the selection.
        prepare:
          - command: set-display-scope
            value: context
        action:
          command: set-context
          preset: foundations
          depth: one-hop
        pointer:
          target: control:context

      - step_id: inspect-the-definition
        title: Read the definition
        commentary: The details pane develops the selected concept in blocks.
        action:
          command: open-details-block
          target: block:sr.spacetime.definition
        pointer:
          target: details:block:sr.spacetime.definition
```

`prepare` contains unanimated setup needed to make the principal action
meaningful. It should be used sparingly: unexplained state changes make a route
hard to follow. Each step has at most one principal animated action.

Commentary uses the viewer's supported text and MathJax syntax, not arbitrary
HTML.

## Semantic command vocabulary

The first implementation should deliberately expose a small, stable vocabulary:

| Command | Parameters | Existing viewer operation |
| --- | --- | --- |
| `home` | none | restore the standard starting view; recorder route baseline |
| `select` | concept or module semantic ID | normal selection transition, without history |
| `set-display-scope` | `overview`, `full`, `context` | Overview, Context + background, Context only |
| `set-context` | preset and depth | Context rule controls |
| `set-view` | `both`, `graph`, `details` | Workspace panes; preserves reading state |
| `set-module-representation` | module ID and `folded`/`expanded` | normal module representation transition |
| `set-all-module-representations` | `folded`/`expanded` | fold or expand all non-empty modules |
| `expand-context-modules` | none | expand only folded modules representing the current context |
| `fit` | `reveal`, `selection`, `context`, `displayed` | existing Fit operation |
| `open-details-block` | stable block ID; optional `open` and `first_clarification` booleans | open or close and scroll to the block, or its first clarification |
| `open-reading-tree` | recipe; optional concept target, block ID, depth, synchronise and open flags | open/close a tree, support or borrowed block; optionally synchronise its graph |
| `open-study-questions` | optional `open` boolean | open/close and scroll to the selected concept's questions without attempting them |
| `open-details-graphic` | optional `open` boolean | open/close and scroll to the selected concept's graphic |
| `open-details-relationship` | `derived-from` or `where-used`; optional `open` boolean | open/close and frame a relationship section |
| `set-relationship-full-tree` | relationship section and boolean `full_tree` | set the section's Full tree checkbox and refresh its contents |
| `show-relationship-in-graph` | Context preset and full-tree flag | sets context/depth, shows Both if necessary, fits the context after resizing; does not expand or contract |
| `show-graph-concept-hover` | concept ID | show the normal graph-hover preview without selecting |
| `show-graph-edge-hover` | source, relation and target concept IDs | emphasise and preview one visible edge |
| `show-tools-section` | stable section name | open Tools and the named section |
| `search` | query text, including empty | open Search and display matches; empty clears the query |
| `close-search` | none | close Search without changing Selection |
| `wait` | bounded milliseconds | settling pause only, not exposition timing |

Fit++ may be used by a route because its temporary positions are restored on
Back, Explore/Resume and Exit. Note creation, question answering, personal
layout editing and Google Drive actions are also excluded: a tutorial may point
at them and explain them, but must not perform personal-data or authentication
actions.

## Target vocabulary

Pointer targets must also be semantic:

- `control:context`, `control:depth`, `control:fit`, `control:display-scope`;
- `control:module-fold:<module-id>`;
- `control:expand-context`;
- `graph:concept:<concept-id>` or `graph:module:<module-id>`;
- `graph:edge:<source-id>|<RELATION>|<target-id>`;
- `search:concept:<concept-id>` or `search:module:<module-id>`;
- `details:block:<block-id>`;
- `details:reading-tree:<recipe>`, `details:reading-sync:<recipe>`;
- `details:reading-concept:<recipe>:<concept-id>`;
- `details:derived-from-show-graph`, `details:where-used-show-graph`;
- `details:derived-from-full-tree`, `details:where-used-full-tree`;
- `details:heading`, `details:contents`, `details:graphic`, `details:study-questions`;
- `tools:section:<section-name>`;
- `narration` for commentary-only steps.

DOM controls resolve to elements by a central target registry, not selectors
embedded in authored data. Graph targets resolve their current representation
and use vis-network's graph-to-DOM conversion. A concept represented by a folded
module therefore has a valid pointer target. Details targets open the required
container, scroll it into view, and then resolve the resulting element.

If a target is unavailable after its preparation commands, playback stops with
a useful message instead of guessing coordinates or silently skipping an
educational step.

## Playback controller

The tutorial controller is an orchestration layer, not another viewer-state
axis. It owns only:

- active tutorial and step;
- the pre-tutorial snapshot;
- whether a transition is running or paused;
- whether the learner is temporarily exploring, plus that step's snapshot;
- pointer, halo and narration presentation;
- a cancellation token for asynchronous settling.

Viewer operations should be callable through one semantic command interface.
Normal event handlers and the tutorial controller call the same operations with
an origin such as `user`, `history` or `tutorial`. Tutorial origin suppresses
history and personal-data writes but does not fork the behaviour itself.

Every command returns, or can be awaited through, a completion signal. In
particular, selection waits for graph projection and details rendering; fit
waits for the network animation (or immediate camera change on slow devices);
and a details-block command waits for MathJax and scrolling.

## Authoring and recording

The shared player accepts repository-authored routes and local personal drafts
and copies. The authoring extension includes editing, recording several semantic
actions into a card, portable packages and optional human voice narration. New creates a one-card draft in the same editor;
it is not a separate creation workflow.

See [Personal tutorial authoring and voice narration](tutorial_authoring.md) for
the proposed contract, storage compatibility safeguards, compact playback and
staged review gates. This supersedes the earlier developer-only recorder proposal;
the local library, independent copies, card/action editor, rehearsal and recording are implemented
(stages 2–5), including text portability, backups and companion-file sync.
Audio remains planned.

## Validation and compatibility

Generation should reject a route when:

- tutorial or step IDs are duplicated;
- a concept, module or block target is unknown;
- a command or enum value is unsupported;
- a graph object does not belong to the built domain subset;
- a target type is incompatible with its command;
- commentary or required labels are blank.

Sub-domain builds may either omit tutorials whose declared requirements are not
present or fail in strict mode. Each tutorial should declare its required
domains to make that decision explicit.

The route format has its own schema version. Semantic IDs make content routes
resilient to display-ID renumbering and most layout or responsive changes.

## Accessibility and performance

- The narration card is a labelled region; step changes use a polite live
  announcement rather than stealing focus.
- Back, Next and Exit are ordinary keyboard-operable buttons. Left/Right may be
  optional shortcuts when focus is not in a form control; Escape exits.
- The halo, narration and accessible target name carry the meaning; pointer
  motion is decorative.
- `prefers-reduced-motion` uses an immediate pointer relocation and static
  click emphasis.
- Pointer motion uses one compositor transform and no continuous graph redraw.
- A route advances only after the prior command settles. Rapid taps cannot
  queue multiple expensive graph renders.
- On older devices, camera changes inherit the viewer's existing no-animation
  policy.

## Testing strategy

Unit tests should cover schema loading, validation, command dispatch, snapshot
round-tripping and target resolution without launching a browser.

The fast browser lane should use one short synthetic route to verify:

1. opening the tutorial does not change viewer state;
2. Next performs the stated semantic command;
3. pointer and narration identify the resolved target;
4. Back deterministically reconstructs the prior checkpoint;
5. Exit exactly restores the captured state;
6. tutorial actions create no history or personal-data changes;
7. keyboard controls and reduced-motion behaviour work.

One full-data browser test should validate and complete an authored physics
route. The full suite need not replay every route: generation-time validation
provides most coverage without multiplying expensive browser cases.

## Proposed delivery stages

1. **Route schema and validation** — load `tutorials.yaml`, validate stable
   targets and inject routes into the generated viewer; author one short route.
2. **Semantic command interface** — expose the existing transitions to normal
   controls and tutorial playback without changing their behaviour.
3. **Transient presentation state** — capture, restore and deterministically
   replay a route without altering personal data.
4. **Basic playback** — tutorial list, narration card and Back/Next/Exit;
   no animated pointer yet.
5. **Pointer and targeting** — DOM, graph and details target registries, halo,
   click pulse, responsive placement and reduced-motion handling.
6. **First substantive tutorials** — one interface orientation route and one
   physics route, refined on desktop, phone and old iPad. **Implemented.**
7. **Personal authoring and voice** — planned extension with its own staged
   review gates in [Tutorial authoring](tutorial_authoring.md).

## Deferred capabilities

- timed autoplay;
- branching, quizzes or conditional steps;
- resuming tutorial progress across devices;
- route analytics;
- tutorial actions that write personal data.

Personal editing, audio-file import and voice narration are now planned in the
authoring extension rather than indefinitely deferred. The remaining capabilities
can be added without weakening the core semantic route format if later
experience justifies them.
