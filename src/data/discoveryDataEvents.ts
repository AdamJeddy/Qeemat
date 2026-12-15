type Listener = () => void;

const clearedListeners = new Set<Listener>();

/** Notify in-memory discovery consumers that persisted discovery data was cleared. */
export function notifyDiscoveryDataCleared(): void {
  for (const listener of [...clearedListeners]) {
    listener();
  }
}

export function subscribeDiscoveryDataCleared(listener: Listener): () => void {
  clearedListeners.add(listener);
  return () => {
    clearedListeners.delete(listener);
  };
}
