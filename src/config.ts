export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY ?? '';
export const LOCAL_MODE: boolean = __LOCAL_MODE__;
export const AUTH_PROVIDERS = (import.meta.env.VITE_AUTH_PROVIDERS ?? '')
  .split(',')
  .map((s) => s.trim().toLowerCase())
  .filter((s) => ['google', 'github', 'discord', 'apple', 'twitter', 'facebook', 'gitlab', 'azure', 'twitch'].includes(s));
export const SITE_URL = (import.meta.env.VITE_SITE_URL ?? '').replace(/^https?:\/\//, '').replace(/\/$/, '');
