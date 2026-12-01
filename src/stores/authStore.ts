import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { safeLocalStorage } from '../lib/safeStorage';
import type { User as SupabaseUser, Session } from '@supabase/supabase-js';
import { getSupabase, perluSupabaseSaatMulai } from '../lib/supabaseLazy';
import { useSettingsStore } from './settingsStore';
import { guestUserProfile, isGuest, useGuestStore } from './guestStore';

// Claim the daily login/streak bonus at most once per app session.
let dailyBonusClaimed = false;

export interface UserProfile {
  id: string;
  email: string;
  full_name: string | null;
  avatar_url: string | null;
  ecopoints_balance: number;
  total_distance_km: number;
  total_walks: number;
  total_co2_saved_grams: number;
  current_streak: number;
  longest_streak: number;
  last_walk_date: string | null;
  subscription_tier: string;
  xp: number;
  level: number;
  tier: string;
  created_at: string;
  updated_at: string;
  onboarding_completed?: boolean;
  deletion_scheduled_at?: string | null;
}

// Helper to call our email API. Codes are made and checked on the server; the browser only holds a signed challenge.
async function sendEmailApi(body: Record<string, string>) {
  const res = await fetch('/api/auth/email', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({ error: 'Email send failed' }));
    throw new Error(data.error || 'Failed to send email');
  }
  return res.json();
}

interface PendingVerification {
  email: string;
  password: string;
  fullName: string;
  /** Signed by the server; binds the email and expiry to the mailed code. Not the code itself. */
  challenge: string;
  expiresAt: number;
}

interface AuthState {
  // State
  user: SupabaseUser | null;
  session: Session | null;
  profile: UserProfile | null;
  isLoading: boolean;
  isInitialized: boolean;
  error: string | null;
  pendingVerification: PendingVerification | null;

  // Actions
  setUser: (user: SupabaseUser | null) => void;
  setSession: (session: Session | null) => void;
  setProfile: (profile: UserProfile | null) => void;
  setLoading: (loading: boolean) => void;
  setError: (error: string | null) => void;
  setInitialized: (initialized: boolean) => void;

