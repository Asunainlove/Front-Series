import { createContext, useEffect, useState, useCallback } from 'react';
import { readPreference, writePreference } from '../../../utils/optionalPreferences.js';

const InstallationContext = createContext();

export const InstallationProvider = ({ children }) => {
  const [installMode, setInstallMode] = useState(() => readPreference('rb_install_mode') || 'manual');
  const [cliTool, setCliTool] = useState(() => readPreference('rb_cli_tool') || 'shadcn');
  const [packageManager, setPackageManager] = useState(() => readPreference('rb_pkg_manager') || 'npm');

  useEffect(() => {
    writePreference('rb_install_mode', installMode);
  }, [installMode]);
  useEffect(() => {
    writePreference('rb_cli_tool', cliTool);
  }, [cliTool]);
  useEffect(() => {
    writePreference('rb_pkg_manager', packageManager);
  }, [packageManager]);

  const value = {
    installMode,
    setInstallMode: useCallback(m => setInstallMode(m), []),
    cliTool,
    setCliTool: useCallback(t => setCliTool(t), []),
    packageManager,
    setPackageManager: useCallback(p => setPackageManager(p), [])
  };

  return <InstallationContext.Provider value={value}>{children}</InstallationContext.Provider>;
};

export { InstallationContext };
