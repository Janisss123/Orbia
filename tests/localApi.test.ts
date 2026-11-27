import { beforeEach, describe, expect, it, vi } from 'vitest';
import { QUESTIONS } from '@content/questions.ts';
import { createLocalApi } from '@/api/localApi';
import { ApiError } from '@/api/types';

// Minimal browser storage for the local (guest, on-device) adapter.
class MemoryStorage {
  private m = new Map<string, string>();
  getItem(k: string) {
    return this.m.has(k) ? this.m.get(k)! : null;
  }
  setItem(k: string, v: string) {
    this.m.set(k, String(v));
  }
  removeItem(k: string) {
    this.m.delete(k);
  }
  clear() {
    this.m.clear();
  }
}

beforeEach(() => {
  vi.stubGlobal('localStorage', new MemoryStorage());
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-05T10:00:00Z'));
});

describe('guest progress (local mode)', () => {
  it('persists every answer and survives a reload', async () => {
    const api = createLocalApi('guest-1');
    const s = await api.getState();
    const q = QUESTIONS.find((x) => x.id === s.current!.id)!;
    await api.submit(s.date, 0, q.answer);
    // "reload": a brand-new adapter instance reading the same storage
    const again = createLocalApi('guest-1');
    const s2 = await again.getState();
    expect(s2.shots).toHaveLength(1);
    expect(s2.shots[0].result).toBe('bullseye');
    expect(s2.current!.index).toBe(1);
  });

  it('keeps players on the same device separate', async () => {
    const a = createLocalApi('guest-a');
    const s = await a.getState();
    await a.submit(s.date, 0, 1);
    const b = createLocalApi('guest-b');
    expect((await b.getState()).shots).toHaveLength(0);
  });

  it('maps game errors and refuses account-only actions', async () => {
    const api = createLocalApi('guest-2');
    const s = await api.getState();
    await expect(api.submit(s.date, 4, 1)).rejects.toBeInstanceOf(ApiError);
    await expect(api.submit(s.date, 4, 1)).rejects.toMatchObject({ code: 'out_of_order' });
    await expect(api.setName('Robin')).rejects.toMatchObject({ code: 'unauthorized' });
  });

  it('returns copies so callers cannot mutate stored progress', async () => {
    const api = createLocalApi('guest-3');
    const s = await api.getState();
    const r = await api.submit(s.date, 0, 5);
    r.state.shots[0].points = 999999;
    expect((await api.getState()).shots[0].points).not.toBe(999999);
  });

  it('starts fresh when storage is corrupt', async () => {
    localStorage.setItem('orbia.local.v1', '{not json');
    const api = createLocalApi('guest-4');
    expect((await api.getState()).shots).toHaveLength(0);
  });
});
