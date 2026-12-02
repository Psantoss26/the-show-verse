// popup.js - Check active session status of The Show Verse and load event logs

document.addEventListener("DOMContentLoaded", () => {
  const statusDot = document.getElementById("status-dot");
  const statusText = document.getElementById("status-text");
  const userInfo = document.getElementById("user-info");
  const actionBtn = document.getElementById("action-btn");
  const actionLabel = document.getElementById("action-label");
  const pauseRow = document.getElementById("pause-row");
  const pauseToggle = document.getElementById("pause-toggle");
  const logsList = document.getElementById("logs-list");
  const indicatorToggle = document.getElementById("indicator-toggle");

  const footer = document.getElementById("footer");
  try {
    footer.textContent = `The Show Verse Sync · v${chrome.runtime.getManifest().version}`;
  } catch {
    // Sin manifest (vista previa fuera de la extensión): se queda el texto fijo.
  }

  // Texto bajo el estado. `parts`: cadenas y nodos (nunca HTML).
  function setUserInfo(...parts) {
    userInfo.replaceChildren(...parts);
    userInfo.hidden = parts.length === 0;
  }

  function strong(text) {
    const el = document.createElement("strong");
    el.textContent = text;
    return el;
  }

  function setAction(label, href) {
    actionLabel.textContent = label;
    actionBtn.href = href;
    actionBtn.hidden = false;
  }

  function setStatus(tone, text) {
    statusDot.className = `dot dot-${tone}`;
    statusText.textContent = text;
  }

  // Interruptor del indicador de acceso rápido (por defecto activado).
  indicatorToggle.addEventListener("change", () => {
    chrome.storage.local.set({ indicatorEnabled: indicatorToggle.checked });
  });

  function renderPause(paused) {
    pauseRow.hidden = false;
    pauseToggle.checked = Boolean(paused);
  }

  // 1. Fetch dynamic host origin and check session
  chrome.storage.local.get([
    "showVerseOrigin",
    "logs",
    "netflixSyncToken",
    "netflixAccountEmail",
    "netflixProfileName",
    "streamingSyncPaused",
    "indicatorEnabled",
    "streamingProgressOutbox"
  ], (result) => {
    const origin = result.showVerseOrigin || "http://localhost:3000";
    console.log("[The Show Verse Popup] Querying auth status from:", origin);
    indicatorToggle.checked = result.indicatorEnabled !== false; // por defecto true

    // Render logs
    const logs = result.logs || [];
    if (logs.length > 0) {
      logsList.replaceChildren();
      logs.forEach((log) => {
        const logItem = document.createElement("div");
        logItem.className = `log-item ${log.type || "info"}`;
        logItem.title = log.message || "";

        const dot = document.createElement("span");
        dot.className = "log-dot";
        const message = document.createElement("span");
        message.className = "log-msg";
        message.textContent = log.message;
        const time = document.createElement("span");
        time.className = "log-time";
        time.textContent = log.time;
        logItem.append(dot, message, time);
        logsList.appendChild(logItem);
      });
    }

    if (result.netflixSyncToken) {
      renderPause(result.streamingSyncPaused);
      const outbox = result.streamingProgressOutbox;
      const pending = outbox?.entries?.length || 0;
      if (result.streamingSyncPaused) setStatus("orange", "Sincronización pausada");
      else if (outbox?.lastError) setStatus("orange", outbox.lastError);
      else setStatus("green", pending
        ? `Sincronización activa · ${pending} ${pending === 1 ? "envío pendiente" : "envíos pendientes"}`
        : "Sincronización activa");

      setUserInfo(
        "Cuenta vinculada: ",
        strong(`${result.netflixAccountEmail || "Netflix"} · ${result.netflixProfileName || "Principal"}`),
      );
      setAction("Ir a Configuración", `${origin}/profile/settings`);
      return;
    }

    // Verify app authentication as a helpful setup hint. Extension service workers
    // cannot rely on app cookies for long-lived background sync.
    fetch(`${origin}/api/auth/me`, { credentials: "include" })
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (res.ok && json.user) {
          setStatus("orange", "Pendiente de conectar Netflix");
          setUserInfo("Pulsa «Conectar Netflix» en Ajustes de The Show Verse para activar la sincronización automática.");
          setAction("Ir a Configuración", `${origin}/profile/settings`);
        } else {
          setStatus("red", "Sesión no detectada");
          setUserInfo("Inicia sesión en The Show Verse para sincronizar tu actividad.");
          setAction("Iniciar sesión", `${origin}/login`);
        }
      })
      .catch((err) => {
        console.error("[The Show Verse Popup] Connection error:", err);
        setStatus("red", "Sin conexión con la web");
        setUserInfo("No se pudo conectar con ", strong(origin), ". Abre la web primero.");
        setAction("Abrir The Show Verse", origin);
      });
  });

  // Handle action buttons open in new tab
  actionBtn.addEventListener("click", (e) => {
    e.preventDefault();
    if (actionBtn.href) {
      chrome.tabs.create({ url: actionBtn.href });
    }
  });

  pauseToggle.addEventListener("change", () => {
    const nextPaused = pauseToggle.checked;
    pauseToggle.disabled = true;

    chrome.runtime.sendMessage(
      { action: "setSyncPaused", paused: nextPaused },
      (response) => {
        pauseToggle.disabled = false;
        if (!response?.success) {
          pauseToggle.checked = !nextPaused;
          return;
        }

        renderPause(response.paused);
        setStatus(response.paused ? "orange" : "green",
          response.paused ? "Sincronización pausada" : "Sincronización activa");
      },
    );
  });

  // ── Añadir un sitio de streaming no incluido de serie ──
  const currentSiteEl = document.getElementById("current-site");
  const addSiteBtn = document.getElementById("add-site-btn");
  const customSitesEl = document.getElementById("custom-sites");

  // Hosts ya cubiertos por el manifest (evita ofrecer añadir lo ya soportado).
  const BUILTIN_HOSTS = [
    "netflix.com", "primevideo.com", "amazon.", "max.com", "hbomax.com",
    "disneyplus.com", "plex.tv", "crunchyroll.com", "movistarplus.es",
    "tv.apple.com", "filmin.es", "skyshowtime.com", "pluto.tv", "rakuten.tv",
    "atresplayer.com", "rtve.es",
  ];
  const isBuiltin = (host) => BUILTIN_HOSTS.some((h) => host.includes(h));

  function renderCustomSites(sites) {
    customSitesEl.replaceChildren();
    (sites || []).forEach((origin) => {
      const row = document.createElement("span");
      row.className = "chip";
      const label = document.createElement("span");
      try {
        label.textContent = new URL(origin).hostname.replace(/^www\./, "");
      } catch (e) {
        label.textContent = origin;
      }
      const rm = document.createElement("button");
      rm.type = "button";
      rm.title = "Quitar";
      rm.setAttribute("aria-label", `Quitar ${label.textContent}`);
      rm.innerHTML = '<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
      rm.addEventListener("click", () => {
        chrome.runtime.sendMessage({ action: "unregisterSite", origin }, () =>
          refreshSites(),
        );
      });
      row.appendChild(label);
      row.appendChild(rm);
      customSitesEl.appendChild(row);
    });
  }

  function refreshSites() {
    chrome.storage.local.get(["customSites"], (r) =>
      renderCustomSites(r.customSites || []),
    );
  }

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    let origin = "";
    let host = "";
    try {
      if (tab && tab.url) {
        const u = new URL(tab.url);
        origin = u.origin;
        host = u.hostname;
      }
    } catch (e) {
      origin = "";
    }

    if (!origin || !/^https?:/.test(origin)) {
      currentSiteEl.textContent = "Abre una web de streaming para poder añadirla.";
      return;
    }
    if (isBuiltin(host)) {
      currentSiteEl.textContent = `${host} ya está soportado.`;
      return;
    }

    chrome.storage.local.get(["customSites"], (r) => {
      const sites = r.customSites || [];
      if (sites.includes(origin)) {
        currentSiteEl.textContent = `${host} ya está añadido.`;
        return;
      }
      currentSiteEl.textContent = `${host} no viene incluido. ¿Sincronizarlo también?`;
      addSiteBtn.hidden = false;
      addSiteBtn.addEventListener(
        "click",
        () => {
          addSiteBtn.disabled = true;
          // request() debe ejecutarse dentro del gesto del usuario (el clic).
          chrome.permissions.request({ origins: [origin + "/*"] }, (granted) => {
            if (!granted) {
              addSiteBtn.disabled = false;
              return;
            }
            chrome.runtime.sendMessage({ action: "registerSite", origin }, (resp) => {
              addSiteBtn.disabled = false;
              if (resp && resp.success) {
                addSiteBtn.hidden = true;
                currentSiteEl.textContent = `${host} añadido. Recarga la pestaña.`;
                refreshSites();
              }
            });
          });
        },
        { once: true },
      );
    });
  });

  refreshSites();

  // ── Diagnóstico: captura de lo que lee la detección (diagnostic-capture.js) ──
  const diagBtn = document.getElementById("diag-btn");
  const diagStatus = document.getElementById("diag-status");

  // Ejecuta la captura de content.js en los marcos de la pestaña. Si algún marco
  // de otro origen no admite la inyección, se queda con el principal.
  async function runDiagnostic(tabId) {
    const func = () => (typeof self.__tsvDiagnostic === "function" ? self.__tsvDiagnostic() : null);
    try {
      return await chrome.scripting.executeScript({ target: { tabId, allFrames: true }, func });
    } catch {
      return chrome.scripting.executeScript({ target: { tabId, frameIds: [0] }, func });
    }
  }

  function downloadJson(name, data) {
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
  }

  diagBtn.addEventListener("click", async () => {
    diagBtn.disabled = true;
    diagStatus.textContent = "Capturando…";
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab?.id) throw new Error("No hay ninguna pestaña activa.");
      const results = await runDiagnostic(tab.id);
      const frames = (results || [])
        .filter((r) => r && r.result)
        .map((r) => ({ frameId: r.frameId, capture: r.result }));
      if (!frames.length) {
        diagStatus.textContent = "La detección no está activa en esta pestaña. Recárgala y vuelve a probar.";
        return;
      }
      const top = frames.find((f) => f.frameId === 0) || frames[0];
      const capture = {
        ...top.capture,
        // Otros marcos con la detección (el reproductor de Crunchyroll va en un iframe).
        frames: frames.filter((f) => f !== top).map((f) => ({ frameId: f.frameId, ...f.capture })),
      };
      const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\..+/, "").replace("T", "-");
      const platform = String(capture.platform?.id || "sitio").replace(/[^a-z0-9.-]+/gi, "_");
      downloadJson(`tsv-diagnostico-${platform}-${stamp}.json`, capture);
      const nodes = capture.page?.dom?.nodes ?? 0;
      diagStatus.textContent = `Guardado (${nodes} elementos${capture.page?.dom?.truncated ? ", recortado" : ""}).`;
    } catch (e) {
      diagStatus.textContent = `No se pudo capturar: ${e?.message || e}`;
    } finally {
      diagBtn.disabled = false;
    }
  });
});
