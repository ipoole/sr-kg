"""HTML asset injection for the generated viewer.

This module owns the Python side of the browser application shell layered on
top of PyVis: it loads static viewer assets, serializes graph/concept data, and
inserts everything into the generated PyVis document. Browser behaviour lives
in ``srkg/viewer_assets`` so CSS and JavaScript can be reviewed independently.
"""

import base64
import json
import re
from datetime import date
from pathlib import Path
from html import escape as html_escape

from srkg.tutorial_contract import authoring_contract
from srkg.branding import PRODUCT_NAME, PRODUCT_TAGLINE, PRODUCT_TITLE, PRODUCT_VERSION

from srkg.config import (
    CONTENT_READ_PROGRESS_STORAGE_KEY,
    EDGE_HOVER_WIDTH,
    GLOBAL_LAYOUT_STORAGE_KEY,
    INFO_PANEL_FONT_SIZE_PX,
    INFO_PANEL_MOBILE_FONT_SIZE_PX,
    INFO_PANEL_TABLET_FONT_SIZE_PX,
    INFO_PANEL_TABLET_WIDTH_MAX_PX,
    INFO_PANEL_TABLET_WIDTH_VIEWPORT_PERCENT,
    INFO_PANEL_TEXT_ZOOM_MAX_PX,
    INFO_PANEL_TEXT_ZOOM_MIN_PX,
    INFO_PANEL_WIDTH_MAX_PX,
    INFO_PANEL_WIDTH_MIN_PX,
    INFO_PANEL_WIDTH_VIEWPORT_PERCENT,
    NODE_LABEL_FONT_SIZE,
    NODE_LABEL_FONT_WEIGHT,
    NODE_LABEL_HIDE_BELOW_PX,
    NODE_LABEL_WIDTH,
    PERSONAL_DATA_DEVICE_STORAGE_KEY,
    PERSONAL_DATA_STORAGE_KEY,
    STUDY_PROGRESS_STORAGE_KEY,
    USER_NOTES_STORAGE_KEY,
)

ASSET_DIR = Path(__file__).with_name("viewer_assets")
VIEWPORT_META = '<meta name="viewport" content="width=device-width, initial-scale=1">'
MATHJAX_ASSET = """
<script>
  window.MathJax = {
    loader: {load: ['[tex]/html']},
    tex: {
      packages: {'[+]': ['html']},
      inlineMath: [['\\\\(', '\\\\)']],
      displayMath: [['\\\\[', '\\\\]']],
      processEscapes: true,
      macros: {
        coloneqq: "\\\\mathrel{:=}"
      }
    },
    svg: {
      fontCache: 'global'
    }
  };
</script>
<script defer src="https://cdn.jsdelivr.net/npm/mathjax@3/es5/tex-svg.js"></script>
"""

_BOOTSTRAP_JAVASCRIPT = re.compile(
    r"\s*<script\b[^>]*\bsrc=[\"'][^\"']*bootstrap(?:\.bundle)?(?:\.min)?\.js"
    r"[^\"']*[\"'][^>]*>\s*</script>",
    re.IGNORECASE,
)


def require_html_marker(html_text: str, marker: str) -> None:
    """Fail clearly if PyVis output no longer contains an injection marker."""
    if marker not in html_text:
        raise ValueError(f"Generated PyVis HTML is missing expected marker: {marker}")


