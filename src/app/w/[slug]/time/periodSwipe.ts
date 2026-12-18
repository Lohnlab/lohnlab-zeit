/** Resting position of a track that holds the previous, current and next page. */
const REST = "-33.333333%";

/**
 * Sideways two-finger scrolling on a trackpad.
 * The page stays with the fingers. When they lift, it coasts on like a scroll view
 * and settles on this page or the next one, without a second, faster motion taking over.
 * Projection follows the deceleration Apple describes for paging: the flick keeps
 * the speed it already has, and the resting point decides the page.
 */
export function bindPeriodSwipe(
  listen: HTMLElement,
  measure: HTMLElement,
  tracks: HTMLElement[],
  onTurn: (dir: 1 | -1) => void,
  blocked: () => boolean,
): { destroy: () => void; reset: () => void } {
  let px = 0;
  let vx = 0;
  let locked = false;
  let idle = 0;
  let raf = 0;
  let lastFrame = 0;
  const samples: { t: number; x: number }[] = [];

  const paint = () => {
    const transform = `translate3d(calc(${REST} + ${px}px), 0, 0)`;
    for (const track of tracks) {
      track.style.transition = "none";
      track.style.transform = transform;
    }
  };

  const stop = () => {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
  };

  const widthOf = () => measure.clientWidth || 1;

  const velocity = () => {
    const last = samples[samples.length - 1];
    if (!last) return 0;
    const first = samples.find((s) => last.t - s.t <= 80) ?? samples[0];
    const dt = last.t - first.t;
    if (dt < 12) return vx;
    return ((last.x - first.x) / dt) * 1000;
  };

  const finish = (dir: 1 | -1) => {
    locked = true;
    stop();
    onTurn(dir);
  };

  const springTo = (target: number) => {
    stop();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      px = 0;
      vx = 0;
      paint();
      if (target !== 0) finish(target < 0 ? 1 : -1);
      return;
    }
    const remaining = target - px;
    if (remaining !== 0 && vx !== 0) {
      const same = Math.sign(vx) === Math.sign(remaining);
      const cap = same ? Math.abs(remaining) / 0.22 : Math.min(Math.abs(remaining) / 0.4, widthOf() * 0.12);
      vx = Math.sign(vx) * Math.min(Math.abs(vx), cap);
    }
    lastFrame = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - lastFrame) / 1000);
      lastFrame = now;
      const omega = 18;
      const x = px - target;
      const a = -omega * omega * x - 2 * omega * vx;
      vx += a * dt;
      px += vx * dt;
      if (Math.abs(px - target) < 0.5 && Math.abs(vx) < 30) {
        px = target === 0 ? 0 : target;
        vx = 0;
        paint();
        raf = 0;
        if (target !== 0) finish(target < 0 ? 1 : -1);
        return;
      }
      paint();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  const settle = () => {
    if (locked) return;
    const width = widthOf();
    vx = velocity();
    // Coast like a scroll view, but only a short way: a twitch stays on this page, a real flick can finish it.
    const coast = Math.max(-width * 0.22, Math.min(width * 0.22, vx * 0.45));
    const projected = px + coast;
    const gate = width * 0.5;
    const target = projected <= -gate ? -width : projected >= gate ? width : 0;
    if (target === 0 && Math.abs(px) < 0.5 && Math.abs(vx) < 30) {
      px = 0;
      vx = 0;
      paint();
      return;
    }
    springTo(target);
  };

  const onWheel = (event: WheelEvent) => {
    if (event.ctrlKey || blocked() || locked) return;
    const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? measure.clientWidth : 1;
    const dx = event.deltaX * unit;
    const dy = event.deltaY * unit;
    const horizontal = Math.abs(dx) > Math.abs(dy) * 1.35 && dx !== 0;
    if (!horizontal) return;
    event.preventDefault();
    const width = widthOf();
    if (width < 40) return;
    stop();
    window.clearTimeout(idle);
    const now = performance.now();
    px = Math.max(-width, Math.min(width, px - dx));
    samples.push({ t: now, x: px });
    while (samples.length && now - samples[0].t > 120) samples.shift();
    vx = velocity();
    paint();
    idle = window.setTimeout(settle, 90);
  };

  listen.addEventListener("wheel", onWheel, { passive: false });
  return {
    destroy: () => {
      listen.removeEventListener("wheel", onWheel);
      window.clearTimeout(idle);
      stop();
    },
    reset: () => {
      locked = false;
      window.clearTimeout(idle);
      stop();
      px = 0;
      vx = 0;
      samples.length = 0;
      paint();
    },
  };
}
