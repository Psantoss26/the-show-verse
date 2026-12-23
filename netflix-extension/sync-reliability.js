/* Pure transport primitives, shared by MV3 scripts and node:test. */
(function (root, factory) {
  const api = factory();
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TSVSyncReliability = api;
})(typeof self !== 'undefined' ? self : this, function () {
  function retryDelay(attempt, status = 0, retryAfter = 0) {
    if (status === 401 || status === 403) return 5 * 60_000;
    if (status === 404 || status === 422) return 60_000;
    return Math.max(retryAfter, Math.min(5 * 60_000, 5_000 * 2 ** Math.min(attempt, 6)));
  }
  function contentKey(platform, signal) {
    // IDs can identify a series rather than an episode; metadata must participate.
    return [platform, signal.contentId || '', signal.showName || signal.movieTitle || signal.tabTitle || '',
      signal.episodeName || '', signal.season ?? '', signal.episode ?? ''].join('|');
  }
  // Tres eventos distintos fallan seguidos: es la conexión o el servidor, no ellos.
  const MAX_FAILURES_IN_A_ROW = 3;
  // Un evento solo se abandona si el servidor lo rechaza durante un día entero
  // mientras confirma otros; una caída, por larga que sea, no descarta nada.
  const MIN_REJECTIONS = 5;
  const GIVE_UP_AFTER_MS = 24 * 60 * 60_000;
  // Primero los que nunca han fallado; después, el que falló hace más tiempo.
  // Así un evento que el servidor no puede guardar no bloquea a los demás.
  function nextEntry(entries, attempted, time) {
    let best = null;
    for (const entry of entries) {
      if (attempted.has(entry.payload.eventId) || entry.nextAt > time) continue;
      if (!best || (entry.failedAt ?? -1) < (best.failedAt ?? -1)) best = entry;
    }
    return best;
  }
  function createOutbox({ read, write, send, now = Date.now, maxEntries = 1000 }) {
    let serial = Promise.resolve();
    let draining = null;
    const locked = (fn) => {
      const next = serial.then(fn);
      serial = next.catch(() => {});
      return next;
    };
    async function enqueue(owner, payload) {
      return locked(async () => {
        let state = await read() || { owner, entries: [] };
        if (state.owner !== owner) state = { owner, entries: [] };
        if (state.entries.some((e) => e.payload.eventId === payload.eventId)) return;
        if (state.entries.length >= maxEntries) throw new Error('Cola llena: abre el panel de sincronización para revisar la conexión.');
        state.entries.push({ payload, attempts: 0, nextAt: 0 });
        await write(state);
      });
    }
    function drain(owner) {
      if (draining) return draining;
      draining = (async () => {
        const attempted = new Set();
        let delivered = 0;
        let failuresInARow = 0;
        // Bound each wake-up; the alarm will resume larger backlogs.
        for (let i = 0; i < 20; i++) {
          const entry = await locked(async () => {
            const state = await read();
            if (state?.owner !== owner || state.holdUntil > now()) return null;
            return nextEntry(state.entries, attempted, now());
          });
          if (!entry) break;
          attempted.add(entry.payload.eventId);
          let result;
          try { result = await send(entry.payload, owner); }
          catch { result = { status: 0 }; }
          if (result.paused) break;
          const { status } = result;
          const success = status >= 200 && status < 300 && result.valid !== false;
          const unresolved = status === 404 || status === 422;
          // No depende del evento: la vinculación o el límite de peticiones.
          const wholeQueue = status === 401 || status === 403 || status === 429;
          const transient = !success && !unresolved && !wholeQueue && ![400, 410, 413].includes(status);
          if (success) delivered++;
          failuresInARow = transient ? failuresInARow + 1 : 0;
          await locked(async () => {
            const state = await read();
            if (state?.owner !== owner) return;
            const idx = state.entries.findIndex((e) => e.payload.eventId === entry.payload.eventId);
            if (idx < 0) return;
            const pending = state.entries[idx];
            if (unresolved) pending.unresolved = (pending.unresolved || 0) + 1;
            if (transient && delivered > 0) {
              // El servidor funciona (acaba de confirmar otro): falla este evento.
              pending.rejections = (pending.rejections || 0) + 1;
              pending.rejectedSince ??= now();
            }
            const permanent = [400, 410, 413].includes(status)
              || (unresolved && pending.unresolved >= 3)
              || (transient && pending.rejections >= MIN_REJECTIONS && now() - pending.rejectedSince >= GIVE_UP_AFTER_MS);
            if (success || permanent) {
              state.entries.splice(idx, 1);
              state.lastError = permanent ? `Evento rechazado (HTTP ${status})` : null;
              if (success) state.lastSuccessAt = now();
            } else {
              const delay = retryDelay(pending.attempts + 1, status, result.retryAfter);
              if (wholeQueue) {
                state.holdUntil = now() + delay;
              } else {
                pending.attempts++;
                pending.failedAt = now();
                pending.nextAt = now() + delay;
              }
              state.lastError = status === 401 || status === 403
                ? 'Vuelve a vincular la extensión.'
                : status > 0 ? `El servidor no pudo guardar un envío (HTTP ${status}); reintentando automáticamente.`
                : 'Sin conexión; reintentando automáticamente.';
            }
            await write(state);
          });
          if (wholeQueue || failuresInARow >= MAX_FAILURES_IN_A_ROW) break;
        }
      })().finally(() => { draining = null; });
      return draining;
    }
    return { enqueue, drain, rebind: owner => locked(async () => {
      const state = await read();
      if (state?.owner !== owner) await write({ owner, entries: [] });
    }), clear: () => locked(() => write(null)) };
  }
  return { retryDelay, contentKey, createOutbox };
});
