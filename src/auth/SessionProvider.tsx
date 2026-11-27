import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { SupabaseClient, User } from '@supabase/supabase-js';
import { AUTH_PROVIDERS, LOCAL_MODE, SUPABASE_ANON_KEY, SUPABASE_URL } from '@/config';
import type { GameApi } from '@/api/types';

export interface SessionUser {
  id: string;
  isGuest: boolean;
  email: string | null;
}

export interface AuthActions {
  /** Upgrade the current guest account (keeps all progress) by verifying an email. */
  upgradeWithEmail(email: string): Promise<void>;
  /** Sign in to an existing account with a magic link (switches accounts). */
  signInWithEmail(email: string): Promise<void>;
  /** OAuth: links to the guest account when playing as guest, else signs in. */
  withProvider(provider: string): Promise<void>;
  signOut(): Promise<void>;
  providers: string[];
}

interface SessionState {
  status: 'loading' | 'ready' | 'error';
  error: string | null;
  mode: 'local' | 'supabase';
  api: GameApi | null;
  user: SessionUser | null;
  auth: AuthActions | null;
  /** Bumped whenever identity changes so pages refetch. */
  version: number;
}

const SessionContext = createContext<SessionState | null>(null);

function localPlayerId(): string {
  const KEY = 'orbia.local.playerId';
  try {
    const existing = localStorage.getItem(KEY);
    if (existing) return existing;
    const id = crypto.randomUUID();
    localStorage.setItem(KEY, id);
    return id;
  } catch {
    return crypto.randomUUID();
  }
}

function toUser(u: User | null | undefined): SessionUser | null {
  if (!u) return null;
  return { id: u.id, isGuest: Boolean(u.is_anonymous), email: u.email ?? null };
}

export function SessionProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<SessionState>({
    status: 'loading',
    error: null,
    mode: LOCAL_MODE ? 'local' : 'supabase',
    api: null,
    user: null,
    auth: null,
    version: 0,
  });

  useEffect(() => {
    let cancelled = false;
    let unsubscribe: (() => void) | undefined;

    async function bootLocal() {
      if (!__LOCAL_MODE__) return;
      const { createLocalApi } = await import('@/api/localApi');
      const id = localPlayerId();
      if (cancelled) return;
      setState((s) => ({ ...s, status: 'ready', api: createLocalApi(id), user: { id, isGuest: true, email: null } }));
    }

    async function bootSupabase() {
      const [{ createClient }, { createSupabaseApi }] = await Promise.all([
        import('@supabase/supabase-js'),
        import('@/api/supabaseApi'),
      ]);
      const client: SupabaseClient = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'orbia.auth' },
      });
      const api = createSupabaseApi(client);
      const redirect = `${window.location.origin}/profile`;

      const auth: AuthActions = {
        providers: AUTH_PROVIDERS,
        async upgradeWithEmail(email) {
          const { error } = await client.auth.updateUser({ email }, { emailRedirectTo: redirect });
          if (error) throw new Error(error.message);
        },
        async signInWithEmail(email) {
          const { error } = await client.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect, shouldCreateUser: true } });
          if (error) throw new Error(error.message);
        },
        async withProvider(provider) {
          const { data } = await client.auth.getUser();
          const opts = { provider: provider as 'google', options: { redirectTo: redirect } };
          const { error } = data.user?.is_anonymous ? await client.auth.linkIdentity(opts) : await client.auth.signInWithOAuth(opts);
          if (error) throw new Error(error.message);
        },
        async signOut() {
          await client.auth.signOut();
          await client.auth.signInAnonymously();
        },
      };

      const { data } = await client.auth.getSession();
      let user = toUser(data.session?.user);
      let error: string | null = null;
      if (!user) {
        const res = await client.auth.signInAnonymously();
        if (res.error) error = 'Guest play is unavailable right now. Please sign in to play.';
        user = toUser(res.data.user);
      }
      if (cancelled) return;
      setState((s) => ({ ...s, status: 'ready', api, auth, user, error }));

      const sub = client.auth.onAuthStateChange((_event, session) => {
        const next = toUser(session?.user);
        setState((s) => {
          const changed = s.user?.id !== next?.id || s.user?.isGuest !== next?.isGuest || s.user?.email !== next?.email;
          return changed ? { ...s, user: next, error: next ? null : s.error, version: s.version + 1 } : s;
        });
      });
      unsubscribe = () => sub.data.subscription.unsubscribe();
    }

    (LOCAL_MODE ? bootLocal() : bootSupabase()).catch((e: Error) => {
      if (!cancelled) setState((s) => ({ ...s, status: 'error', error: e.message || 'Could not start ORBIA.' }));
    });
    return () => {
      cancelled = true;
      unsubscribe?.();
    };
  }, []);

  return <SessionContext.Provider value={state}>{children}</SessionContext.Provider>;
}

export function useSession(): SessionState {
  const s = useContext(SessionContext);
  if (!s) throw new Error('useSession outside SessionProvider');
  return s;
}

/** Fetch helper that reruns when identity changes. */
export function useApiData<T>(fetcher: (api: GameApi) => Promise<T>, deps: unknown[] = []) {
  const { api, version, user } = useSession();
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const reload = useCallback(() => setTick((t) => t + 1), []);
  useEffect(() => {
    if (!api) return;
    let alive = true;
    setLoading(true);
    fetcher(api)
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e: Error) => alive && setError(e))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [api, version, user?.id, tick, ...deps]);
  return useMemo(() => ({ data, error, loading, reload, setData }), [data, error, loading, reload]);
}
