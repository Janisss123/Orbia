// End-to-end: play a full daily run in local mode and capture key screens.
const { chromium } = require('playwright');
const base = process.env.BASE || 'http://localhost:5173';
const OUT = process.env.OUT || require('os').tmpdir();
(async () => {
  const b = await chromium.launch();
  const vw = +(process.env.VW || 1280), vh = +(process.env.VH || 900);
  const ctx = await b.newContext({ viewport: { width: vw, height: vh }, deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  await p.goto(base + '/');
  await p.evaluate(() => localStorage.clear());
  await p.goto(base + '/');
  await p.getByTestId('play-daily').click();
  await p.waitForSelector('[data-testid=answer-input]');
  await p.waitForSelector('[data-testid=game-host] canvas', { timeout: 20000 });
  await p.waitForTimeout(300);
  const tag = process.env.TAG || 'd';
  const fast = process.env.FAST === '1';
  for (let i = 0; i < 7; i++) {
    const text = await p.locator('#question-text').innerText();
    const answer = await p.evaluate(async (t) => {
      const { QUESTIONS } = await import('/content/questions.ts');
      return QUESTIONS.find((q) => q.text === t).answer;
    }, text);
    // vary accuracy: exact, 3%, 10%, 30%, 3x, exact, 12%
    const f = [0, 0.03, 0.1, 0.3, 2, 0, -0.12][i];
    let guess = f === 0 ? answer : answer + Math.abs(answer) * f;
    if (Math.abs(answer) < 20 && f !== 0) guess = answer + (f > 1 ? 10 : 1);
    guess = Math.round(guess * 100) / 100;
    await p.getByTestId('answer-input').fill(String(guess));
    if (i === 0) await p.screenshot({ path: `${OUT}/${tag}-aim.png`, fullPage: true });
    await p.getByTestId('fire').click();
    if (i === 0 && !fast) { await p.waitForTimeout(450); await p.screenshot({ path: `${OUT}/${tag}-draw.png` }); }
    await p.waitForSelector('[data-testid=reveal]', { timeout: 20000 });
    if (i === 0) await p.screenshot({ path: `${OUT}/${tag}-reveal.png`, fullPage: true });
    if (i === 3) await p.screenshot({ path: `${OUT}/${tag}-reveal-miss.png`, fullPage: true });
    if (i === 2) {
      // interrupted session: reload mid-run and make sure progress is restored
      await p.reload();
      await p.waitForSelector('[data-testid=answer-input]');
      await p.waitForSelector('[data-testid=game-host] canvas', { timeout: 20000 });
      await p.waitForTimeout(400);
      await p.screenshot({ path: `${OUT}/${tag}-restored.png` });
      const label = await p.locator('form .label').first().innerText();
      console.log('after reload:', label);
      continue;
    }
    await p.getByTestId('next').click();
  }
  await p.waitForURL('**/results', { timeout: 10000 });
  await p.waitForTimeout(2200);
  await p.screenshot({ path: `${OUT}/${tag}-results.png`, fullPage: true });
  const score = await p.locator('main').innerText();
  console.log(score.split('\n').slice(0, 12).join(' | '));
  // replay protection: going to /play redirects to results
  await p.goto(base + '/play');
  await p.waitForURL('**/results', { timeout: 10000 });
  console.log('replay redirected to results: ok');
  await p.goto(base + '/profile'); await p.waitForTimeout(1200);
  await p.screenshot({ path: `${OUT}/${tag}-profile.png`, fullPage: true });
  await p.goto(base + '/leaderboard'); await p.waitForTimeout(800);
  await p.screenshot({ path: `${OUT}/${tag}-leaderboard.png`, fullPage: true });
  await p.goto(base + '/freeplay'); await p.waitForTimeout(300);
  console.log('freeplay route ->', new URL(p.url()).pathname);
  console.log('errors:', errors.filter(e => !e.includes('DevTools')).slice(0, 10));
  await b.close();
})().catch(e => { console.error('E2E FAILED', e); process.exit(1); });
