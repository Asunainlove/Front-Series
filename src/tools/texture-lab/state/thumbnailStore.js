export function createThumbnailStore() {
  const listeners = new Set();
  const store = {
    map: {},
    get: () => store.map,
    subscribe: listener => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    merge: batch => {
      if (!batch || !Object.keys(batch).length) return;
      store.map = { ...store.map, ...batch };
      listeners.forEach(listener => listener());
    },
    clear: () => {
      if (!Object.keys(store.map).length) return;
      store.map = {};
      listeners.forEach(listener => listener());
    }
  };
  return store;
}
