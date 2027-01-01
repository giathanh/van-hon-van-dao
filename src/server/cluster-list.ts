import type { RequestHandler } from 'express';

type Cluster = { id: string; origin: string };
type Status = 'online' | 'full' | 'maintenance' | 'unknown';

/** Only the operator chooses hosts. No request parameter or header enters a probe URL. */
export function clusterOrigins(env: NodeJS.ProcessEnv): Cluster[] {
  if (!env.CLUSTER_ORIGINS) return [];
  const clusters: Cluster[] = [];
  for (const item of env.CLUSTER_ORIGINS.split(',')) {
    const match = /^(s[1-9]\d{0,3})=(https?:\/\/[^/?#@\s]+)\/?$/.exec(item.trim());
    if (!match || clusters.length >= 12) throw new Error('Invalid CLUSTER_ORIGINS');
    const [, id, address] = match;
    const url = new URL(address);
    const local = env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if (url.origin !== address || (url.protocol !== 'https:' && !local) ||
        clusters.some(c => c.id === id || c.origin === address)) throw new Error('Invalid or duplicate cluster ' + id);
    clusters.push({ id, origin: address });
  }
  const current = clusters.find(c => c.id === env.CLUSTER_ID);
  if (!current || current.origin !== env.APP_URL?.replace(/\/+$/, '')) throw new Error('CLUSTER_ID and APP_URL must match CLUSTER_ORIGINS');
  return clusters;
}

async function probe(origin: string): Promise<Status> {
  try {
    const response = await fetch(origin + '/api/cluster/status', { redirect: 'error', signal: AbortSignal.timeout(2500) });
    if (!response.ok) return 'unknown';
    const data = await response.json();
    const status = data?.status;
    if (status === 'online' || status === 'full' || status === 'maintenance') return status;
  } catch { /* Unreachable clusters remain visible but cannot be selected. */ }
  return 'unknown';
}

export function listClusters(clusters: Cluster[]): RequestHandler {
  let snapshot: Promise<(Cluster & { status: Status })[]> | undefined, expires = 0;
  return async (_req, res) => {
    if (!snapshot || Date.now() >= expires) {
      expires = Date.now() + 10_000;
      snapshot = Promise.all(clusters.map(async c => ({ ...c, status: await probe(c.origin) })));
    }
    res.set('Cache-Control', 'no-store').json(await snapshot);
  };
}
