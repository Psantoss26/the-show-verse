import assert from 'node:assert/strict';
import test from 'node:test';

// Opacidades de los colores de un degradado calculado.
const alphas = (image) =>
  [...image.matchAll(/(?:\/|rgba\([^)]*,)\s*([\d.e-]+)\)/g)].map((m) => Number(m[1]));

test('pinned glass is the same on groups and search, and fades without jumps', {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--no-sandbox'],
  });
  try {
    const page = await browser.newPage();
    await page.goto(process.env.TEST_BASE_URL || 'http://localhost:3000');
    // Exercise the real application stylesheet without requiring a signed-in
    // account with grouped favorites/watchlist data.
    await page.evaluate(() => {
      const glass = 'bg-gradient-to-br from-white/10 to-white/5 backdrop-blur-lg';
      const fixture = document.createElement('div');
      fixture.id = 'grouping-style-fixture';
      fixture.setAttribute('data-group-divider', '');
      fixture.dataset.menuPinned = 'false';
      fixture.innerHTML = `<div class="sv-group-surface ${glass}"></div><input class="transition-all ${glass}">`;
      const backdrop = document.createElement('div');
      backdrop.className = 'sv-upage-bg';
      // El tono lo da la página; sin él, el degradado no es válido.
      fixture.style.setProperty('--upage-tint', '120 90 200');
      document.body.append(backdrop, fixture);
    });
    for (const width of [390, 639, 640, 1280]) {
      await page.setViewportSize({ width, height: 844 });
      for (const pinned of [true, false]) {
        const { start, middle, end } = await page.evaluate(async (pinned) => {
          const fixture = document.getElementById('grouping-style-fixture');
          const read = () => [...fixture.children].map((el) => {
            const s = getComputedStyle(el);
            return { image: s.backgroundImage, color: s.backgroundColor, blur: s.backdropFilter };
          });
          const start = read();
          fixture.dataset.menuPinned = String(pinned);
          read();
          const running = fixture.getAnimations({ subtree: true });
          for (const a of running) {
            a.pause();
            a.currentTime = a.effect.getComputedTiming().duration / 2;
          }
          const middle = read();
          for (const a of running) a.finish();
          return { start, middle, end: read() };
        }, pinned);
        const at = `at ${width}px, pinned=${pinned}`;
        assert.deepEqual(middle[0], middle[1], `same glass halfway ${at}`);
        assert.deepEqual(end[0], end[1], `same glass ${at}`);
        // El degradado se apaga por opacidad; pasar a `none` no se puede animar.
        assert.notEqual(end[0].image, 'none', `gradient stays ${at}`);
        assert.equal(alphas(end[0].image).every((a) => a === 0), pinned, `gradient alpha ${at}`);
        // A mitad de camino, nada está ya en su valor final ni sigue en el inicial.
        for (const key of ['image', 'color', 'blur']) {
          assert.notEqual(middle[0][key], start[0][key], `${key} has started ${at}`);
          assert.notEqual(middle[0][key], end[0][key], `${key} does not jump ${at}`);
        }
        // El radio no cambia: solo se animan la saturación y el brillo.
        for (const s of [start, middle, end]) assert.match(s[0].blur, /^blur\(7px\) /);
      }
    }
  } finally {
    await browser.close();
  }
});
