/* Graph paints are chosen at render time, leaving the authored colours intact. */
function kgCreateGraphPalette(dark) {
  const css = dark ? getComputedStyle(document.documentElement) : null;
  const surface = css?.getPropertyValue("--kg-dark-graph-surface").trim();
  const canvas = css?.getPropertyValue("--kg-dark-graph").trim();
  const text = css?.getPropertyValue("--kg-dark-text").trim();
  const accent = css?.getPropertyValue("--kg-dark-link").trim();
  const cache = new Map();

  function mix(colour, target, share) {
    if (!dark || typeof colour !== "string" || !/^#[\da-f]{6}$/i.test(colour)) {
      return colour;
    }
    const key = colour + target + share;
    if (!cache.has(key)) {
      const result = [1, 3, 5].map(offset => {
        const from = parseInt(colour.slice(offset, offset + 2), 16);
        const to = parseInt(target.slice(offset, offset + 2), 16);
        return Math.round(from + (to - from) * share).toString(16).padStart(2, "0");
      }).join("");
      cache.set(key, "#" + result);
    }
    return cache.get(key);
  }

  return {
    dark,
    ink: colour => mix(colour, text, 0.43),
    surface: colour => mix(colour, surface, 0.85),
    text: dark ? text : "#111827",
    mutedText: dark ? css.getPropertyValue("--kg-dark-muted").trim() : "#5b6471",
    accent: dark ? accent : "#174ea6",
    selection: dark ? "#f1f7ff" : "#000000",
    labelHalo: dark ? canvas : "#ffffff",
    moduleBackground: dark ? "rgba(32, 47, 63, 0.9)" : "rgba(248, 250, 252, 0.90)",
    moduleFooter: dark ? "#202f3f" : "#f8fafc",
    graphicBacking: dark ? canvas : "#fbfcff",
  };
}
