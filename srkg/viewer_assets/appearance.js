(() => {
  const storageKey = "srkg.appearance.v1";
  const allowed = ["system", "light", "dark"];
  const system = window.matchMedia("(prefers-color-scheme: dark)");
  const root = document.documentElement;
  let preference = "system";

  try {
    const saved = localStorage.getItem(storageKey);
    if (allowed.includes(saved)) { preference = saved; }
  } catch (_) {
    // Display preferences still work when browser storage is unavailable.
  }

  function apply() {
    const theme = preference === "system" ? (system.matches ? "dark" : "light") : preference;
    if (root.dataset.kgTheme === theme) { return; }
    root.dataset.kgTheme = theme;
    document.dispatchEvent(new Event("kg-appearance-change"));
  }

  apply();
  system.addEventListener("change", apply);
  document.addEventListener("DOMContentLoaded", () => {
    const select = document.getElementById("kg_appearance_select");
    select.value = preference;
    select.addEventListener("change", () => {
      if (!allowed.includes(select.value)) { return; }
      preference = select.value;
      try {
        localStorage.setItem(storageKey, preference);
      } catch (_) {
        // Keep the session choice if the browser cannot save it.
      }
      apply();
    });
  });
})();