def inject_controls(
    html_text: str,
    concept_data: dict[str, dict[str, object]],
    edge_key: dict[str, dict[str, str | bool]],
    view_title: str,
    module_data: dict[str, dict[str, object]] | None = None,
    published_layout: dict[str, object] | None = None,
    tutorial_data: list[dict[str, object]] | None = None,
    google_drive_client_id: str = "",
    domain_data: list[dict[str, object]] | None = None,
    figure_data: dict | None = None,
    symbol_data: tuple[dict[str, str], ...] = (),
    homepage_macros: dict[str, list[dict[str, object]]] | None = None,
) -> str:
    """Inject the viewer shell, assets, and serialized data into PyVis HTML."""
    for marker in ("<head>", "</head>", "<body>", "</body>"):
        require_html_marker(html_text, marker)

    # PyVis includes Bootstrap JavaScript for its optional configuration UI.
    # PhysicsKG does not instantiate those widgets, so parsing/executing it is
    # pure startup cost. Keep the small CSS dependency used by PyVis markup.
    html_text = _BOOTSTRAP_JAVASCRIPT.sub("", html_text)

    css = _style_tag(_render_template("viewer.css", _css_replacements()) + _asset_text("viewer_dark.css"))
    product_logo_uri = "data:image/svg+xml;base64," + base64.b64encode(
        _asset_text("favicon.svg").encode("utf-8")
    ).decode("ascii")
    controls = _render_template(
        "controls.html",
        {
            "__TITLE_HTML__": f'<div id="kg_view_title">{html_escape(view_title)}</div>',
            "__VIEW_TITLE__": html_escape(view_title),
            "__PRODUCT_NAME__": html_escape(PRODUCT_NAME),
            "__PRODUCT_TAGLINE__": html_escape(PRODUCT_TAGLINE),
            "__PRODUCT_VERSION__": html_escape(PRODUCT_VERSION),
            "__RELEASE_HISTORY_HTML__": _release_history_html(),
            "__PRODUCT_LOGO_URI__": product_logo_uri,
        },
    )
    js = "".join(_script_tag(_asset_text(name)) for name in (
        "layout_geometry.js",
        "grid_layout.js",
        "global_layout.js",
        "graph_camera.js",
        "graph_palette.js",
        "svg_dark_paint.js",
        "graph_presentation.js",
        "content_markup.js",
        "interactive_figures.js",
        "symbol_glossary.js",
        "shared_explanations.js",
        "reading_trees.js",
        "details_view.js",
        "study_controller.js",
        "notes_controller.js",
        "personal_data_controller.js",
        "tutorial_targets.js",
        "tutorial_sequence.js",
        "tutorial_audio_player.js",
        "guided_tutorial.js",
        "tutorial_store.js",
        "tutorial_editor_model.js",
        "tutorial_action_editor.js",
        "tutorial_recorder.js",
        "tutorial_capture_targets.js",
        "tutorial_voice.js",
        "tutorial_library.js",
        "context_layout.js",
        "graph_model.js",
        "vis_network_adapter.js",
        "csv.js",
        "module_geometry.js",
        "personal_data.js",
        "text_zip.js",
        "tutorial_portable.js",
        "tutorial_sync.js",
        "personal_data_archive.js",
        "personal_data_sync.js",
        "personal_data_google_drive.js",
    )) + _script_tag(
        _render_template(
            "viewer.js",
            {
                "__CONCEPT_DATA__": _json_for_script(concept_data),
                "__FIGURE_DATA__": _json_for_script(figure_data or {}),
                "__FIGURE_MODELS__": _figure_models(figure_data or {}),
                "__SYMBOL_DATA__": _json_for_script(symbol_data),
                "__MODULE_DATA__": _json_for_script(module_data or {}),
                "__PUBLISHED_LAYOUT__": _json_for_script(published_layout or {
                    "schema_version": 1,
                    "revision": "unpublished",
                    "concepts": {},
                    "modules": {},
                }),
                "__TUTORIAL_DATA__": _json_for_script(tutorial_data or []),
                "__HOMEPAGE_MACROS__": _json_for_script(homepage_macros or {}),
                "__EDGE_KEY__": _json_for_script(edge_key),
                "__VIEWER_CONFIG__": _json_for_script(
                    _viewer_runtime_config(google_drive_client_id, domain_data=domain_data, relations=edge_key)
                ),
            },
        )
    )

    identity = _product_head_html()
    if 'name="viewport"' not in html_text and "name='viewport'" not in html_text:
        identity = VIEWPORT_META + "\n" + identity

    # PyVis emits body-only <center>/<h1> markup inside its nominal head.
    # The HTML parser closes the head there, so identity links appended before
    # </head> actually land in the body and browser chrome may ignore them.
    # Keep encoding inside the browser's initial sniffing window, ahead of the
    # embedded local-file icons (which are much larger than that window).
    html_text = html_text.replace('<meta charset="utf-8">', "", 1)
    appearance = _script_tag(_asset_text("appearance.js"))
    html_text = html_text.replace("<head>", '<head>\n<meta charset="utf-8">\n' + appearance + identity, 1)
    head_assets = MATHJAX_ASSET + "\n" + css
    html_text = html_text.replace("</head>", head_assets + "\n</head>")
    html_text = html_text.replace("<body>", "<body>\n" + controls)
    html_text = html_text.replace("</body>", js + "\n</body>")
    return html_text


