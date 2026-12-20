import React, { createContext, useContext, useEffect, useState } from 'react';
import { isFirebaseConfigured } from '../lib/firebase';
import {
  DEFAULT_PLATFORM_CONFIG,
  getPlatformConfig,
  subscribePlatformConfig,
} from '../lib/firestoreDb';
import type { PlatformConfig } from '../shared/types';

interface PlatformConfigContextValue {
  config: PlatformConfig;
  loaded: boolean;
  refreshConfig: () => Promise<void>;
}

const PlatformConfigContext = createContext<PlatformConfigContextValue>({
  config: DEFAULT_PLATFORM_CONFIG,
  loaded: false,
  refreshConfig: async () => {},
});

export function PlatformConfigProvider({ children }: { children: React.ReactNode }) {
  const [config, setConfig] = useState<PlatformConfig>(DEFAULT_PLATFORM_CONFIG);
  const [loaded, setLoaded] = useState(false);

  const refreshConfig = async () => {
    if (!isFirebaseConfigured) return;
    const res = await getPlatformConfig();
    setConfig(res.config);
    setLoaded(true);
  };

  useEffect(() => {
    if (!isFirebaseConfigured) {
      setLoaded(true);
      return;
    }
    const unsub = subscribePlatformConfig((next) => {
      setConfig(next);
      setLoaded(true);
    });
    return () => unsub();
  }, []);

  return (
    <PlatformConfigContext.Provider value={{ config, loaded, refreshConfig }}>
      {children}
    </PlatformConfigContext.Provider>
  );
}

export function usePlatformConfig() {
  return useContext(PlatformConfigContext);
}
