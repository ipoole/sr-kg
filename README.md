# PhysicsKG

**An Atlas of Physics Knowledge.** A knowledge-graph study companion for special relativity, classical fields,
general relativity and supporting mathematics. It is primarily aimed at personal
study around Theoretical Minimum level, with an ambition to support a wider
range of backgrounds.

The published [PhysicsKG home page](https://physicskg.org/) introduces the atlas
and links to its [user guide](https://physicskg.org/user-guide.html) and
[privacy policy](https://physicskg.org/privacy.html).

The current data contains 49 SR/classical-field concepts, 56 GR concepts, and
nine supporting mathematics concepts. All three domains now have developed teaching
expositions, including worked derivations, physical intuition, examples, illustrations
and study questions. The collection continues to be reviewed and extended.

The project turns CSV source data into an interactive HTML viewer with searchable
concepts, mathematical teaching content, study questions, foldable topic modules,
relationship exploration, graph-generated reading trees and a unified personal-data profile for notes, layouts,
study progress and reading marks. Self-paced guided tutorials operate the live
viewer with an animated semantic pointer; routes can also be launched directly
with `?tutorial=<tutorial-id>`.

## Setup

Use Python 3.12 or newer and the project conda environment `sr-kg`:

```bash
conda run -n sr-kg python -m pip install -r requirements.txt
```

## Generate and view

From the repository root:

```bash
conda run -n sr-kg python tools/generate_pyvis.py \
  --data-root data --out output/PhysicsKG.html
```

To play or copy built-in narration, serve the viewer and its adjacent
`tutorial-audio/` directory over HTTP. Browsers can block audio requests
when opening the HTML directly from disk. From the repository root, run
`conda run --no-capture-output -n sr-kg python -m http.server 8000 --bind 127.0.0.1 --directory output`
and open [the local viewer](http://127.0.0.1:8000/PhysicsKG.html).

The generated page references
CDN-hosted vis-network assets and MathJax, as well as a relative
`lib/bindings/utils.js` asset; it is not a self-contained offline file.
Generated viewer HTML is an ignored build artifact and is not committed.
Hosted pages use icon sources in `website/` (`favicon.svg`, `favicon-32.png`,
`favicon.ico`, `apple-touch-icon.png`); keep them in sync with the source icons
in `srkg/viewer_assets`. Increment the icon URL version when replacing the artwork.
Locally opened viewer HTML retains embedded icons.
Packaging places website sources at the deployed root, preserving their public URLs.
Public pages declare their preferred `https://physicskg.org/` addresses with
canonical links. `sitemap.xml` lists the public pages and is advertised in
`robots.txt`; submit `https://physicskg.org/sitemap.xml` in Google Search Console
after publishing it. Keep the sitemap aligned with changes to public page URLs.
The published interface tour can be launched directly at
`https://physicskg.org/output/PhysicsKG.html?tutorial=using-physicskg`.

## Study with the viewer

**View** chooses Graph, Details or Both. **Graph** chooses Overview, Context +
background or Context only. Overview shows internal concept edges and summarises
cross-module connections at module boundaries, including expanded modules.
Selection is always retained; startup and Home select SR-5 with 2-hop Derivation
in Overview. Selecting a concept in Overview switches to Context + background;
selecting or expanding a module keeps Overview.
The Context rule remains available for fitting and expansion in every graph mode.
Show in graph fits its context automatically without unfolding modules.

Select a module for an overview and concept list; use its visible corner control
to expand or fold it, or use the header **Search** button to find a concept.
Follow links to explore related material and use browser Back or the floating
**‹ ›** selection-history controls to return.
**Details** shows the complete material, folds its blocks, or hides the pane.
Open **Study Questions** to choose an answer before seeing the worked feedback.
All current questions mark automatically, including calculations; choose
“I don't know” to reveal an answer without guessing. Clear ticks and crosses
show the latest result, and optional graph ticks summarise reading and question
completion. Use **Context** and **Depth** to choose related material, and
**Fit context** to bring that context into view. Choose **Auto layout** to
arrange connected ideas together. Drag nodes to adjust the result, then
use **Re-layout** to integrate concepts from expanded modules.
The responsive viewer is tuned for phones and reduces costly rendering,
animation and eager content work on older or slower devices.

Use **Tools → Quick start → Start guided tutorial** for an automatic orientation, or
choose interface and physics routes under **Tools → Tutorials**.
**Using PhysicsKG** introduces Auto layout and synchronised reading in 14 cards.
**Mass–energy equivalence** explores how heating a box changes its mass.
**Time dilation in ten cards** compares a travelling clock with lab clocks.
All three tutorials include written and recorded narration.
Each introduction offers a direct launch link to bookmark or share. The time
dilation route uses `?tutorial=time-dilation-short`.
During playback PhysicsKG performs the actions. Use **Back**, **Next** and **Exit** to
control playback. Details remains available for scrolling, text zoom, Contents
and clarifications. **Explore** hands control to you, and **Resume** restores
the tutorial view. Choose **Start with voice** for a voiced tutorial. On a
recorded card, the **Voice** checkbox controls playback alongside the actions.

Under **Tools → Tutorials**, choose **New tutorial** or **Make editable copy**.
Give each card a title and add written narration if useful. Use **Record card
actions** to capture viewer actions, pauses and temporary node placements in
Auto layout. **Undo** and **Redo** step through the sequence. To append actions,
redo to the end first. Recording a new action replaces the remaining redo
sequence. **Action visibility** controls whether playback demonstrates the
actions or applies them quietly. **Finish recording** saves the take.

Use **Record voice narration** to record and review a take, or **Advanced → Import
audio file** to attach one. If the card changes after recording, **Voice needs
review** prompts you to check the take. Use **Continue tutorial** to play from
the selected card or **Done** to return to the library. During personal tutorial
playback, **Edit card** opens the current card.

**Export tutorial**, on the tutorial's introduction, downloads one ZIP with all
its cards and recordings. **Import tutorial** defaults to an independent copy
and flags missing references for repair. The repository's
`tools/install_tutorial.py` can install these exports as built-in tutorials.
See [Tutorial authoring](docs/design/tutorial_authoring.md).

See [Viewer behaviour](docs/design/viewer.md) for details presentation, navigation and
personal notes. The **Study** tools keep the latest question results, with
links back to each answered question and controls to reset progress. Teaching
blocks also have a persistent blue read tick. Notes, personal layout, study
results, reading marks and personal tutorials remain local by default; **Tools → Personal data**
downloads or imports a portable ZIP of readable CSV and JSON files with any
recorded narration. If the complete backup fails, **Export study data only**
saves notes, layouts and progress. Use **Export tutorial** to share an individual
tutorial. See the
[Viewer quick start](docs/design/viewer_quick_start.md) for a short introduction.
Use the speech-bubble `+` in a block heading, then choose a paragraph, to add a
note without leaving permanent insertion controls throughout the text. A filled
bubble means that block already has notes. Each concept and module has a
starter **User notes** block after the teaching content. Notes unfold into a
reading view; use **Edit**, then **Done** to return to reading. Mathematics uses
MathJax notation, with **Insert maths** supplying an editable example. Personal
notes do not affect completion ticks. See [Notes and authored content](docs/design/notes_content_unification.md).

An optional Google Drive connection synchronises study data in
`PhysicsKG personal data.zip`. Personal tutorials sync through
`PhysicsKG tutorial library snapshot.json` files, with voice recordings stored
as separate `PhysicsKG audio` attachments. PhysicsKG syncs when you connect,
automatically after changes while connected, and when you choose **Sync now**.
Local storage remains the working copy and the viewer
remains usable without connecting. The project's
public Google OAuth web-client ID is used by default and authorises the
`https://physicskg.org` origin. A different deployment can override it at
build time:

```bash
conda run -n sr-kg python tools/generate_pyvis.py \
  --data-root data --out output/PhysicsKG.html \
  --google-drive-client-id CLIENT_ID.apps.googleusercontent.com
```

The `PHYSICSKG_GOOGLE_DRIVE_CLIENT_ID` environment variable is the equivalent
override. An empty override disables Google Drive controls for a build. See
[Personal data](docs/design/personal_data.md) for the data and synchronisation
model. The public privacy policy is linked from the Personal data controls in
the viewer.

## Validate and test

```bash
conda run -n sr-kg python tools/generate_pyvis.py --data-root data --validate-only
conda run --no-capture-output -n sr-kg python tools/run_tests.py unit
```

Validation errors fail the command; warnings are editorial review prompts.
The test runner saves a separate log under `.test-runs/` with the commit,
command, pytest output, and elapsed time. It reports the result and the
slowest cases when it finishes.

Use `homepage` for public website checks. For focused viewer work, pass
the affected files or node IDs to `focused`:

```bash
conda run --no-capture-output -n sr-kg python tools/run_tests.py homepage
conda run --no-capture-output -n sr-kg python tools/run_tests.py focused tests/browser/test_homepage_macros.py
```

Browser integration tests require Chromium. The synthetic-data lane is also
available during routine viewer work:

```bash
conda run -n sr-kg python -m playwright install chromium
conda run -n sr-kg pytest -q tests/browser -m "not browser_full"
```

Before merging viewer changes, run the full browser lane in addition to the
Python unit checks. It adds repository-data, mobile-emulation and real-MathJax
coverage:

```bash
conda run --no-capture-output -n sr-kg python tools/run_tests.py browser
```

The full browser lane uses three workers. Add `--serial` to run on a machine
with fewer resources or to diagnose timing-sensitive failures.

## Sources and acknowledgements

David Tong's [General Relativity lectures](https://www.damtp.cam.ac.uk/user/tong/gr/grhtml/)
are the principal mathematical reference for the recent MATHS and GR revisions.
The viewer's per-concept References give source and section details, including
references attached to individual blocks. The terrain-survey narrative, numerical
teaching examples, graphics and reading-tree presentation are developed for PhysicsKG.
Other sources are credited in the relevant concepts, including those used for SR.
The website [Acknowledgments](website/acknowledgments.html) also credits the
software projects; [third-party notices](website/third-party-notices.txt) retain
the accompanying licence texts.

## Documentation

- [Documentation index](docs/readme.md): where guidance, drafts and discussion live.
- [Architecture](docs/design/architecture.md): generation stages, browser controller ownership and personal-data boundaries.
- [Viewer behaviour](docs/design/viewer.md): current learner-facing controls and limitations.
- [Personal data](docs/design/personal_data.md): local-first storage, portable archives and Google Drive synchronisation.
- [Google OAuth publication](docs/design/google_oauth_publication.md): public branding, Console settings and release checklist.
- [Release versioning](docs/design/releases.md): product release numbering and its single source of truth.
- [KB schema](docs/design/kb_schema.md): source-file contracts.
- [Domain packages](docs/design/domain_packages.md): ownership, discovery and authoring.
- [Selected-domain builds](docs/design/missing_domain_builds.md): isolated loading, missing-domain warnings and omitted relationships.
- [Modules](docs/design/modules.md) and [layout](docs/design/layout.md): graph behaviour and persistence.
- [Authoring guide](docs/authoring/authoring_guide.md): content workflow, domain builds, diagnostics and graphics review.
- [GitHub Issues](https://github.com/ipoole/sr-kg/issues) tracks bugs, features and content work.

Source content and graphics live in `domains/<domain-id>/`; `data/` holds shared
collection metadata. Shared implementation lives in `srkg/`, command-line tools
in `tools/`, and tests in `tests/`. Run a tool with `--help` for its full options.

## Exact-build publishing

GitHub Pages now deploys the exact locally built and tested website package;
GitHub does not regenerate the viewer. See [Artefact deployment](docs/design/artefact_deployment.md)
for packaging, upload, explicit publication and rollback commands. Pushing source
to main alone no longer publishes the website.

Website sources live only in `website/`; the illustrated user guide is maintained
directly in [website/user-guide.html](website/user-guide.html), with screenshots
in `website/guide/`. The tracked legacy URL page is
`output/interactive_graph.html`. Generated viewers remain locally in ignored
`output/*.html`, and local packages belong in ignored `.deployment/`.

For remote review use `https://physicskg.org/preview/PhysicsKG.html` instead of
GitHack. Release updates preserve the preview; preview updates preserve the
release. Both URLs share browser personal data and Google authorization.
Historical generated files are deliberately retained in Git history: the measured
compressed saving did not justify rewriting it. See the
[storage assessment](docs/published_viewers.md#history-retention-decision).
