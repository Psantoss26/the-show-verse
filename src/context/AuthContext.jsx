// /src/context/AuthContext.jsx
"use client";

import {
  createContext,
  startTransition,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";
import {
  ARTWORK_PREFERENCES_CACHE_KEY,
  applyArtworkOverrideChanges,
  notifyPersistedArtworkOverridesChanged,
} from "@/lib/artworkApi";
import { AUTH_USER_CACHE_KEY } from "@/lib/auth/authUserCache";
import { unlinkAndroidWidgets } from "@/lib/android/widgets";
import { finalizeLogout } from "@/lib/auth/logoutFinalization";
import { syncLanguageCookies } from "@/lib/language/languageCookiesClient";
import { clearLanguageCaches } from "@/lib/language/languageStorage";
import { LANGUAGE_CHANGED_KEY } from "@/lib/offline/schedule";
import { setLocalStorageItem } from "@/lib/storage/localStorageBudget";
import { clearOfflineAccount, requireOnline } from "@/lib/offline/client";
import { tr } from "@/lib/language/activeLanguage";
import { useLanguage } from "@/lib/language/LanguageProvider";

const AuthContext = createContext(null);
const LEGACY_STORAGE_KEYS = ["tmdb_session", "tmdb_session_id", "tmdb_account"];
const COMPAT_SESSION_VALUE = "showverse";

const DEFAULT_PREFERENCES = {
  // Vista de las páginas de usuario sin una propia guardada: la cuadrícula
  // compacta (la que más títulos pone por fila).
  defaultView: "compact",
  adultContent: false,
  notificationSettings: {
    weeklySummary: false,
  },
  uiSettings: {
    profileAutoRefresh: true,
    compactProfileCards: false,
    syncTraktActions: false,
    // Tarjetas por fila en móvil para las filas tipo dashboard (Inicio,
    // Películas, Series) -- ver `src/lib/ui/mobileCardsPerRow.js`. NO afecta a
    // las páginas de usuario con grid (Favoritos/Pendientes/Historial/Biblioteca).
    mobileCardsPerRow: 3,
    // Modo soundtrack: la banda sonora suena sola al abrir la ficha de un
    // título o en el hero destacado. Desactivado por defecto; se activa en
    // Ajustes (ver lib/soundtrack/autoplayPreference).
    autoplaySoundtrack: false,
  },
};

function mergePreferences(value) {
  return {
    ...DEFAULT_PREFERENCES,
    ...(value || {}),
    notificationSettings: {
      ...DEFAULT_PREFERENCES.notificationSettings,
      ...(value?.notificationSettings || {}),
    },
    uiSettings: {
      ...DEFAULT_PREFERENCES.uiSettings,
      ...(value?.uiSettings || {}),
    },
  };
}

function setCookie(name, value, days = 365) {
  if (typeof window === "undefined") return;
  const date = new Date();
  date.setTime(date.getTime() + (days * 24 * 60 * 60 * 1000));
  const expires = "; expires=" + date.toUTCString();
  document.cookie = name + "=" + (value || "") + expires + "; path=/; SameSite=Lax; Secure";
}

function cleanLegacyStorage() {
  if (typeof window === "undefined") return;
  for (const key of LEGACY_STORAGE_KEYS) {
    window.localStorage.removeItem(key);
  }
}

// Caché del usuario (stale-while-revalidate), igual que las páginas de usuario
// (History/Stats): permite pintar el icono de perfil del navbar al instante sin
// esperar a /api/auth/me, y revalidar en segundo plano.
const AUTH_USER_CACHE_HARD_MAX_AGE = 1000 * 60 * 60 * 24 * 365; // 1 año

function readAuthUserCache() {
  if (typeof window === "undefined") return null;
  try {
    let raw = window.localStorage.getItem(AUTH_USER_CACHE_KEY);
    if (!raw) {
      raw = window.sessionStorage.getItem(AUTH_USER_CACHE_KEY);
    }
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || !parsed.user) return null;
    if (Date.now() - Number(parsed.t || 0) > AUTH_USER_CACHE_HARD_MAX_AGE) {
      window.localStorage.removeItem(AUTH_USER_CACHE_KEY);
      window.sessionStorage.removeItem(AUTH_USER_CACHE_KEY);
      return null;
    }
    return parsed.user;
  } catch {
    return null;
  }
}

