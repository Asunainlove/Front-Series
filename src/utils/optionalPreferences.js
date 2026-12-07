// Best-effort UI preferences only. Drafts and other user content must surface failed writes instead.
export function readPreference(key, area = 'localStorage') {
  try {
    return window[area].getItem(key);
  } catch {
    return null;
  }
}

export function writePreference(key, value, area = 'localStorage') {
  try {
    window[area].setItem(key, value);
  } catch {
    // The preference remains usable in this view even without persistent browser storage.
  }
}
