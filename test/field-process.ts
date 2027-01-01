// Only the event clock is controlled. The room, persistence and simulation run normally.
import { once } from 'node:events';
import { createServer } from 'node:net';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const socket = createServer().listen(0, '127.0.0.1');
await once(socket, 'listening');
const { port } = socket.address() as { port: number };
socket.close();
await once(socket, 'close');
process.env.PORT = String(port);

const built = (file: string) => pathToFileURL(resolve(process.env.TEST_DIST || 'dist-server', file)).href;
const { worldClock } = await import(built('clock.js'));
process.once('message', () => { worldClock.now = () => Date.parse('2027-01-01T21:00:00+07:00'); });
await import(built('index.js'));
process.send!(port);
