import { useEffect, type ReactNode } from 'react';
import { saatSupabaseDimuat } from '../../lib/supabaseLazy';
import { useAuthStore } from '../../stores/authStore';

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const { initialize, setUser, setSession, setProfile, fetchProfile } = useAuthStore();

  useEffect(() => {
    // Initialize auth state on mount
    initialize();

    // Listen to auth state changes. M-D24: the account client loads only when needed (a saved session, the sign-in pages,
    // a user who signs in), so the listener attaches when it exists, whoever loaded it.
    let subscription: { unsubscribe: () => void } | null = null;
    let selesai = false;
    const lepas = saatSupabaseDimuat((supabase) => {
      if (selesai) return;
      subscription = supabase.auth.onAuthStateChange(
        async (event, session) => {
          if (event === 'SIGNED_IN' && session) {
            // Only set user if store doesn't already have one (prevent re-login race after signOut)
            const currentUser = useAuthStore.getState().user;
            if (!currentUser) {
              setUser(session.user);
              setSession(session);
              void fetchProfile(); // background — never block the auth listener on it
            }
          } else if (event === 'SIGNED_OUT') {
            setUser(null);
            setSession(null);
            setProfile(null);
          } else if (event === 'TOKEN_REFRESHED' && session) {
            setSession(session);
          }
        }
      ).data.subscription;
    });

    return () => {
      selesai = true;
      lepas();
      subscription?.unsubscribe();
    };
  }, [initialize, setUser, setSession, setProfile, fetchProfile]);

  return <>{children}</>;
}
