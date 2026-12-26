/** Controlled standard-layout pad for headless integration only. */
export async function createTestPad(page) {
  return page.evaluateHandle(async () => {
    const pad = {
      index: 0, mapping: 'standard', connected: true, id: 'Performance integration pad',
      buttons: Array.from({length: 17}, () => ({ pressed: false, touched: false, value: 0 })),
      axes: [0, 0, 0, 0], timestamp: performance.now(),
    };
    const pads = [pad];
    const previous = Object.getOwnPropertyDescriptor(navigator, 'getGamepads');
    Object.defineProperty(navigator, 'getGamepads', { configurable: true, value: () => pads });
    const next = () => new Promise(requestAnimationFrame);
    const set = down => {
      pad.timestamp = performance.now();
      pad.buttons[5].pressed = pad.buttons[5].touched = down;
      pad.buttons[5].value = Number(down);
    };
    return {
      async serve() {
        // Require both a connected neutral state and a sampled press before release.
        await next();
        await next();
        set(true);
        await next();
        await next();
        set(false);
        return pad.timestamp;
      },
      dispose() {
        if (previous) Object.defineProperty(navigator, 'getGamepads', previous);
        else delete navigator.getGamepads;
      },
    };
  });
}
