// Each expanded occurrence owns its controls. Folded and hover previews stay static.
function kgInstallInteractiveFigures(figures, models) {
  if (!Object.keys(models).length) return;
  customElements.define("kg-interactive-figure", class extends HTMLElement {
    connectedCallback() {
      this.observer = new MutationObserver(() => this.sync());
      for (let node = this.parentElement; node; node = node.parentElement) {
        if (node.matches("details")) this.observer.observe(node, {attributes: true, attributeFilter: ["open"]});
      }
      this.sync();
    }

    disconnectedCallback() {
      this.observer.disconnect();
      this.release();
    }

    release() {
      if (!this.controller) return;
      this.controller.abort();
      this.controller = null;
      this.replaceChildren();
      if (this.previousElementSibling) this.previousElementSibling.hidden = false;
    }

    sync() {
      if (this.closest("details:not([open])")) return this.release();
      if (this.controller || !this.closest("#info_panel")) return;
      const asset = figures[this.parentElement.dataset.figureId];
      this.controller = new AbortController();
      try {
        models[asset.model](this, this.controller.signal);
        this.previousElementSibling.hidden = true;
      } catch (error) {
        this.release();
        console.error("Unable to mount figure", asset.model, error);
      }
    }
  });
}

// Playback is always opt-in. Losing visibility pauses it until the reader
// presses Play again. Each figure owns its own animation frame and timeline.
function kgFigureTimeline(host, signal, {duration, start, render, onPlaying}) {
  let time = start, request = null, last = 0;
  function pause() {
    if (request === null) return;
    cancelAnimationFrame(request);
    request = null;
    onPlaying(false);
  }
  function seek(seconds) {
    time = Math.max(0, Math.min(seconds, duration));
    render(time);
    if (time === duration) pause();
  }
  function advance(now) {
    const delta = Math.max(0, now - last);
    last = Math.max(last, now);
    seek(time + delta / 1000);
    if (request !== null) request = requestAnimationFrame(advance);
  }
  function toggle() {
    if (request !== null) return pause();
    if (time === duration) seek(0);
    last = performance.now();
    request = requestAnimationFrame(advance);
    onPlaying(true);
  }
  const observer = new IntersectionObserver(entries => {
    if (!entries[entries.length - 1].isIntersecting) pause();
  });
  observer.observe(host);
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) pause();
  }, {signal});
  signal.addEventListener("abort", () => {
    pause();
    observer.disconnect();
  }, {once: true});
  seek(start);
  return {toggle, pause, seek};
}
