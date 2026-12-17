import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth, signInWithGoogle, signOutUser } from '../firebase';
import { ensureUserProfile } from '../lib/cloudSync';

interface AuthContextValue {
  user: User | null;
  authReady: boolean;
  profileReady: boolean;
  signingIn: boolean;
  authError: string | null;
  signIn: () => Promise<void>;
  signOut: () => Promise<void>;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  authReady: false,
  profileReady: false,
  signingIn: false,
  authError: null,
  signIn: async () => {},
  signOut: async () => {},
  clearAuthError: () => {},
});

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
      if (nextUser) {
        try {
          await ensureUserProfile(nextUser);
          setProfileReady(true);
        } catch (err) {
          console.error('Kon profiel niet synchroniseren:', err);
          setProfileReady(false);
        }
      } else {
        setProfileReady(false);
      }
    });
    return unsubscribe;
  }, []);

  const signIn = useCallback(async () => {
    setSigningIn(true);
    setAuthError(null);
    try {
      await signInWithGoogle();
    } catch (err: unknown) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/popup-closed-by-user') {
        setAuthError(null);
      } else if (code === 'auth/popup-blocked') {
        setAuthError('Pop-up geblokkeerd door de browser. Sta pop-ups toe voor deze site om in te loggen met Google.');
      } else {
        setAuthError('Inloggen met Google is niet gelukt. Probeer het opnieuw.');
      }
    } finally {
      setSigningIn(false);
    }
  }, []);

  const signOut = useCallback(async () => {
    setAuthError(null);
    try {
      await signOutUser();
    } catch {
      setAuthError('Uitloggen mislukt.');
    }
  }, []);

  const clearAuthError = useCallback(() => setAuthError(null), []);

  return (
    <AuthContext.Provider
      value={{
        user,
        authReady,
        profileReady,
        signingIn,
        authError,
        signIn,
        signOut,
        clearAuthError,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class AppErrorBoundary extends React.Component<{ children: React.ReactNode }, ErrorBoundaryState> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'Er is een onverwachte fout opgetreden.',
    };
  }

  componentDidCatch(error: Error) {
    console.error('AppErrorBoundary:', error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#090d16] text-slate-100 flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-[#101726] border border-slate-800 rounded-2xl p-6 space-y-4 text-center">
            <h1 className="text-lg font-bold text-white">Er ging iets mis</h1>
            <p className="text-xs text-slate-400 break-words">
              De synchronisatie of weergave kon niet worden voltooid. Vernieuw de pagina om door te gaan.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-400 text-slate-950 text-xs font-bold cursor-pointer"
            >
              Vernieuw app
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
