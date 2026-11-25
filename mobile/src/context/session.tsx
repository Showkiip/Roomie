import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { ApiError, apiRequest, RequestOptions, Session, SessionResponse } from '../lib/api';
import { clearToken, readToken, saveToken } from '../lib/session-storage';
import { householdChanged } from '../lib/household-events';

type SessionContextValue = {
  session: Session | null;
  loading: boolean;
  restoreError: string;
  notice: string;
  restore: () => Promise<void>;
  signIn: (response: SessionResponse) => Promise<void>;
  signOut: () => Promise<void>;
  updateApartment: (apartment: Session['apartment']) => void;
  request: <T>(path: string, options?: RequestOptions) => Promise<T>;
};

const SessionContext = createContext<SessionContextValue | null>(null);

export function SessionProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [token, setToken] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [restoreError, setRestoreError] = useState('');
  const [notice, setNotice] = useState('');
  const leaving = useRef<string>(undefined);

  const expireSession = useCallback(async () => {
    await clearToken();
    setSession(null);
    setToken(undefined);
    setNotice('Your session ended. Recover your profile with its private key, or join with an apartment invitation.');
  }, []);

  const restore = useCallback(() => readToken()
    .then(async savedToken => {
      if (savedToken) {
        const savedSession = await apiRequest<Session>('/me', { token: savedToken });
        setToken(savedToken);
        setSession(savedSession);
      }
    })
    .catch(async error => {
      if (error instanceof ApiError && error.status === 401) {
        await expireSession();
      } else {
        setRestoreError(error instanceof ApiError ? error.message : 'Your saved session could not be loaded. Enable browser storage and try again.');
      }
    })
    .finally(() => setLoading(false)), [expireSession]);

  useEffect(() => { void restore(); }, [restore]);

  const retryRestore = useCallback(async () => {
    setLoading(true);
    setRestoreError('');
    await restore();
  }, [restore]);

  const signIn = useCallback(async (response: SessionResponse) => {
    setNotice('');
    try {
      await saveToken(response.token);
    } catch {
      // Avoid losing access after the server has already created a membership.
      setNotice('Your session could not be saved on this device. Keep this window open and note your invite code.');
    }
    setToken(response.token);
    setSession({ apartment: response.apartment, member: response.member });
  }, []);

  const request = useCallback(async <T,>(path: string, options: RequestOptions = {}) => {
    try {
      const result=await apiRequest<T>(path, { ...options, token });
      if(options.method && options.method!=='GET')householdChanged();
      return result;
    } catch (error) {
      // A background refresh can be rejected while we sign out; that is not an expired session.
      if (error instanceof ApiError && error.status === 401 && (path === '/sessions/logout' || leaving.current !== token)) await expireSession();
      throw error;
    }
  }, [token, expireSession]);

  const signOut = useCallback(async () => {
    leaving.current = token;
    try { await request<void>('/sessions/logout', { method: 'POST' }); }
    catch (error) { leaving.current = undefined; throw error; }
    await clearToken();
    setSession(null);
    setToken(undefined);
    setNotice('Signed out. Your roommate entry remains in the apartment.');
  }, [request, token]);

  // A roommate may change the currency while this phone is signed in.
  const updateApartment = useCallback((apartment: Session['apartment']) => {
    setSession(current => current && current.apartment.id === apartment.id && current.apartment.currency !== apartment.currency ? { ...current, apartment } : current);
  }, []);

  const value = useMemo(() => ({ session, loading, restoreError, notice, restore: retryRestore, signIn, signOut, updateApartment, request }),
    [session, loading, restoreError, notice, retryRestore, signIn, signOut, updateApartment, request]);
  return <SessionContext.Provider value={value}>{children}</SessionContext.Provider>;
}

export function useSession() {
  const context = useContext(SessionContext);
  if (!context) throw new Error('useSession requires SessionProvider');
  return context;
}
