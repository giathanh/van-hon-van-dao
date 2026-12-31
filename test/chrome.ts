// Opens the Chromium that this version of playwright-core was made for: pnpm exec playwright-core install chromium
// CHROME_PATH points to another one. Used by measure.ts and ui-shots.ts.
import { chromium } from 'playwright-core';

/** Without these the headless shell has no WebGL on macOS: the game falls back to a 2D canvas and takes about four times the CPU. */
const SHELL_GPU = process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : [];

/** `light` takes the headless shell: less memory, but its FPS is less steady, so measure.ts takes the full browser. */
export const launchChrome = ({ light = false } = {}) => chromium.launch({
  ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : light ? {} : { channel: 'chromium' }),
  args: light ? SHELL_GPU : [],
  ignoreDefaultArgs: ['--hide-scrollbars'], // players see them, and they take room
});
