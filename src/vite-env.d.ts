/// <reference types="vite/client" />
declare const __LOCAL_MODE__: boolean;
interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_ANON_KEY?: string;
  readonly VITE_AUTH_PROVIDERS?: string;
  readonly VITE_SITE_URL?: string;
  readonly VITE_ROUTER?: 'memory';
}
