// Drives the installed Chrome over its DevTools protocol, so no package is needed. CHROME_PATH points to another Chromium.
// Used by measure.ts and ui-shots.ts.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { waitFor } from './helpers.ts';

export async function launchChrome() {
  const chromePath = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe'].find((p) => p && fs.existsSync(p));
  assert.ok(chromePath, 'Chrome not found, set CHROME_PATH');
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'game-chrome-'));
  const chrome = spawn(chromePath, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio', 'about:blank'], { stdio: 'ignore' });
  const close = async () => {
    const gone = new Promise((r) => chrome.once('exit', r)); chrome.kill(); await gone;
    fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  };
  try {
    const portFile = path.join(profile, 'DevToolsActivePort');
    const [debugPort, debugPath] = await waitFor(() => {
      const lines = fs.existsSync(portFile) ? fs.readFileSync(portFile, 'utf8').split('\n') : [];
      return lines[1] ? lines : undefined;
    }, 'Chrome', 20_000);
    const socket = new WebSocket(`ws://127.0.0.1:${debugPort}${debugPath}`);
    await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
    let lastId = 0;
    const waiting = new Map<number, { resolve: (v: any) => void; reject: (e: Error) => void }>();
    const listeners = new Map<string, (method: string, params: any) => void>(); // by session
    socket.onmessage = ({ data }) => {
      const m = JSON.parse(data), call = waiting.get(m.id);
      if (!call) { listeners.get(m.sessionId)?.(m.method, m.params); return; }
      waiting.delete(m.id);
      if (m.error) call.reject(new Error(m.error.message)); else call.resolve(m.result);
    };
    const cdp = (method: string, params: object = {}, sessionId?: string) => new Promise<any>((resolve, reject) => {
      waiting.set(++lastId, { resolve, reject }); socket.send(JSON.stringify({ id: lastId, method, params, sessionId }));
    });
    return { cdp, listeners, close };
  } catch (e) { await close(); throw e; }
}
