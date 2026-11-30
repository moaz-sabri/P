/** Fixed-timestep simulation with interpolated rendering. */
export function startLoop(step: number, update: () => void, render: (alpha: number, frame: number) => void): void {
  let last = performance.now();
  let pending = 0;
  const tick = (now: number) => {
    const frame = Math.min((now - last) / 1000, 0.25);
    last = now;
    pending += frame;
    while (pending >= step) {
      update();
      pending -= step;
    }
    render(pending / step, frame);
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
