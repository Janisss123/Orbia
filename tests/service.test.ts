import { beforeEach, describe, expect, it } from 'vitest';
import { QUESTIONS } from '@content/questions.ts';
import { GameService } from '@core/service.ts';
import { MemoryRepo } from '@core/memoryRepo.ts';
import { MAX_DAILY_SCORE, referenceScale } from '@core/scoring.ts';
import { GameError } from '@core/types.ts';

let now = new Date('2026-12-01T12:00:00Z');
const clock = () => now;
let repo: MemoryRepo;
let svc: GameService;
const alice = { userId: 'alice', isGuest: false };
const bob = { userId: 'bob', isGuest: true };

async function answerFor(player: typeof alice, offsetFactor = 0) {
  const state = await svc.getDailyState(player);
  const q = QUESTIONS.find((x) => x.id === state.current!.id)!;
  const ans = offsetFactor === 0 ? q.answer : q.answer + referenceScale(q) * offsetFactor;
  return svc.submitAnswer(player, { date: state.date, index: state.current!.index, answer: ans });
}

async function playAll(player: typeof alice, offsetFactor = 0) {
  for (let i = 0; i < 7; i++) await answerFor(player, offsetFactor);
}

beforeEach(() => {
  now = new Date('2026-12-01T12:00:00Z');
  repo = new MemoryRepo(QUESTIONS, undefined, clock);
  svc = new GameService(repo, clock);
});

