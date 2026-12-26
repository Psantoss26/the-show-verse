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
      await page.locator('[data-scoreboard-toolbar]').first().waitFor({ state: 'attached' });
      await page.waitForTimeout(1200);
      const posterEdge = await page.locator('.sv-mobile-poster-entry').evaluate((el) => {
        const extension = Array.from(el.children).find((child) => getComputedStyle(child).filter === 'blur(12px)');
        return {
          mask: extension?.style.maskImage,
          position: el.querySelector('.relative.overflow-hidden img')?.style.objectPosition,
        };
      });
      // Las temporadas usan un fundido del pie más corto que la ficha (44 px
      // frente a 64): con más se veía el corte en pósters claros.
      assert.ok(posterEdge.mask?.includes('44px'), 'season uses its shorter 44px edge fade');
      // Mismo encuadre que la ficha de la serie (MobileHeroCover por defecto).
      assert.equal(posterEdge.position, 'center bottom', 'season keeps the series cover crop');
      // Con el marcador la portada no baja de 2:3 salvo en pantallas bajas:
      // ahí (`fitCoverScoreboardOptional`) el marcador espera oculto al
      // scroll y son los botones los que quedan a 20 px del navbar.
      const compact = await page.locator('[data-mobile-reveal-stats]').count() > 0;
      const readLayout = () => page.evaluate((isCompact) => {
        const nav = document.querySelector('.sv-navbar-bottom-shift');
        const toolbar = document.querySelector('[data-scoreboard-toolbar]');
        const holder = isCompact
          ? document.querySelector('[data-mobile-reveal-stats]')
          : toolbar.closest('[data-mobile-reveal]');
        const anchor = isCompact ? holder : document.querySelector('.sv-mobile-actions-rise');
        const stats = holder.querySelector('[data-scoreboard-stats]');
        return {
          gap: nav.offsetTop - anchor.getBoundingClientRect().bottom,
          cover: getComputedStyle(document.querySelector('[data-mobile-reveal-stats], .sv-mobile-poster-entry')).getPropertyValue('--mobile-cover-h'),
          state: isCompact ? holder.dataset.mobileRevealStats : holder.dataset.mobileReveal,
          statsHeight: stats?.getBoundingClientRect().height || 0,
          overflow: document.documentElement.scrollWidth > innerWidth,
        };
      }, compact);
      const initial = await readLayout();
      assert.equal(initial.state, 'hidden');
      if (compact) assert.ok(initial.statsHeight <= 2, 'season must start compact');
      assert.ok(initial.gap >= 19 && initial.gap <= 22, `reserve 20px above navigation at ${width}×${height}: ${initial.gap}`);
      assert.equal(initial.overflow, false);
      await page.evaluate(() => window.scrollTo({ top: 260, behavior: 'instant' }));
      await page.waitForTimeout(650);
      const expanded = await readLayout();
      assert.equal(expanded.state, 'shown');
      assert.equal(expanded.cover, initial.cover, 'revealing the scoreboard must not resize the poster');
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
      await page.waitForTimeout(650);
      const reset = await readLayout();
      if (compact) assert.equal(reset.state, 'hidden');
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
        // ficha en cada fotograma); lo que se ve crecer es la placa de cristal
        // del panel (su altura real) y, a la vez, el recorte de la fila. Alto
        // visible = alto de la fila − recorte inferior de la fila.
        const panel = row.closest('.sv-score-panel');
        const plate = panel.querySelector(':scope > .sv-score-plate');
        const visibleHeight = () => {
          const match = /^inset\(([^)]*?)(?:\s+round\b[^)]*)?\)$/.exec(getComputedStyle(row).clipPath);
          const values = match ? match[1].trim().split(/\s+/).map(parseFloat) : [];
          const inset = values.length >= 3 ? values[2] : values[0] || 0;
          return Math.max(0, row.getBoundingClientRect().height - inset);
        };
        // Lo que crece la placa sobre la cara del marcador: debe ir con la fila.
        const plateGrowth = () => plate.getBoundingClientRect().height - (panel.offsetHeight - row.offsetHeight);
        let maxDrift = 0;
        let panelAnimations = 0;
        const samples = [];
        for (let i = 0; i <= 40; i++) {
          window.scrollTo({ top: i * 8, behavior: 'instant' });
          await new Promise((resolve) => setTimeout(resolve, 20));
          // Solo las del pliegue (WAAPI): con movimiento reducido, la regla
          // global deja transiciones CSS instantáneas (1e-05s) en la fila.
          panelAnimations += [...plate.getAnimations(), ...row.getAnimations()]
            .filter((animation) => !(animation instanceof CSSTransition) && !(animation instanceof CSSAnimation)).length;
          maxDrift = Math.max(maxDrift, Math.abs(plateGrowth() - visibleHeight()));
          samples.push({ height: visibleHeight(), state: holder.dataset.mobileRevealStats });
        }
        const revealed = holder.dataset.mobileRevealStats === 'shown' && !row.inert;
        window.scrollTo({ top: 0, behavior: 'instant' });
        const collapseSamples = [];
        const started = performance.now();
        while (performance.now() - started < 550) {
          await new Promise(requestAnimationFrame);
          maxDrift = Math.max(maxDrift, Math.abs(plateGrowth() - visibleHeight()));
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
          panelAnimations, maxDrift,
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
      assert.ok(result.maxDrift <= 1, `the glass plate must grow with the stats row (drift ${result.maxDrift}px)`);
      if (reducedMotion === 'reduce') assert.equal(result.panelAnimations, 0, 'reduced motion must not animate the plate or the row');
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
      // Mientras llega el streaming, la copia oculta de Suspense (`S:0`) y la
      // real conviven: solo cuenta la visible.
      const frame = page.locator('.poster-aspect-box >> visible=true').first();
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
      // Al pasar a escritorio la ficha vuelve a montar la cabecera: el marco
      // leído antes puede estar ya desconectado (estilos vacíos). Se espera al
      // estilo de escritorio y se lee del marco visible en ese momento.
      const readDesktopFrame = () => page.evaluate(() => {
        const el = [...document.querySelectorAll('.poster-aspect-box')].find((node) => node.checkVisibility());
        if (!el) return null;
        const style = getComputedStyle(el);
        return { overflow: style.overflowY, contain: style.contain };
      });
      await page.waitForFunction(() => {
        const el = [...document.querySelectorAll('.poster-aspect-box')].find((node) => node.checkVisibility());
        return el && /paint/.test(getComputedStyle(el).contain);
      }, null, { timeout: 5000 }).catch(() => {});
      const desktop = await readDesktopFrame();
      assert.equal(desktop?.overflow, 'hidden');
      assert.match(desktop?.contain || '', /paint/);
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
        const range = await page.evaluate(() => getComputedStyle(document.querySelector('.sv-hero-scroll-out')).getPropertyValue('--sv-hero-scroll-end'));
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
        assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.sv-hero-scroll-out')).getPropertyValue('--sv-hero-scroll-end')), range,
          'address bar height changes must not retime the fade during a gesture');
        await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'instant' }));
        await page.waitForTimeout(550);
        assert.ok(await page.locator('.sv-hero-scroll-out').evaluate((el) => Number(getComputedStyle(el).opacity) > 0.99));
        await page.setViewportSize({ width: 550, height: 950 });
        // El rango se recalcula al ASENTARSE el tamaño (150 ms sin cambios);
        // en la ficha de película la página sigue creciendo un rato tras el
        // cambio de ancho, así que se espera al valor en vez de un tiempo fijo.
        await page.waitForFunction(
          (previous) => getComputedStyle(document.querySelector('.sv-hero-scroll-out')).getPropertyValue('--sv-hero-scroll-end') !== previous,
          range,
          { timeout: 5000 },
        ).catch(() => {});
        assert.notEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.sv-hero-scroll-out')).getPropertyValue('--sv-hero-scroll-end')), range,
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
