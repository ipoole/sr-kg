function kgSvgDarkPaintChanges(svg) {
  const changes = [];
  const paleGradients = new WeakMap();
  const attributes = ["fill", "stroke", "stop-color"];

  function hexPaint(value) {
    if (value?.trim().toLowerCase() === "white") { return "ffffff"; }
    const match = /^#([\da-f]{3,4}|[\da-f]{6}|[\da-f]{8})$/i.exec(value?.trim() || "");
    if (!match) { return ""; }
    const hex = match[1];
    return hex.length <= 4 ? [...hex].map(digit => digit + digit).join("") : hex;
  }

  function channels(hex) {
    return [0, 2, 4].map(offset => parseInt(hex.slice(offset, offset + 2), 16) / 255);
  }

  function isPale(value) {
    const hex = hexPaint(value);
    if (!hex) { return false; }
    const rgb = channels(hex);
    const max = Math.max(...rgb);
    const min = Math.min(...rgb);
    return (max + min) / 2 >= 0.86 && max - min <= 0.26;
  }

  function isSurface(element, attribute, value) {
    if (attribute === "fill") {
      return !element.closest("text, tspan, textPath, marker") && isPale(value);
    }
    if (attribute === "stroke") {
      return isPale(element.getAttribute("fill")) && isPale(value);
    }
    const gradient = element.parentElement;
    if (!gradient) { return false; }
    if (!paleGradients.has(gradient)) {
      const stops = [...gradient.children].filter(child => child.localName === "stop");
      paleGradients.set(gradient, stops.length > 0 &&
        stops.every(stop => isPale(stop.getAttribute("stop-color"))));
    }
    return paleGradients.get(gradient);
  }

  function darkPaint(hex, surface, attribute) {
    const rgb = channels(hex);
    const max = Math.max(...rgb);
    const min = Math.min(...rgb);
    const lightness = (max + min) / 2;
    let target;
    if (surface) {
      target = (attribute === "stroke" ? 0.29 : 0.17) + 0.12 * (1 - lightness);
    } else if (max - min < 0.08) {
      target = 0.88 - 0.27 * lightness;
    } else {
      target = 0.66 + 0.19 * lightness;
    }

    // Mixing with white or black changes lightness while retaining hue.
    const mapped = target > lightness
      ? rgb.map(channel => channel + (1 - channel) * (target - lightness) / (1 - lightness))
      : rgb.map(channel => channel * target / lightness);
    return "#" + mapped.map(channel => Math.round(channel * 255).toString(16).padStart(2, "0"))
      .join("") + hex.slice(6);
  }

  for (const element of [svg, ...svg.querySelectorAll("[fill], [stroke], [stop-color]")]) {
    const role = element.closest("[data-dark-paint]")?.getAttribute("data-dark-paint");
    if (role === "preserve") { continue; }
    for (const attribute of attributes) {
      const original = element.getAttribute(attribute);
      const value = original ?? (element === svg && attribute === "fill" ? "#000000" : null);
      const hex = hexPaint(value);
      if (!hex) { continue; }
      const surface = role === "surface" || (!role && isSurface(element, attribute, value));
      changes.push({element, attribute, original, dark: darkPaint(hex, surface, attribute)});
    }
  }
  return changes;
}

function kgApplySvgDarkPaint(changes, dark) {
  for (const change of changes) {
    const value = dark ? change.dark : change.original;
    if (value === null) {
      change.element.removeAttribute(change.attribute);
    } else {
      change.element.setAttribute(change.attribute, value);
    }
  }
}

// The graph uses a detached copy of the SVG, encoded in its own image.
function kgDarkenSvgArtwork(svgText) {
  const svg = new DOMParser().parseFromString(svgText, "image/svg+xml").documentElement;
  if (svg.namespaceURI !== "http://www.w3.org/2000/svg" || svg.localName !== "svg") {
    return svgText;
  }
  kgApplySvgDarkPaint(kgSvgDarkPaintChanges(svg), true);
  return new XMLSerializer().serializeToString(svg);
}

// Update existing inline art in place, keeping open blocks, notes and focus.
function kgThemeInlineGraphics() {
  const selector = ".concept-graphic > svg";
  const changes = new WeakMap();
  let dark;

  function apply(svg) {
    if (dark && !changes.has(svg)) {
      changes.set(svg, kgSvgDarkPaintChanges(svg));
    }
    if (changes.has(svg)) { kgApplySvgDarkPaint(changes.get(svg), dark); }
  }

  function update() {
    dark = document.documentElement.dataset.kgTheme === "dark";
    document.querySelectorAll(selector).forEach(apply);
  }

  update();
  document.addEventListener("kg-appearance-change", update);
  new MutationObserver(records => {
    if (!dark) { return; }
    for (const record of records) {
      for (const node of record.addedNodes) {
        if (node.nodeType !== Node.ELEMENT_NODE) { continue; }
        if (node.matches(selector)) { apply(node); }
        node.querySelectorAll(selector).forEach(apply);
      }
    }
  }).observe(document.body, {subtree: true, childList: true});
}
