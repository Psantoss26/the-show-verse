import assert from 'node:assert/strict';
import test from 'node:test';

test('season mobile hero reserves space for its title, actions and compact scoreboard', {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--no-sandbox'],
  });
  try {
    for (const [width, height] of [[390, 844], [390, 560], [550, 950], [360, 640]]) {
      const page = await browser.newPage({
        viewport: { width, height }, isMobile: true, hasTouch: true,
      });
      const errors = [];
      page.on('pageerror', (error) => errors.push(error.message));
      await page.goto(`${process.env.TEST_BASE_URL || 'http://localhost:3000'}/details/tv/1399/season/1`);
      const holder = page.locator('[data-mobile-reveal-stats]');
      await holder.locator('[data-scoreboard-toolbar]').waitFor();
      await page.waitForTimeout(1200);
      const posterEdge = await page.locator('.sv-mobile-poster-entry').evaluate((el) => {
        const extension = Array.from(el.children).find((child) => getComputedStyle(child).filter === 'blur(12px)');
        return {
          mask: extension?.style.maskImage,
          position: el.querySelector('.relative.overflow-hidden img')?.style.objectPosition,
        };
      });
      assert.ok(posterEdge.mask?.includes('64px'), 'season uses the same 64px edge fade as DetailsClient');
      assert.equal(posterEdge.position, 'center center', 'preserve the centered poster crop');
      const readLayout = () => holder.evaluate((el) => {
        const nav = document.querySelector('.sv-navbar-bottom-shift');
        const stats = el.querySelector('[data-scoreboard-stats]');
        return {
          gap: nav.offsetTop - el.getBoundingClientRect().bottom,
          cover: getComputedStyle(el).getPropertyValue('--mobile-cover-h'),
          state: el.dataset.mobileRevealStats,
          statsHeight: stats?.getBoundingClientRect().height || 0,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      });
      const initial = await readLayout();
      assert.equal(initial.state, 'hidden');
      assert.ok(initial.statsHeight <= 2, 'season must start compact');
      assert.ok(initial.gap >= 19 && initial.gap <= 22, `reserve 20px above navigation at ${width}×${height}: ${initial.gap}`);
      assert.equal(initial.overflow, false);
      await page.evaluate(() => window.scrollTo({ top: 260, behavior: 'instant' }));
      await page.waitForTimeout(650);
      const expanded = await readLayout();
      assert.equal(expanded.state, 'shown');
      assert.equal(expanded.cover, initial.cover, 'stats expansion must not resize the poster');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(650);
      const reset = await readLayout();
      assert.equal(reset.state, 'hidden');
      assert.ok(reset.gap >= 19 && reset.gap <= 22);
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-scoreboard-stats]').first().evaluate((el) => el.inert), false);
      assert.deepEqual(errors, [], 'no browser runtime or ResizeObserver errors');
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

// Run against a local app with PLAYWRIGHT_MODULE pointing to an installed
// Playwright module. No browser dependency is required for the unit suite.
test('mobile scoreboard starts compact, expands on scroll and collapses at the top', {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--no-sandbox'],
  });
  try {
    for (const reducedMotion of ['no-preference', 'reduce']) {
      const page = await browser.newPage({
        viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, reducedMotion,
      });
      await page.goto(`${process.env.TEST_BASE_URL || 'http://localhost:3000'}/details/movie/550`);
      await page.locator('[data-mobile-reveal-stats] [data-scoreboard-stats]').waitFor({ state: 'attached' });
      await page.waitForTimeout(2500);
      const result = await page.evaluate(async () => {
        const row = document.querySelector('[data-mobile-reveal-stats] [data-scoreboard-stats]');
        const holder = row.closest('[data-mobile-reveal-stats]');
        const initialHidden = holder.dataset.mobileRevealStats === 'hidden' && row.inert;
        // La fila toma su alto final de golpe (animar su alto recolocaba la
        // ficha en cada fotograma); lo que se ve crecer es el recorte del
        // panel. Alto visible = alto de la fila − recorte inferior del panel.
        const panel = row.closest('.sv-score-panel');
        const visibleHeight = () => {
          const match = /^inset\(([^)]*?)(?:\s+round\b[^)]*)?\)$/.exec(getComputedStyle(panel).clipPath);
          const values = match ? match[1].trim().split(/\s+/).map(parseFloat) : [];
          const inset = values.length >= 3 ? values[2] : values[0] || 0;
          return Math.max(0, row.getBoundingClientRect().height - inset);
        };
        let panelAnimations = 0;
        const samples = [];
        for (let i = 0; i <= 40; i++) {
          window.scrollTo({ top: i * 8, behavior: 'instant' });
          await new Promise((resolve) => setTimeout(resolve, 20));
          panelAnimations += panel.getAnimations().filter((animation) => animation.id === 'sv-glass-grow').length;
          samples.push({ height: visibleHeight(), state: holder.dataset.mobileRevealStats });
        }
        const revealed = holder.dataset.mobileRevealStats === 'shown' && !row.inert;
        window.scrollTo({ top: 0, behavior: 'instant' });
        const collapseSamples = [];
        const started = performance.now();
        while (performance.now() - started < 550) {
          await new Promise(requestAnimationFrame);
          collapseSamples.push({
            height: visibleHeight(),
            cover: getComputedStyle(holder).getPropertyValue('--mobile-cover-h').trim(),
          });
        }
        return {
          samples, collapseSamples, revealed, initialHidden,
          collapsedHeight: row.getBoundingClientRect().height,
          reset: holder.dataset.mobileRevealStats === 'hidden' && row.inert,
          overflow: document.documentElement.scrollWidth > innerWidth,
          panelAnimations,
        };
      });
      const heights = result.samples.map((sample) => sample.height);
      assert.ok(heights[0] <= 2, 'compact stats must not reserve an empty strip');
      assert.ok(heights.at(-1) > 20, 'scroll must expand the stats row');
      assert.ok(result.collapsedHeight <= 2, 'returning to the top must restore the compact shape');
      if (reducedMotion === 'no-preference') {
        assert.ok(heights.some((height) => height > 2 && height < heights.at(-1) - 2), 'expansion must have intermediate animation frames');
        assert.ok(result.collapseSamples.some(({ height }) => height > 2 && height < heights.at(-1) - 2), 'collapse must also have intermediate frames');
      }
      assert.equal(new Set(result.collapseSamples.map(({ cover }) => cover)).size, 1, 'stats animation must not resize the poster');
      assert.ok(result.initialHidden, 'async stats must start outside the focus order');
      assert.ok(result.revealed, 'stats must reveal and become accessible');
      assert.ok(result.reset, 'hidden stats must leave the focus order');
      assert.equal(result.overflow, false);
      if (reducedMotion === 'reduce') assert.equal(result.panelAnimations, 0, 'reduced motion must not clip-animate the panel');
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.waitForTimeout(300);
      assert.equal(await page.locator('[data-scoreboard-stats]').first().evaluate((row) => row.inert), false);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('mobile hero logo shadow can fade beyond the poster frame', {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--no-sandbox'],
  });
  try {
    for (const [width, height, deviceScaleFactor] of [[360, 740, 3], [390, 844, 2], [550, 950, 1.25]]) {
      const page = await browser.newPage({
        viewport: { width, height }, deviceScaleFactor, isMobile: true, hasTouch: true,
      });
      await page.goto(`${process.env.TEST_BASE_URL || 'http://localhost:3000'}/details/movie/27205`);
      const frame = page.locator('.poster-aspect-box');
      await frame.waitFor({ state: 'visible' });
      const clipping = await frame.evaluate((el) => {
        const elements = [el, el.closest('.poster-tilt-corner-mask')];
        return elements.map((node) => {
          const style = getComputedStyle(node);
          return { overflow: style.overflowY, contain: style.contain };
        });
      });
      for (const style of clipping) {
        assert.equal(style.overflow, 'visible', 'the logo shadow must not end at the poster boundary');
        assert.doesNotMatch(style.contain, /paint|strict|content/, 'paint containment clips the shadow too');
      }
      await page.setViewportSize({ width: 1280, height: 900 });
      assert.equal(await frame.evaluate((el) => getComputedStyle(el).overflowY), 'hidden');
      assert.match(await frame.evaluate((el) => getComputedStyle(el).contain), /paint/);
      await page.close();
    }
  } finally {
    await browser.close();
  }
});

