import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { api, getToken, setToken, SESSION_EVENT } from '../api/client';
const AuthContext = createContext(null);
export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const generation = useRef(0);
  async function restore() {
    const current = ++generation.current;
    setLoading(true);
    setError(null);
    try {
      if (!getToken()) {
        setUser(null);
        return;
      }
      const result = await api('/auth/me');
      if (current === generation.current) setUser(result.user);
    } catch (err) {
      if (current === generation.current) {
        setUser(null);
        if (err.status !== 401) setError(err);
      }
    } finally {
      if (current === generation.current) setLoading(false);
    }
  }
  useEffect(() => {
    restore();
    const expired = () => {
      ++generation.current;
      setUser(null);
      setLoading(false);
      setError(null);
    };
    const storage = (event) => {
      if (event.key === 'marketplace.accessToken' || event.key === null)
        restore();
    };
    window.addEventListener(SESSION_EVENT, expired);
    window.addEventListener('storage', storage);
    return () => {
      ++generation.current;
      window.removeEventListener(SESSION_EVENT, expired);
      window.removeEventListener('storage', storage);
    };
  }, []);
  async function signIn(mode, values) {
    const result = await api(`/auth/${mode}`, {
      method: 'POST',
      body: values,
      auth: false,
    });
    ++generation.current;
    setToken(result.token);
    setUser(result.user);
    setError(null);
    setLoading(false);
  }
  function logout() {
    ++generation.current;
    setToken(null);
    setUser(null);
    setError(null);
    setLoading(false);
    window.dispatchEvent(new Event(SESSION_EVENT));
  }
  return (
    <AuthContext.Provider
      value={{ user, loading, error, restore, signIn, logout }}
    >
      {children}
    </AuthContext.Provider>
  );
}
export const useAuth = () => useContext(AuthContext);
