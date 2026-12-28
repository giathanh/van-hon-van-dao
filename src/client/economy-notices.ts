export type EconomyNotice = { id: string; text: string };

/** Remember only receipts, never the messages. A lost ACK can replay the last batch on login. */
export function noticeReceiver(characterId: string, store?: Pick<Storage, 'getItem' | 'setItem'>) {
  const key = 'cuutieu-notices-' + characterId;
  const seen = new Set<string>();
  try {
    store ??= window.localStorage;
    const saved = JSON.parse(store.getItem(key) ?? '[]');
    if (Array.isArray(saved)) for (const id of saved.slice(-20)) seen.add(id);
  } catch { /* Storage may be unavailable. */ }

  return (batch: EconomyNotice[], display: (messages: string[]) => void, ack: (ids: string[]) => void) => {
    const fresh = batch.filter(({ id }) => !seen.has(id));
    if (fresh.length) {
      display(fresh.map(({ text }) => text));
      for (const { id } of fresh) seen.add(id);
      while (seen.size > 20) seen.delete(seen.values().next().value!);
      try { store?.setItem(key, JSON.stringify([...seen])); } catch { /* Keep in memory for reconnect. */ }
    }
    ack(batch.map(({ id }) => id));
  };
}