test('mobile scroll avoids document-wide style invalidation and keeps the fade stable when browser chrome resizes', {
  skip: !process.env.PLAYWRIGHT_MODULE,
}, async () => {
  const { chromium } = await import(process.env.PLAYWRIGHT_MODULE);
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : {}),
    args: ['--no-sandbox'],
  });
  try {
    for (const route of ['movie/550', 'tv/1399']) {
      for (const fallback of [false, true]) {
        const page = await browser.newPage({
          viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
        });
        if (fallback) {
          await page.addInitScript(() => {
            const supports = CSS.supports.bind(CSS);
            CSS.supports = (...args) => args[0].includes('animation-timeline') ? false : supports(...args);
          });
        }
        await page.goto(`${process.env.TEST_BASE_URL || 'http://localhost:3000'}/details/${route}`, { waitUntil: 'domcontentloaded' });
        await page.locator('[data-mobile-reveal-stats] [data-scoreboard-stats]').waitFor({ state: 'attached' });
        if (fallback) {
          // Emulate engines without CSS scroll timelines, including CSS itself.
          await page.addStyleTag({ content: '.sv-hero-scroll-in,.sv-hero-scroll-out,.sv-hero-scroll-shade,.sv-details-nav-glass { animation: none !important; }' });
        }
        await page.waitForFunction(() => {
          const cover = document.querySelector('.sv-mobile-poster-entry img');
          return cover?.complete && cover.naturalWidth > 0;
        });
        await page.waitForTimeout(1500);
        const range = await page.evaluate(() => document.documentElement.style.getPropertyValue('--sv-hero-scroll-end'));
        assert.ok(parseFloat(range) > 0);
        const result = await page.evaluate(async () => {
          let rootWrites = 0;
          const observer = new MutationObserver((records) => { rootWrites += records.length; });
          observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] });
          for (let i = 0; i <= 40; i++) {
            window.scrollTo({ top: i * 16, behavior: 'instant' });
            await new Promise(requestAnimationFrame);
          }
          observer.disconnect();
          return {
            rootWrites,
            coverOpacity: Number(getComputedStyle(document.querySelector('.sv-hero-scroll-out')).opacity),
            backgroundOpacity: Number(getComputedStyle(document.querySelector('.sv-hero-scroll-in')).opacity),
          };
        });
        assert.equal(result.rootWrites, 0, `${route}: scrolling must not invalidate inherited styles on html`);
        assert.ok(result.coverOpacity < 0.01, 'cover fades out');
        assert.ok(result.backgroundOpacity > 0.99, 'background fades in');
        await page.setViewportSize({ width: 390, height: 920 });
        await page.waitForTimeout(200);
        assert.equal(await page.evaluate(() => document.documentElement.style.getPropertyValue('--sv-hero-scroll-end')), range,
          'address bar height changes must not retime the fade during a gesture');
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.waitForTimeout(550);
        assert.ok(await page.locator('.sv-hero-scroll-out').evaluate((el) => Number(getComputedStyle(el).opacity) > 0.99));
        await page.setViewportSize({ width: 550, height: 950 });
        await page.waitForTimeout(300);
        assert.notEqual(await page.evaluate(() => document.documentElement.style.getPropertyValue('--sv-hero-scroll-end')), range,
          'width changes must recompute the fade range');
        await page.setViewportSize({ width: 1280, height: 900 });
        await page.waitForTimeout(200);
        assert.equal(await page.locator('.sv-hero-scroll-in').first().evaluate((el) => el.style.opacity), '',
          'fallback inline opacity must be cleaned up on desktop');
        await page.close();
      }
    }
  } finally {
    await browser.close();
  }
});
