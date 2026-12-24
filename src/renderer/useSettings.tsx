import { configSchema, ConfigurationSchema } from 'config/configSchema';
import * as React from 'react';

const ipc = window.electron.ipcRenderer;

export const getConfigValue = <T,>(configKey: string): T => {
  return ipc.sendSync('config', ['get', configKey]) as T;
};

export const setConfigValue = (configKey: string, value: any): void => {
  ipc.sendMessage('config', ['set', configKey, value]);
};

export const setConfigValues = (dict: { [key: string]: any }): void => {
  ipc.sendMessage('config', ['set_values', dict]);
};

/**
 * Read every setting from the main process. Each value is a synchronous IPC
 * call, so this should only be done once when the app loads.
 */
const getSettings = (): ConfigurationSchema => {
  const entries = Object.keys(configSchema).map((key) => [
    key,
    getConfigValue(key),
  ]);

  return Object.fromEntries(entries) as ConfigurationSchema;
};

type SettingsContextType = [
  ConfigurationSchema,
  React.Dispatch<React.SetStateAction<ConfigurationSchema>>,
];

const SettingsContext = React.createContext<SettingsContextType | null>(null);

/**
 * Holds the settings for the whole app, so that a change made by one component
 * is seen by all of them.
 *
 * This is only the frontend's copy. Components must still call setConfigValue
 * or setConfigValues to save a change.
 */
export const SettingsProvider = ({ children }: React.PropsWithChildren) => {
  const [config, setConfig] = React.useState<ConfigurationSchema>(getSettings);

  React.useEffect(() => {
    // The main process sometimes changes settings itself, for example falling
    // back to a different encoder. Without this we would show the old value,
    // and could save it back over the new one.
    const unsubscribe = ipc.on('configChangedByMain', (key, value) => {
      setConfig((prev) => ({ ...prev, [key as string]: value }));
    });

    return () => unsubscribe?.();
  }, []);

  const value = React.useMemo<SettingsContextType>(
    () => [config, setConfig],
    [config],
  );

  return (
    <SettingsContext.Provider value={value}>
      {children}
    </SettingsContext.Provider>
  );
};

/**
 * Access the settings shared across the app.
 */
export const useSettings = (): SettingsContextType => {
  const context = React.useContext(SettingsContext);

  if (!context) {
    throw new Error('useSettings must be used within a SettingsProvider');
  }

  return context;
};