  // Auth actions
  signInWithGoogle: () => Promise<void>;
  signInWithEmail: (email: string, password: string) => Promise<boolean>;
  signUpWithEmail: (email: string, password: string, fullName: string) => Promise<boolean>;
  verifyOtp: (code: string) => Promise<boolean>;
  resendOtp: () => Promise<boolean>;
  sendResetPasswordEmail: (email: string) => Promise<boolean>;
  resetPassword: (token: string, newPassword: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  fetchProfile: () => Promise<void>;
  updateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  initialize: () => Promise<void>;
  completeOnboarding: () => void;
  /** Enter the app as a guest (no account; local profile, see guestStore). Ignored while signed in. */
  enterGuest: () => void;
  /** Leave guest mode ("Keluar dari mode tamu"); the local records stay on the device. */
  leaveGuest: () => void;
}

export const useAuthStore = create<AuthState>()(
  persist(
    (set, get) => ({
      // Initial state
      user: null,
      session: null,
      profile: null,
      isLoading: true,
      isInitialized: false,
      error: null,
      pendingVerification: null,

      // Setters
      setUser: (user) => set({ user }),
      setSession: (session) => set({ session }),
      setProfile: (profile) => set({ profile }),
      setLoading: (isLoading) => set({ isLoading }),
      setError: (error) => set({ error }),
      setInitialized: (isInitialized) => set({ isInitialized }),

      // Sign in with Google OAuth
      signInWithGoogle: async () => {
        if (isGuest()) useGuestStore.getState().exit();
        try {
          set({ isLoading: true, error: null });
          const { error } = await (await getSupabase()).auth.signInWithOAuth({
            provider: 'google',
            options: {
              redirectTo: `${window.location.origin}/auth/callback`,
              queryParams: {
                access_type: 'offline',
              },
            },
          });
          if (error) throw error;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to sign in';
          set({ error: message, isLoading: false });
        }
      },

      // Sign in with email/password
      signInWithEmail: async (email: string, password: string) => {
        if (isGuest()) useGuestStore.getState().exit();
        try {
          set({ isLoading: true, error: null });
          const { data, error } = await (await getSupabase()).auth.signInWithPassword({ email, password });
          if (error) throw error;
          if (data.user) {
            // Don't block login on the profile fetch (can hang on supabase-js's
            // auth lock). Set session + clear loading immediately; the profile
            // loads in the background (pages are null-safe).
            set({ user: data.user, session: data.session, isLoading: false });
            void get().fetchProfile();
            return true;
          }
          return false;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to sign in';
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Sign up with email/password — sends OTP verification first
      signUpWithEmail: async (email: string, password: string, fullName: string) => {
        if (isGuest()) useGuestStore.getState().exit();
        try {
          set({ isLoading: true, error: null });

          // The server mails a code and returns a signed challenge; the account is created only after the code is entered.
          const { challenge, expiresAt } = await sendEmailApi({ action: 'start-signup', email, name: fullName });

          set({
            pendingVerification: { email, password, fullName, challenge, expiresAt },
            isLoading: false,
          });
          return true;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to sign up';
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Verify OTP and complete signup
      verifyOtp: async (code: string) => {
        const { pendingVerification } = get();
        if (!pendingVerification) {
          set({ error: 'No pending verification' });
          return false;
        }

        if (Date.now() > pendingVerification.expiresAt) {
          set({ error: 'Verification code expired. Please sign up again.', pendingVerification: null });
          return false;
        }

        try {
          set({ isLoading: true, error: null });
          const { email, password, fullName, challenge } = pendingVerification;

          // The server checks the code, creates the confirmed account and sends the welcome email.
          await sendEmailApi({ action: 'complete-signup', email, name: fullName, password, challenge, code: code.trim() });

          const { data, error } = await (await getSupabase()).auth.signInWithPassword({ email, password });
          if (error) throw error;

          if (data.user) {
            set({ user: data.user, session: data.session, pendingVerification: null });
            await get().fetchProfile();
            set({ isLoading: false });
            return true;
          }
          set({ isLoading: false });
          return false;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to create account';
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Resend OTP
      resendOtp: async () => {
        const { pendingVerification } = get();
        if (!pendingVerification) {
          set({ error: 'No pending verification' });
          return false;
        }
        try {
          set({ isLoading: true, error: null });
          const { challenge, expiresAt } = await sendEmailApi({
            action: 'start-signup',
            email: pendingVerification.email,
            name: pendingVerification.fullName,
          });

          set({
            pendingVerification: { ...pendingVerification, challenge, expiresAt },
            isLoading: false,
          });
          return true;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to resend code';
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Send reset password email
      sendResetPasswordEmail: async (email: string) => {
        if (isGuest()) useGuestStore.getState().exit();
        try {
          set({ isLoading: true, error: null });
          const { error } = await (await getSupabase()).auth.resetPasswordForEmail(email, {
            redirectTo: `${window.location.origin}/auth/callback?type=recovery`,
          });
          if (error) throw error;

          set({ isLoading: false });
          return true;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to send reset email';
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Reset password with new password (after callback)
      resetPassword: async (_token: string, newPassword: string) => {
        try {
          set({ isLoading: true, error: null });
          const { error } = await (await getSupabase()).auth.updateUser({ password: newPassword });
          if (error) throw error;
          set({ isLoading: false });
          return true;
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to reset password';
          set({ error: message, isLoading: false });
          return false;
        }
      },

      // Sign out
      signOut: async () => {
        if (isGuest()) {
          get().leaveGuest();
          return;
        }
        try {
          set({ isLoading: true, error: null });
          const { error } = await (await getSupabase()).auth.signOut();
          if (error) throw error;
        } catch (err) {
          console.error('Sign out error:', err);
        } finally {
          // Always clear all state regardless of signOut result
          set({
            user: null,
            session: null,
            profile: null,
            pendingVerification: null,
            isLoading: false,
            error: null,
          });
          // Clear persisted auth data
          localStorage.removeItem('breeva-auth-storage');
        }
      },

      // Fetch user profile from database
      fetchProfile: async () => {
        const { user } = get();
        if (!user) return;

        try {
          // Bound the query: supabase-js can hang on its navigator-locks auth lock
          // (slow/contended) with no timeout, which would freeze the post-login
          // transition since callers await this. On timeout we proceed without a
          // profile (pages are null-safe); it loads on the next fetch.
          const queryPromise = (await getSupabase())
            .from('users')
            .select('*')
            .eq('id', user.id)
            .single();
          const { data, error } = await Promise.race([
            queryPromise,
            new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('PROFILE_FETCH_TIMEOUT')), 6000)),
          ]);

          if (error && error.code === 'PGRST116') {
            // User row not found yet (auth trigger may still be running).
            // Use upsert with ON CONFLICT DO NOTHING + a follow-up select to
            // avoid a unique-key violation race with the handle_new_user
            // trigger defined in schema.sql.
            const emailFallback =
              user.email ?? (user.user_metadata?.email as string | undefined) ?? '';
            if (!emailFallback) {
              throw new Error('User has no email — cannot create profile');
            }
            const newProfile = {
              id: user.id,
              email: emailFallback,
              full_name: user.user_metadata?.full_name || user.user_metadata?.name || null,
              avatar_url: user.user_metadata?.avatar_url || null,
              ecopoints_balance: 0,
              total_distance_km: 0,
              total_walks: 0,
              current_streak: 0,
              longest_streak: 0,
              last_walk_date: null,
              subscription_tier: 'free',
            };

            const { error: upsertError } = await (await getSupabase())
              .from('users')
              .upsert(newProfile, { onConflict: 'id', ignoreDuplicates: true });
            if (upsertError) throw upsertError;

            const { data: created, error: refetchError } = await (await getSupabase())
              .from('users')
              .select('*')
              .eq('id', user.id)
              .single();
            if (refetchError) throw refetchError;
            set({ profile: created as UserProfile });
          } else if (error) {
            throw error;
          } else {
            set({ profile: data as UserProfile });
          }

          // Once per session: claim the daily login + streak bonus (idempotent
          // server-side). Refetch to reflect the new balance/level if granted.
          if (!dailyBonusClaimed) {
            dailyBonusClaimed = true;
            (await getSupabase()).rpc('claim_daily_bonus', { p_user_id: user.id }).then(
              ({ data: bonus }) => { if (bonus && bonus > 0) get().fetchProfile(); },
              () => {},
            );
            // First profile load of the session also reconciles settings from cloud
            // (cloud wins except keys the user changed this session). Fire-and-forget.
            void useSettingsStore.getState().hydrateFromCloud(user.id);
          }
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to load profile';
          set({ error: message });
        }
      },

      // Update user profile
      updateProfile: async (updates) => {
        const { user } = get();
        if (!user) return;

        try {
          set({ isLoading: true, error: null });
          const { data, error } = await (await getSupabase())
            .from('users')
            .update({ ...updates, updated_at: new Date().toISOString() })
            .eq('id', user.id)
            .select()
            .single();

          if (error) throw error;
          set({ profile: data as UserProfile, isLoading: false });
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Failed to update profile';
          set({ error: message, isLoading: false });
        }
      },

      // Initialize auth state
      initialize: async () => {
        // A guest has no session to check: no request to the account server. M-D24: nor does a visitor without a session
        // saved on this device (outside the sign-in pages): the account client is not even loaded.
        if (isGuest() || !perluSupabaseSaatMulai()) {
          set({ isLoading: false, isInitialized: true });
          return;
        }
        try {
          set({ isLoading: true });

          // Race the session check against a timeout to prevent infinite loading
          const sessionPromise = (await getSupabase()).auth.getSession();
          const timeoutPromise = new Promise<null>((resolve) => setTimeout(() => resolve(null), 8000));
          const result = await Promise.race([sessionPromise, timeoutPromise]);

          if (result && 'data' in result && result.data.session) {
            set({ user: result.data.session.user, session: result.data.session });
            // Await profile fetch so pages have profile data ready
            await get().fetchProfile().catch(console.error);
          }

          set({ isLoading: false, isInitialized: true });
        } catch (err) {
          // AbortError from navigator.locks is non-fatal — retry once silently
          if (err instanceof Error && err.name === 'AbortError') {
            try {
              const { data } = await (await getSupabase()).auth.getSession();
              if (data.session) {
                set({ user: data.session.user, session: data.session });
                await get().fetchProfile().catch(console.error);
              }
            } catch { /* give up */ }
            set({ isLoading: false, isInitialized: true });
            return;
          }
          const message = err instanceof Error ? err.message : 'Failed to initialize';
          set({ error: message, isLoading: false, isInitialized: true });
        }
      },

      // Mark onboarding as completed. Persist server-side so the flag survives
      // device reinstall — relying on localStorage alone forces re-onboarding
      // every time the PWA is reinstalled or the browser is reset.
      completeOnboarding: () => {
        const { profile, user } = get();
        if (profile) {
          set({ profile: { ...profile, onboarding_completed: true } });
        }
        localStorage.setItem('breeva_onboarding_completed', 'true');
        if (user && !isGuest()) {
          void getSupabase().then((sb) => sb
            .from('users')
            .update({ onboarding_completed: true })
            .eq('id', user.id)
            .then(() => { /* non-blocking */ }));
        }
      },

      enterGuest: () => {
        if (get().user) return;
        useGuestStore.getState().enter();
      },

      leaveGuest: () => {
        useGuestStore.getState().exit();
      },
    }),
    {
      name: 'breeva-auth-storage',
      storage: createJSONStorage(() => safeLocalStorage), // blocked site data must not stop the app from starting
      partialize: (state) => ({
        // Only persist minimal data — session is managed by Supabase
        profile: state.profile,
        // Do NOT persist pendingVerification — contains the password and the signup challenge
      }),
      onRehydrateStorage: () => (state) => {
        if (state) {
          // Clear expired pending verification on rehydrate
          if (state.pendingVerification && Date.now() > state.pendingVerification.expiresAt) {
            state.pendingVerification = null;
          }
          console.log('Auth store rehydrated');
        }
      },
    }
  )
);

// Guest mode mirrors the local guest profile into `profile`, so every page that reads the profile shows the local
// numbers; leaving guest mode clears it.
function syncGuestProfile(active: boolean, wasActive: boolean) {
  if (active) {
    useAuthStore.setState({ profile: guestUserProfile(useGuestStore.getState().profile), isLoading: false, isInitialized: true });
  } else if (wasActive && !useAuthStore.getState().user) {
    useAuthStore.setState({ profile: null });
  }
}
useGuestStore.subscribe((s, prev) => syncGuestProfile(s.active, prev.active));
syncGuestProfile(useGuestStore.getState().active, false);