describe('daily challenge flow', () => {
  it('gives every player the same 7 questions on the same UTC date', async () => {
    const a = await svc.getDailyState(alice);
    const b = await svc.getDailyState(bob);
    expect(a.current!.id).toBe(b.current!.id);
    expect((await repo.getChallenge('2026-12-01'))!.questionIds).toHaveLength(7);
  });

  it('never reveals the answer before submission', async () => {
    const s = await svc.getDailyState(alice);
    expect(JSON.stringify(s.current)).not.toMatch(/answer|source/);
    expect(s.shots).toHaveLength(0);
  });

  it('scores a perfect run at exactly 7,000 and caps at 7 answers', async () => {
    await playAll(alice);
    const s = await svc.getDailyState(alice);
    expect(s.complete).toBe(true);
    expect(s.totalScore).toBe(MAX_DAILY_SCORE);
    expect(s.current).toBeNull();
    await expect(svc.submitAnswer(alice, { date: s.date, index: 7, answer: 1 })).rejects.toThrow(GameError);
    const r = await svc.getResults(alice);
    expect(r.counts.bullseye).toBe(7);
    expect(r.totalScore).toBe(7000);
  });

  it('treats a duplicate submission as idempotent and never rescores', async () => {
    const s = await svc.getDailyState(alice);
    const q = QUESTIONS.find((x) => x.id === s.current!.id)!;
    const first = await svc.submitAnswer(alice, { date: s.date, index: 0, answer: q.answer * 3 + 1 });
    const again = await svc.submitAnswer(alice, { date: s.date, index: 0, answer: q.answer });
    expect(again.duplicate).toBe(true);
    expect(again.shot.points).toBe(first.shot.points);
    expect(again.state.totalScore).toBe(first.state.totalScore);
    expect(again.state.shots).toHaveLength(1);
  });

  it('rejects out-of-order and invalid submissions', async () => {
    const s = await svc.getDailyState(alice);
    await expect(svc.submitAnswer(alice, { date: s.date, index: 3, answer: 1 })).rejects.toMatchObject({ code: 'out_of_order' });
    await expect(svc.submitAnswer(alice, { date: s.date, index: 0, answer: 'x' })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(svc.submitAnswer(alice, { date: s.date, index: 0, answer: Number.NaN })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(svc.submitAnswer(alice, { date: 'nope', index: 0, answer: 1 })).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(svc.submitAnswer(alice, { date: '2026-11-20', index: 0, answer: 1 })).rejects.toMatchObject({ code: 'challenge_closed' });
    await expect(svc.submitAnswer(alice, { date: '2026-12-02', index: 0, answer: 1 })).rejects.toMatchObject({ code: 'challenge_closed' });
  });

  it('resumes an interrupted session from saved progress', async () => {
    await answerFor(alice);
    await answerFor(alice, 0.2);
    // simulate a reload: brand-new service over the same storage
    const svc2 = new GameService(new MemoryRepo(QUESTIONS, repo.data, clock), clock);
    const s = await svc2.getDailyState(alice);
    expect(s.shots).toHaveLength(2);
    expect(s.current!.index).toBe(2);
    expect(s.shots[0].result).toBe('bullseye');
    expect(s.shots[1].result).toBe('close');
  });

  it('resets at 00:00 UTC and keeps the old challenge immutable', async () => {
    const day1 = await svc.getDailyState(alice);
    const ids1 = [...(await repo.getChallenge('2026-12-01'))!.questionIds];
    now = new Date('2026-12-01T23:59:59Z');
    expect((await svc.getDailyState(alice)).date).toBe('2026-12-01');
    now = new Date('2026-12-02T00:00:00Z');
    const day2 = await svc.getDailyState(alice);
    expect(day2.date).toBe('2026-12-02');
    expect(day2.current!.id).not.toBe(day1.current!.id);
    expect((await repo.getChallenge('2026-12-01'))!.questionIds).toEqual(ids1);
    expect(day2.resetsAt).toBe('2026-12-03T00:00:00.000Z');
  });

  it('lets a run started before midnight finish inside the grace window only', async () => {
    now = new Date('2026-12-01T23:58:00Z');
    await answerFor(alice);
    now = new Date('2026-12-02T00:30:00Z');
    const s = await svc.getDailyState(alice);
    expect(s.date).toBe('2026-12-01');
    expect(s.inGrace).toBe(true);
    for (let i = 1; i < 7; i++) await answerFor(alice);
    const r = await svc.getResults(alice, '2026-12-01');
    expect(r.totalScore).toBe(7000);
    // after finishing, today's challenge is served
    expect((await svc.getDailyState(alice)).date).toBe('2026-12-02');

    // a different player whose grace window expired
    now = new Date('2026-12-01T23:50:00Z');
    await answerFor(bob);
    now = new Date('2026-12-02T01:00:01Z');
    const sb = await svc.getDailyState(bob);
    expect(sb.date).toBe('2026-12-02');
    await expect(svc.submitAnswer(bob, { date: '2026-12-01', index: 1, answer: 1 })).rejects.toMatchObject({ code: 'challenge_closed' });
  });

  it('does not create new attempts for yesterday after midnight', async () => {
    now = new Date('2026-12-02T00:10:00Z');
    await expect(svc.submitAnswer(alice, { date: '2026-12-01', index: 0, answer: 1 })).rejects.toMatchObject({ code: 'challenge_closed' });
  });

  it('refuses results until all 7 shots are done', async () => {
    await answerFor(alice);
    await expect(svc.getResults(alice)).rejects.toMatchObject({ code: 'not_complete' });
  });
});

describe('streaks, stats and profile', () => {
  it('counts a streak only for full completions on consecutive days', async () => {
    await playAll(alice);
    now = new Date('2026-12-02T08:00:00Z');
    await playAll(alice, 0.2);
    let p = await svc.getProfile(alice);
    expect(p.stats.currentStreak).toBe(2);
    expect(p.stats.effectiveStreak).toBe(2);
    expect(p.stats.challengesCompleted).toBe(2);
    expect(p.stats.bestScore).toBe(7000);
    expect(p.stats.totalPoints).toBe(7000 + 3500);
    expect(p.stats.counts.bullseye).toBe(7);
    expect(p.stats.counts.close).toBe(7);
    expect(p.history.map((h) => h.date)).toEqual(['2026-12-02', '2026-12-01']);

    now = new Date('2026-12-03T08:00:00Z');
    await answerFor(alice); // partial — not a completion
    now = new Date('2026-12-04T08:00:00Z');
    p = await svc.getProfile(alice);
    expect(p.stats.effectiveStreak).toBe(0);
    expect(p.stats.longestStreak).toBe(2);
    await playAll(alice);
    p = await svc.getProfile(alice);
    expect(p.stats.currentStreak).toBe(1);
    expect(p.stats.longestStreak).toBe(2);
  });
});

describe('leaderboard & percentile', () => {
  it('uses only completed attempts for the same day, with honest small-sample handling', async () => {
    await playAll(alice);
    await answerFor(bob); // incomplete
    const lb = await svc.getLeaderboard(alice);
    expect(lb.entries).toHaveLength(1);
    expect(lb.entries[0]).toMatchObject({ rank: 1, score: 7000, isMe: true });
    expect(lb.me!.percentile).toBeNull();
    const r = await svc.getResults(alice);
    expect(r.comparison).toMatchObject({ rank: 1, totalPlayers: 1, percentile: null });
  });

  it('computes real percentiles once enough players finish, and ranks ties', async () => {
    const offsets = [0, 0.2, 0.2, 0.5, 0.5, 2, 2]; // bullseye, close, far, wrong under v2
    const players = offsets.map((_, i) => ({ userId: `p${i}`, isGuest: i % 2 === 0 }));
    for (let i = 0; i < players.length; i++) {
      now = new Date(`2026-12-01T1${i}:00:00Z`);
      await playAll(players[i], offsets[i]);
    }
    const r = await svc.getResults(players[1]);
    expect(r.totalScore).toBe(3500);
    expect(r.comparison.rank).toBe(2);
    expect(r.comparison.outperformed).toBe(4);
    expect(r.comparison.percentile).toBe(Math.floor((100 * 4) / 6));
    const lb = await svc.getLeaderboard(players[2]);
    expect(lb.entries.map((e) => e.rank)).toEqual([1, 2, 2, 4, 4, 6, 6]);
    expect(lb.entries[1].displayName).not.toEqual(lb.entries[2].displayName);
    expect(lb.entries.filter((e) => e.isMe)).toHaveLength(1);
    expect(lb.totalPlayers).toBe(7);
    // guests get anonymous labels
    expect(lb.entries[0].displayName).toMatch(/^(Guest|Archer) [0-9A-F]{4}$/);
    // other days are not mixed in
    now = new Date('2026-12-02T10:00:00Z');
    expect((await svc.getLeaderboard(players[0])).entries).toHaveLength(0);
    expect((await svc.getLeaderboard(players[0], '2026-12-01')).entries).toHaveLength(7);
  });
});

describe('display names', () => {
  it('validates, enforces uniqueness and blocks guests', async () => {
    await expect(svc.setDisplayName(bob, 'BobTheArcher')).rejects.toMatchObject({ code: 'unauthorized' });
    await expect(svc.setDisplayName(alice, 'ab')).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(svc.setDisplayName(alice, 'Admin')).rejects.toMatchObject({ code: 'invalid_input' });
    await expect(svc.setDisplayName(alice, 'sh1thead')).rejects.toMatchObject({ code: 'invalid_input' });
    const p = await svc.setDisplayName(alice, '  Robin   Hood ');
    expect(p.displayName).toBe('Robin Hood');
    await expect(svc.setDisplayName({ userId: 'carol', isGuest: false }, 'robin hood')).rejects.toMatchObject({ code: 'name_taken' });
  });
});

describe('scoring version migration', () => {
  it('stamps new challenges with the current version and uses only active questions', async () => {
    const s = await svc.getDailyState(alice);
    expect(s.scoringVersion).toBe('v2');
    const ch = (await repo.getChallenge(s.date))!;
    const byId = new Map(QUESTIONS.map((q) => [q.id, q]));
    for (const id of ch.questionIds) expect(byId.get(id)!.active).toBe(true);
  });

  it('keeps scoring a challenge published under v1 with v1 thresholds, even on retired questions', async () => {
    // a challenge that was published before the switch, using launch-era (now retired) questions
    const legacy = ['geo-001', 'geo-002', 'gen-001', 'his-001', 'sci-001', 'nat-001', 'spo-004'];
    await repo.insertChallengeIfAbsent({ date: '2026-12-01', questionIds: legacy, scoringVersion: 'v1', publishedAt: now.toISOString() });
    const s = await svc.getDailyState(alice);
    expect(s.scoringVersion).toBe('v1');
    expect(s.current!.id).toBe('geo-001');
    // 54 countries; 59 is 9 % off: "extremely close" under v2, but only "close" under v1
    const r = await svc.submitAnswer(alice, { date: s.date, index: 0, answer: 59 });
    expect(r.shot.result).toBe('close');
    expect(r.shot.points).toBe(500);
  });
});
