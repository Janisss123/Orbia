import { hash32 } from './hash.ts';

export const NAME_MIN = 3;
export const NAME_MAX = 16;

// Reserved words and a compact abuse list. Matching is done on a normalised
// form (lower-case, leetspeak folded, separators removed).
const RESERVED = ['orbia', 'admin', 'moderator', 'support', 'official', 'staff', 'system', 'guest', 'anonymous'];
const BLOCKED = [
  'fuck', 'shit', 'cunt', 'bitch', 'nigg', 'fag', 'retard', 'whore', 'slut', 'rape', 'nazi', 'hitler',
  'penis', 'vagina', 'porn', 'dick', 'cock', 'pussy', 'asshole', 'kike', 'spic', 'chink', 'tranny',
  'wank', 'twat', 'bastard', 'hure', 'fotze', 'wichser', 'arschloch', 'schlampe', 'putain', 'merde',
  'puta', 'mierda', 'cazzo',
];

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/0/g, 'o')
    .replace(/1|!|\|/g, 'i')
    .replace(/3/g, 'e')
    .replace(/4|@/g, 'a')
    .replace(/5|\$/g, 's')
    .replace(/7/g, 't')
    .replace(/8/g, 'b')
    .replace(/[^a-z]/g, '');
}

export type NameValidation = { ok: true; value: string } | { ok: false; error: string };

export function validateDisplayName(input: unknown): NameValidation {
  if (typeof input !== 'string') return { ok: false, error: 'Name must be text.' };
  const value = input.trim().replace(/\s+/g, ' ');
  if (value.length < NAME_MIN || value.length > NAME_MAX) {
    return { ok: false, error: `Use ${NAME_MIN}–${NAME_MAX} characters.` };
  }
  if (!/^[A-Za-z0-9 _.-]+$/.test(value)) {
    return { ok: false, error: 'Letters, numbers, spaces, dots, dashes and underscores only.' };
  }
  if (!/[A-Za-z]/.test(value)) return { ok: false, error: 'Include at least one letter.' };
  const n = normalise(value);
  if (RESERVED.some((w) => n.includes(w))) return { ok: false, error: 'That name is reserved.' };
  if (BLOCKED.some((w) => n.includes(w))) return { ok: false, error: 'Please choose a different name.' };
  return { ok: true, value };
}

/** Anonymous public label that never exposes account details. */
export function anonymousLabel(userId: string, isGuest: boolean): string {
  const tag = hash32(userId).toString(16).toUpperCase().padStart(8, '0').slice(0, 4);
  return `${isGuest ? 'Guest' : 'Archer'} ${tag}`;
}
