/* eslint-disable react-refresh/only-export-components */
import { createContext, useState, useEffect, useCallback } from 'react';
import { readPreference, writePreference } from '../../../utils/optionalPreferences.js';

export const OptionsContext = createContext();

export function OptionsProvider({ children }) {
  const [languagePreset, setLanguagePreset] = useState(() =>
    readPreference('preferredLanguage') === 'TS' ? 'TS' : 'JS'
  );
  const [stylePreset, setStylePreset] = useState(() => (readPreference('preferredStyle') === 'TW' ? 'TW' : 'CSS'));

  useEffect(() => {
    writePreference('preferredLanguage', languagePreset);
  }, [languagePreset]);
  useEffect(() => {
    writePreference('preferredStyle', stylePreset);
  }, [stylePreset]);

  const toggleLanguage = useCallback(() => {
    setLanguagePreset(prev => (prev === 'JS' ? 'TS' : 'JS'));
  }, []);
  const toggleStyle = useCallback(() => {
    setStylePreset(prev => (prev === 'CSS' ? 'TW' : 'CSS'));
  }, []);

  return (
    <OptionsContext.Provider
      value={{
        languagePreset,
        setLanguagePreset,
        stylePreset,
        setStylePreset,
        toggleLanguage,
        toggleStyle
      }}
    >
      {children}
    </OptionsContext.Provider>
  );
}
