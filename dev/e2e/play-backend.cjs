// Backend-mode E2E against dev/mock-backend.ts (see dev/README.md).
const { chromium } = require('playwright');
const BASE = process.env.BASE || 'http://localhost:5174';
const OUT = process.env.OUT || require('os').tmpdir();
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => m.type() === 'error' && errs.push(m.text()));
  await p.goto(BASE + '/'); await p.waitForSelector('[data-testid=play-daily]');
  await p.waitForTimeout(800);
  await p.screenshot({ path: OUT + '/be-home.png', fullPage: true });
  console.log('local banner shown:', await p.getByText('Local mode').count());
  await p.getByTestId('play-daily').click();
  await p.waitForSelector('[data-testid=game-host] canvas');
  for (let i = 0; i < 7; i++) {
    await p.getByTestId('answer-input').fill(String([50, 7, 2000, 9, 1000, 300, 12][i]));
    await p.getByTestId('fire').click();
    await p.waitForSelector('[data-testid=reveal]');
    if (i === 0) { await p.getByTestId('answer-input').count(); }
    await p.getByTestId('next').click();
  }
  await p.waitForURL('**/results'); await p.waitForTimeout(2200);
  await p.screenshot({ path: OUT + '/be-results.png' });
  console.log((await p.locator('main').innerText()).split('\n').slice(0, 8).join(' | '));
  await p.goto(BASE + '/leaderboard'); await p.waitForTimeout(900);
  await p.screenshot({ path: OUT + '/be-lb.png', fullPage: true });
  await p.goto(BASE + '/profile'); await p.waitForTimeout(900);
  await p.screenshot({ path: OUT + '/be-profile.png', fullPage: true });
  // reload keeps the same anonymous session (guest persistence)
  await p.goto(BASE + '/play'); await p.waitForURL('**/results');
  console.log('session persisted across reload: ok');
  console.log('errors:', errs);
  await b.close();
})().catch(e => { console.error('FAILED', e.message); process.exit(1); });
