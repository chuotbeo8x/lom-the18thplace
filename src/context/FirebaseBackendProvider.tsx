import React from 'react';
import { AppContext } from './AppContext';
import {
  AppProvider as LegacyFirebaseAppProvider,
  useApp as useLegacyFirebaseApp,
} from './LegacyFirebaseAppContext';

const FirebaseContextBridge: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const value = useLegacyFirebaseApp();
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
};

export const FirebaseBackendProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <LegacyFirebaseAppProvider>
    <FirebaseContextBridge>{children}</FirebaseContextBridge>
  </LegacyFirebaseAppProvider>
);
