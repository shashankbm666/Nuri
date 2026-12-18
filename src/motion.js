export function installMotion() {
  const reduced = window.matchMedia("(prefers-reduced-motion: reduce)");
  const listeners = new AbortController();
  const options = { signal: listeners.signal, passive: true, capture: true };

  document.addEventListener("click", event => {
    const button = event.target.closest("button:enabled");
    if (!button || reduced.matches || !button.animate) return;
    button.animate(
      [{ scale: "0.975" }, { scale: "1.025", offset: 0.42 }, { scale: "1" }],
      { duration: 210, easing: "ease-out" }
    );
  }, options);

  let lastY;
  let bounce;
  function pull(event, delta) {
    if (!delta || reduced.matches || bounce?.playState === "running") return;
    const page = document.scrollingElement;
    const atEdge = delta < 0 ? page.scrollTop <= 0
      : page.scrollTop + page.clientHeight >= page.scrollHeight - 1;
    if (!atEdge || document.querySelector('[role="dialog"], .scrim') ||
        event.target.closest("textarea, select, .overflow-y-auto, [contenteditable]")) return;

    const content = document.querySelector("main, [data-page-content]");
    if (!content?.animate) return;
    const distance = -Math.sign(delta) * Math.min(16, 3 + Math.abs(delta) / 6);
    bounce = content.animate([
      { translate: "0 0", easing: "cubic-bezier(.25,.1,.35,1)" },
      { translate: "0 " + distance + "px", offset: 0.42, easing: "ease-in-out" },
      { translate: "0 0" }
    ], { duration: 390 });
  }

  window.addEventListener("wheel", event => {
    if (!event.ctrlKey && Math.abs(event.deltaY) > Math.abs(event.deltaX))
      pull(event, event.deltaY);
  }, options);
  window.addEventListener("touchstart", event => {
    lastY = event.touches.length === 1 ? event.touches[0].clientY : null;
  }, options);
  window.addEventListener("touchmove", event => {
    if (event.touches.length !== 1) lastY = null;
    if (lastY == null) return;
    const y = event.touches[0].clientY;
    pull(event, lastY - y);
    lastY = y;
  }, options);

  return () => listeners.abort();
}
