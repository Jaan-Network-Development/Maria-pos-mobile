import React, { createContext, useContext, useState, useEffect } from 'react';
import * as SecureStore from 'expo-secure-store';
import { authApi, settingsApi } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [setupDone, setSetupDone] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const restoreSession = async () => {
      try {
        await settingsApi.get(); // also loads the saved currency
        const done = await authApi.isSetup();
        setSetupDone(done);
        if (done) {
          const savedUser = await SecureStore.getItemAsync('auth_user');
          if (savedUser) setUser(JSON.parse(savedUser));
        }
      } catch (e) {
        console.log('Session restore error:', e);
      } finally {
        setLoading(false);
      }
    };
    restoreSession();
  }, []);

  const startSession = async (res) => {
    await SecureStore.setItemAsync('auth_user', JSON.stringify(res.user));
    setUser(res.user);
  };

  // Throws when the PIN is wrong
  const login = async (pin) => {
    await startSession(await authApi.login(pin));
  };

  const completeSetup = async ({ name, pin }) => {
    await authApi.setup({ name, pin });
    setSetupDone(true);
    await login(pin);
  };

  const logout = async () => {
    await SecureStore.deleteItemAsync('auth_user');
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, setupDone, loading, login, logout, completeSetup }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