def _product_head_html() -> str:
    """Return standalone document identity metadata, including its favicon."""
    favicon_svg = base64.b64encode(
        _asset_text("favicon.svg").encode("utf-8")
    ).decode("ascii")
    favicon_png = base64.b64encode(_asset_bytes("favicon-32.png")).decode("ascii")
    touch_icon = base64.b64encode(_asset_bytes("apple-touch-icon.png")).decode("ascii")
    local_icons = _json_for_script({
        "kg_favicon_svg": "data:image/svg+xml;base64," + favicon_svg,
        "kg_favicon_png": "data:image/png;base64," + favicon_png,
        "kg_touch_icon": "data:image/png;base64," + touch_icon,
    })
    return (
        f"<title>{html_escape(PRODUCT_TITLE)}</title>\n"
        '<link rel="canonical" href="https://physicskg.org/output/PhysicsKG.html">\n'
        f'<meta name="application-version" content="{html_escape(PRODUCT_VERSION)}">\n'
        '<link id="kg_favicon_png" rel="icon" type="image/png" sizes="32x32" '
        'href="/favicon-32.png?v=1">\n'
        '<link id="kg_favicon_svg" rel="icon" type="image/svg+xml" sizes="any" '
        'href="/favicon.svg?v=1">\n'
        '<link id="kg_touch_icon" rel="apple-touch-icon" sizes="180x180" '
        'href="/apple-touch-icon.png?v=1">\n'
        # Hosted icons must be fetchable by browser UI outside the page context.
        # Keep copied/local HTML usable without its neighbouring asset files.
        '<script>\n'
        'if (location.protocol === "file:") {\n'
        f'  var kgLocalIcons = {local_icons};\n'
        '  Object.keys(kgLocalIcons).forEach(function (id) {\n'
        '    document.getElementById(id).href = kgLocalIcons[id];\n'
        '  });\n'
        '}\n</script>'
    )


def _release_history_html() -> str:
    entries = json.loads(_asset_text("release_history.json"))
    items = []
    for entry in entries:
        version = html_escape(entry["version"])
        published = html_escape(entry["date"])
        display_date = date.fromisoformat(entry["date"]).strftime("%d.%m.%Y")
        summary = html_escape(entry["summary"])
        items.append(
            f'<li><strong>v{version}</strong> '
            f'<time datetime="{published}">{display_date}</time><p>{summary}</p></li>'
        )
    return '<ol class="kg-release-history">' + "".join(items) + '</ol>'


def _asset_text(name: str) -> str:
    """Read a viewer asset from the package-local asset directory."""
    return (ASSET_DIR / name).read_text(encoding="utf-8")


def _asset_bytes(name: str) -> bytes:
    """Read a binary viewer asset from the package-local asset directory."""
    return (ASSET_DIR / name).read_bytes()


def _render_template(name: str, replacements: dict[str, object]) -> str:
    text = _asset_text(name)
    for placeholder, value in replacements.items():
        text = text.replace(placeholder, str(value))
    return text


def _json_for_script(data: object) -> str:
    """Serialize data for inline script use without literal closing tags."""
    return json.dumps(data, ensure_ascii=False).replace("</", "<\\/")


def _style_tag(css_text: str) -> str:
    return "<style>\n" + css_text.rstrip() + "\n</style>"


