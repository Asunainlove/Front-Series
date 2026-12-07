import { useEffect, useMemo, useState } from 'react';
import { readPreference, writePreference } from '../utils/optionalPreferences.js';

const CATALOG_KEY = 'reactbits:index-catalog';
const SESSION_KEY = 'reactbits:index-new-this-visit';

const readList = (area, key) => {
  try {
    const value = JSON.parse(readPreference(key, area) || '[]');
    return Array.isArray(value) ? value : [];
  } catch {
    return [];
  }
};

const useNewSinceLastVisit = keys => {
  const currentKeys = useMemo(() => [...keys].sort(), [keys]);
  const [newKeys] = useState(() => {
    if (typeof window === 'undefined') return new Set();

    const sessionKeys = readList('sessionStorage', SESSION_KEY);
    if (sessionKeys.length > 0) return new Set(sessionKeys);

    const previousKeys = readList('localStorage', CATALOG_KEY);
    if (previousKeys.length === 0) return new Set();

    const previous = new Set(previousKeys);
    const discovered = currentKeys.filter(key => !previous.has(key));
    writePreference(SESSION_KEY, JSON.stringify(discovered), 'sessionStorage');
    return new Set(discovered);
  });

  useEffect(() => {
    writePreference(CATALOG_KEY, JSON.stringify(currentKeys));
  }, [currentKeys]);

  return newKeys;
};

export default useNewSinceLastVisit;
