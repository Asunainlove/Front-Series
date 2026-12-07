import { useEffect, useState } from 'react';
import { readPreference, writePreference } from '../utils/optionalPreferences.js';
import { getStarsCount } from '../utils/utils';

const CACHE_KEY = 'github_stars_cache';
const CACHE_DURATION = 24 * 60 * 60 * 1000;
let pending;

function readStars() {
  try {
    const cached = JSON.parse(readPreference(CACHE_KEY));
    const count = cached?.count;
    if (
      (Number.isSafeInteger(count) && count >= 0) ||
      (typeof count === 'string' && /^\d+(?:\.\d+)?[KMBT]?$/i.test(count))
    )
      return cached;
  } catch {
    // A malformed legacy cache is a miss, not a reason to retry the same parse.
  }
  return null;
}

function refreshStars() {
  pending ??= getStarsCount()
    .then(count => {
      if (count !== null) writePreference(CACHE_KEY, JSON.stringify({ count, timestamp: Date.now() }));
      return count;
    })
    .finally(() => {
      pending = null;
    });
  return pending;
}

export const useStars = () => {
  const [stars, setStars] = useState('—');
  useEffect(() => {
    const cached = readStars();
    if (cached) {
      setStars(cached.count);
      if (Number.isFinite(cached.timestamp)) {
        const age = Date.now() - cached.timestamp;
        if (age >= 0 && age < CACHE_DURATION) return;
      }
    }
    let mounted = true;
    void refreshStars().then(count => {
      if (mounted && count !== null) setStars(count);
    });
    return () => {
      mounted = false;
    };
  }, []);
  return stars;
};