function writeAuthUserCache(user) {
  if (typeof window === "undefined") return;
  try {
    if (!user) {
      window.localStorage.removeItem(AUTH_USER_CACHE_KEY);
      window.sessionStorage.removeItem(AUTH_USER_CACHE_KEY);
      return;
    }
    const payload = JSON.stringify({ t: Date.now(), user });
    // `setLocalStorageItem` hace sitio desalojando cachés por título antes de
    // darse por vencido. Que la sesión acabe en sessionStorage (la rama de
    // abajo) es lo que deja la app en el estado "zombi" descrito en
    // lib/backend/sessionAvailability.js, así que es el ÚLTIMO recurso, no el
    // primero.
    if (setLocalStorageItem(AUTH_USER_CACHE_KEY, payload)) {
      window.sessionStorage.removeItem(AUTH_USER_CACHE_KEY);
    } else {
      // Si setItem en localStorage falla por límite de cuota (frecuente en navegador móvil
      // cuando avatarUrl contiene una imagen base64 de ~300KB), eliminamos la clave antigua
      // de localStorage para NO conservar la foto o datos obsoletos guardados previamente.
      window.localStorage.removeItem(AUTH_USER_CACHE_KEY);
      try {
        window.sessionStorage.setItem(AUTH_USER_CACHE_KEY, payload);
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }
}

// Definida en `@/lib/artworkApi` porque DetailsClient lee esta misma
// instantánea de forma síncrona para pintar la portada sin esperar a que este
// contexto se hidrate. Una sola constante evita que las dos rutas se separen.
const AUTH_PREFERENCES_CACHE_KEY = ARTWORK_PREFERENCES_CACHE_KEY;

function hasAuthPreferencesCache() {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.localStorage.getItem(AUTH_PREFERENCES_CACHE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    return Boolean(parsed && typeof parsed === "object");
  } catch {
    return false;
  }
}

function readAuthPreferencesCache() {
  if (typeof window === "undefined") return DEFAULT_PREFERENCES;
  try {
    let cached = null;
    const raw = window.localStorage.getItem(AUTH_PREFERENCES_CACHE_KEY);
    if (raw) {
      cached = JSON.parse(raw);
    }
    if (!cached || typeof cached !== "object") {
      cached = {};
    }
    const cookieMatch = document.cookie.match(/showverse_default_view=([^;]+)/);
    if (cookieMatch && cookieMatch[1]) {
      cached.defaultView = cookieMatch[1];
    }
    return mergePreferences(cached);
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function writeAuthPreferencesCache(prefs) {
  if (typeof window === "undefined") return;
  try {
    if (!prefs) {
      window.localStorage.removeItem(AUTH_PREFERENCES_CACHE_KEY);
      return;
    }
    setLocalStorageItem(AUTH_PREFERENCES_CACHE_KEY, JSON.stringify(prefs));
  } catch {
    // ignore
  } finally {
    // Las tarjetas leen la portada elegida de esta instantánea (memoria en
    // `artworkApi`): sin avisar, una página viva seguiría con la anterior.
    notifyPersistedArtworkOverridesChanged();
  }
}

// Tras cambiar de idioma: fuera las copias en el anterior (también las del
// service worker, que recupera su dueño en el siguiente /api/auth/me) y página
// nueva, para que no convivan textos de los dos.
async function reloadInNewLanguage() {
  try {
    clearLanguageCaches([window.localStorage, window.sessionStorage]);
    window.localStorage.setItem(LANGUAGE_CHANGED_KEY, String(Date.now()));
  } catch { /* private mode */ }
  await Promise.race([
    clearOfflineAccount(),
    new Promise((resolve) => window.setTimeout(resolve, 3000)),
  ]);
  window.location.reload();
}

function toCompatAccount(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    name: user.displayName || user.username,
    displayName: user.displayName || user.username,
    avatarUrl: user.avatarUrl || null,
    email: user.email || null,
    plan: user.plan || "free",
    provider: "showverse",
  };
}

async function readJsonResponse(response) {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(json?.error || json?.message || "Auth request failed");
    error.status = response.status;
    error.payload = json;
    throw error;
  }
  return json;
}

export const AuthProvider = ({ children }) => {
  const { lang } = useLanguage();
  const [user, setUser] = useState(null);
  const [hydrated, setHydrated] = useState(false);
  // Arranca con los valores por defecto, los mismos que ve el servidor (no tiene
  // localStorage): la copia local se aplica en el efecto de arranque de abajo.
  // Leída aquí, el primer render del cliente no coincidía con el HTML (p. ej.
  // «Puntuaciones en el móvil» en el marcador de la ficha) y React lo tiraba.
  const [preferences, setPreferences] = useState(DEFAULT_PREFERENCES);
  const [loadingPreferences, setLoadingPreferences] = useState(false);
  const [preferencesReady, setPreferencesReady] = useState(false);
  // Indica que existe una instantánea completa de preferencias (incluidos los
  // overrides de artwork). Los consumidores pueden usarla en el primer paint y
  // revalidarla después, sin bloquear imágenes críticas por una ida y vuelta al
  // backend/NAS.
  const [preferencesCached, setPreferencesCached] = useState(false);

  const applyUser = useCallback((nextUser) => {
    const normalized = nextUser || null;
    const previous = readAuthUserCache();
    if (previous?.id && previous.id !== normalized?.id) {
      // The older page caches are unscoped. Retire them too when the account
      // changes, so neither a reload nor another route can resurrect them.
      try {
        const disabled = localStorage.getItem("showverse:sw:disabled");
        localStorage.clear();
        sessionStorage.clear();
        if (disabled) localStorage.setItem("showverse:sw:disabled", disabled);
      } catch { /* private mode */ }
    }
    if (!normalized) syncLanguageCookies(null);
    setUser(normalized);
    writeAuthUserCache(normalized);
    return normalized;
  }, []);

  // `reload: false`: al iniciar sesión se navega a otra página justo después.
  const syncPreferenceCookies = useCallback((prefs, { reload = true } = {}) => {
    if (prefs?.defaultView) {
      setCookie("showverse_default_view", prefs.defaultView);
    }
    if (syncLanguageCookies(prefs) && reload) void reloadInNewLanguage();
  }, []);

  // Se llama al arrancar (ver `hydrateAuth`): sus cambios de estado van en
  // transición por lo mismo que los de la sesión (ver el efecto de abajo).
  const loadPreferences = useCallback(async (options) => {
    startTransition(() => setLoadingPreferences(true));
    try {
      const res = await fetch("/api/user/preferences", { cache: "no-store" });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.preferences) {
        const merged = mergePreferences(json.preferences);
        syncPreferenceCookies(merged, options);
        writeAuthPreferencesCache(merged);
        startTransition(() => {
          setPreferences(merged);
          setPreferencesCached(true);
        });
      }
    } catch (err) {
      console.warn("No se pudieron cargar las preferencias", err);
    } finally {
      startTransition(() => {
        setLoadingPreferences(false);
        setPreferencesReady(true);
      });
    }
  }, [syncPreferenceCookies]);

  const savePreferences = useCallback(async (nextPreferences) => {
    requireOnline();
    setPreferences(nextPreferences);
    syncPreferenceCookies(nextPreferences);
    writeAuthPreferencesCache(nextPreferences);
    setPreferencesCached(true);
    try {
      const res = await fetch("/api/user/preferences", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(nextPreferences),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json?.preferences) {
        const merged = mergePreferences(json.preferences);
        setPreferences(merged);
        syncPreferenceCookies(merged);
        writeAuthPreferencesCache(merged);
      }
    } catch (err) {
      console.error("Error al guardar preferencias:", err);
    }
  }, [syncPreferenceCookies, lang]);

  const updatePreference = useCallback((patch) => {
    const next = mergePreferences({
      ...preferences,
      ...patch,
    });
    savePreferences(next);
  }, [preferences, savePreferences]);

  // Persiste un parche parcial y publica el resultado solo tras confirmarlo.
  const savePreferencesPatch = useCallback(async (patch) => {
    requireOnline();
    const res = await fetch("/api/user/preferences", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || !json?.preferences) throw new Error(tr("No se pudieron guardar los cambios. Inténtalo de nuevo."));
    const merged = mergePreferences(json.preferences);
    setPreferences(merged);
    syncPreferenceCookies(merged);
    writeAuthPreferencesCache(merged);
    setPreferencesCached(true);
  }, [syncPreferenceCookies, lang]);

  const saveUiSettings = useCallback(
    (patch) => savePreferencesPatch({ uiSettings: patch }),
    [savePreferencesPatch],
  );

  // Actualiza solo la instantánea local de artwork. DetailsClient persiste los
  // cambios con su propia cola PATCH; esta función mantiene sincronizados el
  // estado del contexto y localStorage para que una navegación inmediata no
  // restaure una selección anterior mientras el NAS termina de guardar.
  const cacheArtworkOverrides = useCallback(({ type, id, changes }) => {
    setPreferences((current) => {
      const next = mergePreferences(
        applyArtworkOverrideChanges(current, { type, id, changes }),
      );
      writeAuthPreferencesCache(next);
      return next;
    });
    setPreferencesCached(true);
  }, []);

  // Restaura el perfil cacheado al montar. El efecto asíncrono inferior sigue
  // verificando la sesión con el servidor.
  //
  // TODO LO QUE CAMBIA ESTE CONTEXTO AL ARRANCAR VA EN TRANSICIÓN. La página
  // cuelga de un <Suspense> (los `loading.jsx`) que hidrata DESPUÉS que este
  // proveedor, en cuanto llega el código de la ruta. Si el contexto cambia
  // antes con una actualización urgente, React no puede conservar el HTML del
  // servidor: lo tira, vuelve a enseñar el `loading` y pinta la página entera
  // en el cliente (medido con red móvil en una ficha de episodio: la portada,
  // ya descargada, se rehacía y aparecía ~1 s más tarde). En transición, React
  // hidrata primero esa parte y aplica el cambio después. El navbar no pasa por
  // un placeholder: el avatar lo pinta antes `avatar-boot` (AvatarBootScript).
  useLayoutEffect(() => {
    const cachedUser = readAuthUserCache();
    const cachedPreferences = hasAuthPreferencesCache();
    const restoredPreferences =
      cachedPreferences || /showverse_default_view=/.test(document.cookie)
        ? readAuthPreferencesCache()
        : null;
    startTransition(() => {
      if (cachedUser) {
        setUser(cachedUser);
        setHydrated(true);
      }
      if (restoredPreferences) setPreferences(restoredPreferences);
      setPreferencesCached(cachedPreferences);
    });
  }, []);

  const refreshMe = useCallback(async () => {
    let res;
    try {
      res = await fetch("/api/auth/me", {
        method: "GET",
        cache: "no-store",
        credentials: "include",
      });
    } catch {
      // Red caída (p. ej. NAS apagado): conservar la sesión cacheada.
      setHydrated(true);
      return readAuthUserCache();
    }
    // 5xx del origen (túnel Cloudflare con el NAS caído) → NO cerrar sesión.
    if (res.status >= 500) {
      setHydrated(true);
      return readAuthUserCache();
    }
    const json = await res.json().catch(() => ({}));
    const nextUser = json?.authenticated ? json.user || null : null;
    applyUser(nextUser);
    if (nextUser) {
      await loadPreferences({ reload: false });
    }
    setHydrated(true);
    return nextUser;
  }, [applyUser, loadPreferences]);

  useEffect(() => {
    // Sincronizar cookies iniciales desde localStorage/defaults si no hay cookies
    if (typeof window !== "undefined") {
      const viewMatch = document.cookie.match(/showverse_default_view=([^;]+)/);
      if (!viewMatch) {
        setCookie("showverse_default_view", "grid");
      }
    }
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function hydrateAuth() {
      cleanLegacyStorage();

      // 1) Pintado optimista desde caché: el navbar muestra el perfil al instante
      // sin esperar a la red (igual que History/Stats). Se revalida abajo.
      const cachedUser = readAuthUserCache();
      if (cachedUser) {
        startTransition(() => {
          setUser(cachedUser);
          setHydrated(true);
        });
      }

      const fetchMe = async () => {
        const res = await fetch("/api/auth/me", {
          method: "GET",
          cache: "no-store",
          credentials: "include",
        });
        // 5xx del origen (NAS apagado tras el túnel Cloudflare) → lanzamos para que
        // el catch conserve la sesión cacheada; NO es "no autenticado".
        if (res.status >= 500) {
          const err = new Error(`auth/me HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }
        const json = await res.json().catch(() => ({}));
        return json?.authenticated ? json.user || null : null;
      };

      try {
        let nextUser = await fetchMe();

        // Si teníamos sesión cacheada pero /api/auth/me dice que no, puede ser
        // una carrera de refresco concurrente: al cargar el dashboard —o al
        // entrar y salir de varias fichas seguidas— muchas peticiones intentan
        // rotar el mismo refresh token a la vez. Reintentamos (manteniendo el
        // usuario optimista) antes de cerrar sesión.
        //
        // LA VENTANA DE REINTENTOS CUBRE LA DE GRACIA DEL BACKEND.
        // El servidor no borra el refresh token al rotarlo: lo deja válido
        // `REFRESH_ROTATION_GRACE_MS` = 60 s para que los refrescos concurrentes
        // sigan funcionando (ver backend/src/lib/refreshRotation.js). El cliente,
        // en cambio, se rendía a los ~4,2 s y BORRABA la sesión, que es lo que
        // dejaba las páginas de usuario vacías, el perfil con "No se pudo
        // cargar" y "En progreso" pidiendo iniciar sesión pese a que la sesión
        // seguía siendo válida. Los reintentos se estiran para cubrir esa
        // ventana: si es una carrera, se resuelve dentro de ella.
        if (!nextUser && cachedUser) {
          const delays = [500, 1200, 2500, 5000, 10000, 20000, 25000];
          for (let i = 0; i < delays.length && !nextUser; i += 1) {
            await new Promise((resolve) => window.setTimeout(resolve, delays[i]));
            if (cancelled) return;
            nextUser = await fetchMe();
          }
        }

        if (cancelled) return;
        // 2) Desbloqueamos el navbar/Profile tras UNA sola llamada; las
        // preferencias se cargan en segundo plano (no en la ruta crítica).
        // En transición: ver el efecto de restauración de arriba.
        let loggedUser = null;
        startTransition(() => {
          loggedUser = applyUser(nextUser);
          setHydrated(true);
          if (!loggedUser) setPreferencesReady(true);
        });
        if (loggedUser) loadPreferences();
      } catch (e) {
        console.warn("No se pudo hidratar la sesión propia", e);
        if (!cancelled) {
          startTransition(() => {
            if (!cachedUser) applyUser(null);
            setPreferencesReady(true);
            setHydrated(true);
          });
        }
      }
    }

    hydrateAuth();
    return () => {
      cancelled = true;
    };
  }, [applyUser, loadPreferences]);

  const login = useCallback(
    async (credentials) => {
      cleanLegacyStorage();
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify(credentials || {}),
      });
      const json = await readJsonResponse(res);
      const loggedUser = applyUser(json.user || null);
      if (loggedUser) {
        await loadPreferences({ reload: false });
      }
      setHydrated(true);
      return loggedUser;
    },
    [applyUser, loadPreferences],
  );

  // Login con un idToken de Google: el botón oficial de la web (GIS) y el
  // selector nativo de la app de Android. Mismo canje que el login por
  // redirección, pero el usuario entra en el contexto ANTES de navegar, así que
  // la página de destino ya se pinta con la sesión.
  // `credential`: idToken (app de Android) o `{ code }` (botón de la web).
  const loginWithGoogle = useCallback(
    async (credential) => {
      cleanLegacyStorage();
      const body =
        typeof credential === "string" ? { idToken: credential } : { code: credential?.code };
      const res = await fetch("/api/auth/google/native", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify(body),
      });
      const json = await readJsonResponse(res);
      const loggedUser = applyUser(json.user || null);
      // Un backend que no devuelva el usuario: la cookie ya está, se pregunta.
      if (!loggedUser) return refreshMe();
      await loadPreferences({ reload: false });
      setHydrated(true);
      return loggedUser;
    },
    [applyUser, loadPreferences, refreshMe],
  );

  const register = useCallback(
    async (payload) => {
      cleanLegacyStorage();
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify(payload || {}),
      });
      const json = await readJsonResponse(res);
      const loggedUser = applyUser(json.user || null);
      if (loggedUser) {
        await loadPreferences({ reload: false });
      }
      setHydrated(true);
      return loggedUser;
    },
    [applyUser, loadPreferences],
  );

  const updateProfile = useCallback(
    async (patch) => {
      requireOnline();
      const res = await fetch("/api/auth/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        cache: "no-store",
        body: JSON.stringify(patch || {}),
      });
      const json = await readJsonResponse(res);
      return applyUser(json.user || null);
    },
    [applyUser, lang],
  );

  const logout = useCallback(async (options = {}) => {
    const redirectTo = options?.redirectTo || null;
    unlinkAndroidWidgets();
    try {
      await fetch("/api/auth/logout", {
        method: "POST",
        credentials: "include",
        cache: "no-store",
      });
    } catch (e) {
      console.warn("No se pudo cerrar la sesión en backend", e);
    } finally {
      await clearOfflineAccount();
      cleanLegacyStorage();
      writeAuthPreferencesCache(null);
      setPreferences(DEFAULT_PREFERENCES);
      setPreferencesCached(false);
      setCookie("showverse_default_view", "grid");
      setPreferencesReady(true);
      const redirected = finalizeLogout({
        applyUser,
        setHydrated,
        redirectTo,
        replaceLocation:
          typeof window !== "undefined"
            ? (destination) => window.location.replace(destination)
            : null,
      });
      if (redirected) return;
    }
  }, [applyUser]);

  const account = useMemo(() => toCompatAccount(user), [user]);
  const authenticated = !!user;
  const session = authenticated ? COMPAT_SESSION_VALUE : null;

  const value = useMemo(
    () => ({
      user,
      account,
      session,
      authenticated,
      hydrated,
      login,
      loginWithGoogle,
      register,
      updateProfile,
      logout,
      refreshMe,
      preferences,
      preferencesCached,
      loadingPreferences,
      preferencesReady,
      updatePreference,
      cacheArtworkOverrides,
      saveUiSettings,
      savePreferencesPatch,
    }),
    [
      account,
      authenticated,
      hydrated,
      login,
      loginWithGoogle,
      logout,
      refreshMe,
      register,
      updateProfile,
      session,
      user,
      preferences,
      preferencesCached,
      loadingPreferences,
      preferencesReady,
      updatePreference,
      cacheArtworkOverrides,
      saveUiSettings,
      savePreferencesPatch,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = () => {
  const { t } = useLanguage();
  const ctx = useContext(AuthContext);
  if (!ctx) {
    console.warn("useAuth se ha usado fuera de <AuthProvider>");
    return {
      user: null,
      session: null,
      account: null,
      authenticated: false,
      hydrated: true,
      login: async () => null,
      loginWithGoogle: async () => null,
      register: async () => null,
      updateProfile: async () => null,
      logout: async () => {},
      refreshMe: async () => null,
      preferences: DEFAULT_PREFERENCES,
      preferencesCached: false,
      loadingPreferences: false,
      preferencesReady: true,
      updatePreference: () => {},
      cacheArtworkOverrides: () => {},
      saveUiSettings: async () => { throw new Error(t("Inicia sesión para guardar los cambios.")); },
      savePreferencesPatch: async () => { throw new Error(t("Inicia sesión para guardar los cambios.")); },
    };
  }
  return ctx;
};

// SESIÓN PARA LA BARRA, sin esperar a la página. El proveedor restaura al
// usuario guardado EN TRANSICIÓN (ver arriba), que no termina hasta que la
// página hidrata: en un móvil, varios segundos en los que la barra no tenía
// historias, alertas ni perfil que pulsar. La barra está fuera del <Suspense>
// de la página, así que puede leer lo guardado en un estado PROPIO y urgente
// sin que React rehaga nada de la página. En cuanto el contexto está listo,
// manda él.
export const useNavbarAuth = () => {
  const auth = useAuth();
  const [cachedAccount, setCachedAccount] = useState(null);
  useLayoutEffect(() => {
    setCachedAccount(toCompatAccount(readAuthUserCache()));
  }, []);
  return auth.hydrated || !cachedAccount
    ? auth
    : { ...auth, account: cachedAccount, hydrated: true };
};