def _script_tag(js_text: str) -> str:
    return '<script type="text/javascript">\n' + js_text.rstrip() + "\n</script>"


def _css_replacements() -> dict[str, object]:
    return {
        "__NODE_LABEL_WIDTH__": NODE_LABEL_WIDTH,
        "__NODE_LABEL_FONT_SIZE__": NODE_LABEL_FONT_SIZE,
        "__NODE_LABEL_FONT_WEIGHT__": NODE_LABEL_FONT_WEIGHT,
        "__INFO_PANEL_WIDTH_MIN_PX__": INFO_PANEL_WIDTH_MIN_PX,
        "__INFO_PANEL_WIDTH_VIEWPORT_PERCENT__": INFO_PANEL_WIDTH_VIEWPORT_PERCENT,
        "__INFO_PANEL_WIDTH_MAX_PX__": INFO_PANEL_WIDTH_MAX_PX,
        "__INFO_PANEL_TABLET_WIDTH_MAX_PX__": INFO_PANEL_TABLET_WIDTH_MAX_PX,
        "__INFO_PANEL_TABLET_WIDTH_VIEWPORT_PERCENT__": (
            INFO_PANEL_TABLET_WIDTH_VIEWPORT_PERCENT
        ),
        "__INFO_PANEL_FONT_SIZE_PX__": INFO_PANEL_FONT_SIZE_PX,
        "__INFO_PANEL_TABLET_FONT_SIZE_PX__": INFO_PANEL_TABLET_FONT_SIZE_PX,
        "__INFO_PANEL_MOBILE_FONT_SIZE_PX__": INFO_PANEL_MOBILE_FONT_SIZE_PX,
    }


def _viewer_runtime_config(google_drive_client_id: str = "", *, domain_data=None, relations=()) -> dict[str, object]:
    """Return browser-side constants that are injected with generated data."""
    return {
        "applicationVersion": PRODUCT_VERSION,
        "tutorialAuthoring": authoring_contract(relations),
        "domains": domain_data or [],
        "edgeHoverWidth": EDGE_HOVER_WIDTH,
        "nodeLabels": {
            "width": NODE_LABEL_WIDTH,
            "fontSize": NODE_LABEL_FONT_SIZE,
            "hideBelowPx": NODE_LABEL_HIDE_BELOW_PX,
        },
        "infoPanel": {
            "fontSizePx": INFO_PANEL_FONT_SIZE_PX,
            "textZoomMinPx": INFO_PANEL_TEXT_ZOOM_MIN_PX,
            "textZoomMaxPx": INFO_PANEL_TEXT_ZOOM_MAX_PX,
        },
        "cloudSync": {
            "googleDriveClientId": str(google_drive_client_id or ""),
        },
        "storageKeys": {
            "userNotes": USER_NOTES_STORAGE_KEY,
            "globalLayout": GLOBAL_LAYOUT_STORAGE_KEY,
            "studyProgress": STUDY_PROGRESS_STORAGE_KEY,
            "contentReadProgress": CONTENT_READ_PROGRESS_STORAGE_KEY,
            "personalData": PERSONAL_DATA_STORAGE_KEY,
            "personalDataDevice": PERSONAL_DATA_DEVICE_STORAGE_KEY,
        },
    }


def _figure_models(figures):
    """Only package trusted checkout code. Figure data selects a local model by name."""
    registry = []
    for key in sorted({item["model"] for item in figures.values() if item.get("model")}):
        if not re.fullmatch(r"[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*", key):
            raise ValueError(f"Invalid figure model {key!r}")
        domain, name = key.split(".")
        folder = ASSET_DIR.parents[1] / "domains" / domain / "graphics" / "models" / name
        source = "\n".join((folder / file).read_text(encoding="utf-8") for file in ("model.js", "view.js"))
        if "</script" in source.lower():
            raise ValueError(f"Unsafe script terminator in {key}")
        registry.append(f'"{key}": (() => {{\n{source}\nreturn mount;\n}})()')
    return "{" + ",\n".join(registry) + "}"
