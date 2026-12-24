"use client";

// Comunidad de Trakt en la ficha: scoreboard (estado), sentimiento,
// comentarios (filtros, páginas, reseñas propias y sus acciones), temporadas y
// listas que contienen el título. Datos públicos; los de la comunidad esperan
// a `traktDeferredReady` para no competir con el scoreboard. La carga del
// scoreboard va en useTraktScoreboard, que DetailsClient llama con
// `setTScoreboard` y `setTraktDeferredReady`.
//
// Los efectos van en el mismo orden que tenían en DetailsClient y los que se
// restauran al volver atrás usan sus mismas claves de `backSnapshot`.

import { useCallback, useEffect, useMemo, useState } from "react";
import { restoredValue, useRestorableEffect } from "@/lib/details/detailsBackSnapshot";
import { mergeOwnedComments } from "@/lib/details/detailActionState";
import {
  cachedCommentsResponse,
  commentsPageFromResponse,
  prefetchOtherCommentFilters,
  readCommentsPage,
  writeCommentsPage,
} from "@/lib/details/commentsPageCache";
import {
  DEFAULT_COMMENT_TAB,
  commentFiltersKey,
  normalizeCommentFilters,
} from "@/lib/details/commentFilters";
import {
  traktAddComment,
  traktDeleteComment,
  traktGetComments,
  traktGetLists,
  traktGetMyComments,
  traktGetSentiments,
  traktGetShowSeasons,
  traktUpdateComment,
} from "@/lib/api/traktClient";
import { withTimeout } from "@/lib/details/traktStatus";
import { formatTraktSentimentList } from "@/lib/details/traktSentiment";
import {
  initialCommentsStateFrom,
  initialListsStateFrom,
  initialScoreboardStateFrom,
  initialSentimentStateFrom,
  isPrefetchedScoreboardComplete,
  parseScoreboardData,
} from "@/lib/details/traktScoreboard";
import { useLadderListPreviews } from "@/lib/lists/useLadderListPreviews";
import { useLanguage } from "@/lib/language/LanguageProvider";

const TITLE_LISTS_PAGE_SIZE = 12;
const COMMENTS_PAGE_SIZE = 5;

export function useTraktCommunity({
  backSnapshot,
  id,
  type,
  traktType,
  data,
  title,
  initialScoreboard,
  initialSentiment,
  initialComments,
  initialLists,
  authenticated,
  hasBackendSession,
  account,
  traktUsername,
}) {
  // -- Scoreboard de la comunidad (puntuaciones agregadas de multiples fuentes) --
  // Si hay datos prefetched desde page.jsx, se usan como estado inicial.
  const { t } = useLanguage();
  const initialParsedScoreboard = useMemo(
    () => parseScoreboardData(initialScoreboard),
    [initialScoreboard],
  );
  const initialScoreboardState = useMemo(
    () => initialScoreboardStateFrom(initialParsedScoreboard),
    [initialParsedScoreboard],
  );

  const [tScoreboard, setTScoreboard] = useState(() =>
    restoredValue(backSnapshot, "tScoreboard", () => initialScoreboardState),
  );
  const [traktDeferredReady, setTraktDeferredReady] = useState(() =>
    restoredValue(backSnapshot, "traktDeferredReady", () =>
      isPrefetchedScoreboardComplete(initialParsedScoreboard),
    ),
  );

  // =====================================================================
  // TRAKT COMMUNITY: Sentimientos / Comentarios / Temporadas / Listas
  // Datos publicos de la comunidad de Trakt (no requiere autenticacion).
  // =====================================================================

  // -- Analisis de sentimiento: pros y contras extraidos de comentarios --
  // Semilla desde `initialSentiment` (SSR) para pintar al instante; el efecto
  // de carga sigue ejecutandose para refrescar/completar en 2º plano.
  const initialSentimentState = useMemo(
    () => initialSentimentStateFrom(initialSentiment),
    [initialSentiment],
  );
  const [tSentiment, setTSentiment] = useState(() => restoredValue(backSnapshot, "tSentiment", () => initialSentimentState));

  // -- Comentarios de la comunidad con paginación y pestañas --
  // Pestaña ("popular" | "recent") y orden por likes (ver lib/details/commentFilters).
  // Lo restaurado puede ser de los filtros antiguos (Top 30 días / histórico).
  const [tCommentsTab, setTCommentsTab] = useState(
    () => normalizeCommentFilters(restoredValue(backSnapshot, "tCommentsTab", DEFAULT_COMMENT_TAB)).tab,
  );
  const [tCommentsByLikes, setTCommentsByLikes] = useState(
    () => normalizeCommentFilters(
      restoredValue(backSnapshot, "tCommentsTab", DEFAULT_COMMENT_TAB),
      restoredValue(backSnapshot, "tCommentsByLikes", false),
    ).byLikes,
  );
  // Semilla desde `initialComments` (SSR: { items, pagination }).
  const initialCommentsState = useMemo(
    () => initialCommentsStateFrom(initialComments),
    [initialComments],
  );
  const [tComments, setTComments] = useState(() => restoredValue(backSnapshot, "tComments", () => initialCommentsState));
  const [commentProfileUsernames, setCommentProfileUsernames] = useState(() => restoredValue(backSnapshot, "commentProfileUsernames", 
    () => new Map(),
  ));
  const [ownedCommentIds, setOwnedCommentIds] = useState(() => new Set());
  // CAMBIO DE FILTRO SIN PARPADEO. Antes se vaciaba la lista y se marcaba la
  // carga: el bloque encogía hasta su relleno y volvía a crecer al llegar la
  // respuesta. Ahora, si ese filtro ya está en la caché de la sesión
  // (commentsPageCache), se pinta en el mismo render; si no, se quedan los
  // comentarios de antes atenuados hasta que llegan los nuevos.
  const showCommentsForFilter = useCallback((tab, byLikes) => {
    const cached = readCommentsPage({ type: traktType, tmdbId: id, tab, byLikes, page: 1 });
    setTComments((previous) => (cached
      ? {
          ...previous,
          items: cached.items,
          page: 1,
          pageCount: cached.pageCount,
          hasMore: cached.pageCount > 1,
          total: cached.total,
          loading: false,
          error: "",
        }
      : { ...previous, page: 1, loading: true, error: "" }));
  }, [id, traktType]);
  const selectCommentsTab = useCallback((tab) => {
    if (tab === tCommentsTab) return;
    setTCommentsTab(tab);
    showCommentsForFilter(tab, tCommentsByLikes);
  }, [tCommentsTab, tCommentsByLikes, showCommentsForFilter]);
  const selectCommentsByLikes = useCallback((byLikes) => {
    if (!!byLikes === tCommentsByLikes) return;
    setTCommentsByLikes(!!byLikes);
    showCommentsForFilter(tCommentsTab, !!byLikes);
  }, [tCommentsTab, tCommentsByLikes, showCommentsForFilter]);
  const selectCommentsPage = useCallback((page) => {
    setTComments((previous) => {
      const nextPage = Math.min(
        Math.max(1, Number(page) || 1),
        Math.max(1, previous.pageCount || 1),
      );
      if (previous.loading || nextPage === previous.page) return previous;
      return { ...previous, page: nextPage, loading: true, error: "" };
    });
  }, []);
  // Vista lateral: lo ya cargado por la ficha (o precargado) sale de la caché.
  const loadCommentsSheetPage = useCallback(async (page, tab, byLikes = false) => {
    const filter = { type: traktType, tmdbId: id, tab, byLikes, page };
    const cached = cachedCommentsResponse(filter);
    if (cached) return cached;
    const response = await traktGetComments({
      type: traktType,
      tmdbId: id,
      tab,
      byLikes,
      page,
      limit: COMMENTS_PAGE_SIZE,
    });
    writeCommentsPage(filter, commentsPageFromResponse(response, page));
    return response;
  }, [id, traktType]);
  // Reseñas propias del título pedidas aparte (?mine=1): el feed solo trae la
  // página visible de la pestaña activa y la reseña del usuario, con pocos me
  // gusta, casi nunca está en ella; sin esto el botón de reseña salía sin estado.
  // Lleva la clave del título para no heredar las de otra ficha.
  const viewerCommentsKey = `${traktType}:${id}`;
  const [viewerComments, setViewerComments] = useState(() =>
    restoredValue(backSnapshot, "viewerComments", { key: "", items: [] }),
  );
  const canLoadViewerComments = authenticated || hasBackendSession;
  useRestorableEffect(backSnapshot, "viewerComments", () => {
    if (!canLoadViewerComments || !id) return undefined;
    let cancelled = false;
    traktGetMyComments({ type: traktType, tmdbId: id })
      .then((items) => {
        if (!cancelled) setViewerComments({ key: viewerCommentsKey, items });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [canLoadViewerComments, id, traktType, viewerCommentsKey],
  // Si se salió con la consulta a medias, se repite al volver.
  !canLoadViewerComments || viewerComments.key === viewerCommentsKey);
  const myComments = useMemo(
    () =>
      mergeOwnedComments(
        viewerComments.key === viewerCommentsKey ? viewerComments.items : [],
        tComments.items,
        {
          appUsername: account?.username,
          traktUsername,
          ownedCommentIds,
        },
      ),
    [
      account?.username,
      ownedCommentIds,
      tComments.items,
      traktUsername,
      viewerComments,
      viewerCommentsKey, t,
    ],
  );

  // Los comentarios pueden venir de Trakt y sus handles no tienen por qué
  // pertenecer a The Show Verse. Resolvemos todos los autores visibles de una
  // vez para enlazar solo perfiles que existan realmente en nuestra BBDD.
  useRestorableEffect(backSnapshot, "commentUsernames", () => {
    const usernames = [
      ...new Set(
        (tComments.items || [])
          .map((comment) => String(comment?.user?.username || "").trim())
          .filter(Boolean),
      ),
    ];
    if (!usernames.length) {
      setCommentProfileUsernames(new Map());
      return undefined;
    }

    let cancelled = false;
    const controller = new AbortController();
    fetch(
      `/api/users/resolve-usernames?usernames=${encodeURIComponent(usernames.join(","))}`,
      { cache: "no-store", signal: controller.signal },
    )
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return response.json();
      })
      .then((payload) => {
        if (cancelled) return;
        const resolved = new Map(
          (Array.isArray(payload?.usernames) ? payload.usernames : []).map(
            (username) => [String(username).toLowerCase(), String(username)],
          ),
        );
        setCommentProfileUsernames(resolved);
      })
      .catch((error) => {
        if (!cancelled && error?.name !== "AbortError") {
          setCommentProfileUsernames(new Map());
        }
      });

    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [tComments.items]);

  const handleCommentSubmit = async ({ comment, spoiler }) => {
    const result = await traktAddComment({
      type: traktType,
      tmdbId: id,
      comment,
      spoiler,
    });

    const newCommentId = result?.id || Date.now();
    setOwnedCommentIds((previous) => {
      const next = new Set(previous);
      next.add(String(newCommentId));
      return next;
    });

    // Si tiene éxito, actualizamos localmente el feed
    setTComments((prev) => {
      const newCommentItem = {
        id: newCommentId,
        comment: result?.comment || comment,
        spoiler: result?.spoiler ?? spoiler,
        likes: 0,
        created_at: result?.created_at || new Date().toISOString(),
        user: result?.user || {
          username: t("Tú"),
          name: t("Tú"),
          images: { avatar: { full: "" } }
        }
      };

      // Si ya la tenía con el mismo texto, el servidor devuelve esa: se sube
      // arriba sin contarla otra vez.
      const rest = prev.items.filter((entry) => String(entry?.id) !== String(newCommentId));
      return {
        ...prev,
        items: [newCommentItem, ...rest],
        total: (prev.total || 0) + (rest.length === prev.items.length ? 1 : 0),
      };
    });
  };

  const handleCommentUpdate = async ({ commentId, comment, spoiler }) => {
    const result = await traktUpdateComment({
      commentId,
      comment,
      spoiler,
      type: traktType,
      tmdbId: id,
    });

    // Actualizar localmente el comentario editado
    setTComments((prev) => {
      const nextItems = (prev.items || []).map((item) => {
        if (item.id === commentId) {
          return {
            ...item,
            comment: result?.comment || comment,
            spoiler: result?.spoiler ?? spoiler,
            created_at: result?.created_at || new Date().toISOString(),
          };
        }
        return item;
      });
      return {
        ...prev,
        items: nextItems,
      };
    });
    setViewerComments((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        String(item.id) === String(commentId)
          ? {
              ...item,
              comment: result?.comment || comment,
              spoiler: result?.spoiler ?? spoiler,
            }
          : item,
      ),
    }));
  };

  const handleCommentDelete = async ({ commentId }) => {
    await traktDeleteComment({ commentId, type: traktType, tmdbId: id });
    setViewerComments((prev) => ({
      ...prev,
      items: prev.items.filter((item) => String(item.id) !== String(commentId)),
    }));

    // Eliminar localmente del feed
    setTComments((prev) => {
      const nextItems = (prev.items || []).filter((item) => item.id !== commentId);
      return {
        ...prev,
        items: nextItems,
        total: Math.max(0, (prev.total || 0) - 1),
      };
    });
  };

  // -- Temporadas de Trakt (datos de temporadas para series TV) --
  const [tSeasons, setTSeasons] = useState(() => restoredValue(backSnapshot, "tSeasons", {
    loading: false,
    error: "",
    items: [],
  }));

  // -- Listas de Trakt con paginacion (popular/trending) --
  const [tListsTab, setTListsTab] = useState(() => restoredValue(backSnapshot, "tListsTab", "popular")); // "popular" | "trending"
  // Semilla desde `initialLists` (SSR: array de { list, user, previewPosters }).
  const initialListsState = useMemo(
    () => initialListsStateFrom(initialLists),
    [initialLists],
  );
  const [tLists, setTLists] = useState(() => restoredValue(backSnapshot, "tLists", () => initialListsState));
  const [expandedTitleLists, setExpandedTitleLists] = useState(false);
  // Portadas de las tarjetas con la escalera de idioma (lote de /api/tmdb/artwork).
  const titleListItems = useLadderListPreviews(tLists.items);
  const visibleTitleLists = expandedTitleLists ? titleListItems : titleListItems.slice(0, 6);
  const hiddenTitleListsCount = Math.max(0, titleListItems.length - 6);

  useRestorableEffect(backSnapshot, "scoreboardReset", () => {
    setTScoreboard(initialScoreboardState);

    setTraktDeferredReady(isPrefetchedScoreboardComplete(initialParsedScoreboard));
  }, [id, initialParsedScoreboard, initialScoreboardState]);

  useEffect(() => {
    if (traktDeferredReady || tScoreboard.loading) return;

    const timer = window.setTimeout(() => {
      setTraktDeferredReady(true);
    }, 200);

    return () => window.clearTimeout(timer);
  }, [traktDeferredReady, tScoreboard.loading]);

  // Red de seguridad: si el efecto del scoreboard se reinicia a media carga
  // (porque scoreboardLookupTraktId cambia al cargar el estado de Trakt),
  // tScoreboard.loading puede quedar atascado en true indefinidamente.
  // Este efecto garantiza que traktDeferredReady se activa en ≤6s desde que
  // cambia el contenido, para que comentarios/listas/sentimiento siempre carguen.
  useEffect(() => {
    if (traktDeferredReady) return;
    const safetyTimer = window.setTimeout(() => {
      setTraktDeferredReady(true);
    }, 6000);
    return () => window.clearTimeout(safetyTimer);
  }, [id, traktType, traktDeferredReady, data, type, title]);

  // Resetear todos los datos de la comunidad de Trakt al cambiar de contenido.
  // Reseed desde los props `initial*` (en vez de a vacio) para que, si el
  // servidor ya trajo datos para el nuevo id, sigan pintados sin flash vacio.
  useRestorableEffect(backSnapshot, "communityReset", () => {
    setTSentiment(initialSentimentState);
    setTComments(initialCommentsState);
    setOwnedCommentIds(new Set());
    setTCommentsTab(DEFAULT_COMMENT_TAB);
    setTSeasons({ loading: false, error: "", items: [] });
    setTLists(initialListsState);
    setTListsTab("popular");
    setExpandedTitleLists(false);
  }, [
    id,
    traktType,
    initialSentimentState,
    initialCommentsState,
    initialListsState,
  ]);

  // Carga los comentarios segun la pestana activa (Populares / Recientes) y el
  // orden por likes.
  useRestorableEffect(backSnapshot, "comments", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    // Poll corto mientras el backend siembra contenido en la primera visita
    // (state === "seeding"): reintenta a los ~3s y ~8s, una sola vez, sin
    // bloquear con spinner. Se limpia al desmontar o si cambian id/tipo.
    let seedTimers = [];
    let scheduledPoll = false;

    const commentsCacheKey = `showverse:trakt:comments:${traktType}:${id}:${commentFiltersKey({ tab: tCommentsTab, byLikes: tCommentsByLikes })}`;

    const load = async () => {
      const isFirstPage = tComments.page === 1;

      // SWR: pintamos la caché al instante (sin spinner) y revalidamos en 2º
      // plano, así al volver a entrar los comentarios aparecen ya cargados.
      // Primero la de la sesión (cualquier página; ver commentsPageCache) y,
      // para la primera página, la de localStorage.
      const pageFilter = { type: traktType, tmdbId: id, tab: tCommentsTab, byLikes: tCommentsByLikes, page: tComments.page };
      const sessionPage = readCommentsPage(pageFilter);
      let hadCache = false;
      if (sessionPage) {
        hadCache = true;
        setTComments((p) => (p.items === sessionPage.items && !p.loading ? p : {
          ...p,
          loading: false,
          error: "",
          items: sessionPage.items,
          pageCount: sessionPage.pageCount,
          hasMore: sessionPage.page < sessionPage.pageCount,
          total: sessionPage.total,
        }));
      } else if (isFirstPage && typeof window !== "undefined") {
        try {
          const raw = window.localStorage.getItem(commentsCacheKey);
          const cached = raw ? JSON.parse(raw) : null;
          // Solo se pinta una caché CON contenido. Una caché vacía dejaba
          // `loading: false` con la lista a cero, es decir el mensaje de "no hay
          // comentarios" en pantalla mientras aún se estaba consultando. Si de
          // verdad no hay ninguno, lo dirá la respuesta.
          if (cached && Array.isArray(cached.items) && cached.items.length > 0) {
            hadCache = true;
            setTComments((p) => ({
              ...p,
              loading: false,
              error: "",
              items: cached.items,
              pageCount: Number(cached.pageCount || 0),
              hasMore: !!cached.hasMore,
              total: Number(cached.total || 0),
            }));
          }
        } catch {}
      }

      setTComments((p) => ({ ...p, loading: !hadCache, error: "" }));

      try {
        // Timeout generoso para comentarios adicionales de Trakt
        const r = await withTimeout(
          traktGetComments({
            type: traktType,
            tmdbId: id,
            tab: tCommentsTab,
            byLikes: tCommentsByLikes,
            page: tComments.page,
            limit: COMMENTS_PAGE_SIZE,
          }),
          20000,
        );

        if (ignore) return;

        const items = Array.isArray(r?.items) ? r.items : [];
        const total = Number(r?.pagination?.itemCount || 0);
        const pageCount = Number(r?.pagination?.pageCount || 0);
        const page = Number(r?.pagination?.page || tComments.page) || 1;

        setTComments((p) => ({
          ...p,
          loading: false,
          error: "",
          items,
          page,
          pageCount,
          hasMore: page < pageCount,
          total,
        }));
        writeCommentsPage(pageFilter, { items, page, pageCount, total });
        // Con la primera ya en pantalla, la primera página de los otros filtros
        // en segundo plano: el primer cambio también será instantáneo.
        if (r?.state !== "seeding") {
          prefetchOtherCommentFilters({
            type: traktType,
            tmdbId: id,
            current: { tab: tCommentsTab, byLikes: tCommentsByLikes },
            load: (filter) => traktGetComments({ type: traktType, tmdbId: id, ...filter, page: 1, limit: COMMENTS_PAGE_SIZE }),
          });
        }

        // Persistimos solo la primera página (lo que se ve al entrar).
        if (isFirstPage && typeof window !== "undefined") {
          try {
            window.localStorage.setItem(
              commentsCacheKey,
              JSON.stringify({
                items,
                pageCount,
                hasMore: page < pageCount,
                total,
                t: Date.now(),
              }),
            );
          } catch {}
        }

        // Primera visita: el backend aun esta sembrando datos desde Trakt.
        // Reintentamos un par de veces sin mostrar spinner bloqueante.
        if (r?.state === "seeding" && !scheduledPoll) {
          scheduledPoll = true;
          seedTimers.push(
            window.setTimeout(() => {
              if (!ignore) load();
            }, 3000),
            window.setTimeout(() => {
              if (!ignore) load();
            }, 8000),
          );
        }
      } catch (e) {
        if (!ignore)
          setTComments((p) => ({
            ...p,
            loading: false,
            // Si ya mostramos caché, no rompemos la vista con el error.
            error: hadCache ? "" : e?.message || "Error",
          }));
      }
    };

    load();
    return () => {
      ignore = true;
      seedTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [
    id,
    traktType,
    tCommentsTab,
    tCommentsByLikes,
    tComments.page,
    traktDeferredReady,
  ], !tComments.loading);

  // Carga independiente del análisis de sentimiento para que no dependa
  // de la pestaña activa de comentarios.
  useRestorableEffect(backSnapshot, "sentiment", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    // Poll corto mientras el backend siembra contenido en la primera visita
    // (state === "seeding"): reintenta a los ~3s y ~8s, una sola vez, sin
    // bloquear con spinner. Se limpia al desmontar o si cambian id/tipo.
    let seedTimers = [];
    let scheduledPoll = false;

    const loadSentiment = async () => {
      // Preservamos pros/cons ya pintados (semilla SSR o carga previa)
      // mientras revalidamos, en vez de vaciar la seccion.
      setTSentiment((p) => ({ ...p, loading: true, error: "" }));

      try {
        const r = await withTimeout(
          traktGetSentiments({
            type: traktType,
            tmdbId: id,
          }),
          20000,
        );

        if (ignore) return;

        const pros = formatTraktSentimentList(r?.good, 4);
        const cons = formatTraktSentimentList(r?.bad, 4);

        setTSentiment({
          loading: false,
          error: "",
          pros,
          cons,
          sourceCount: Number(r?.comment_count || 0) || 0,
        });

        // Primera visita: el backend aun esta sembrando datos desde Trakt.
        // Reintentamos un par de veces sin mostrar spinner bloqueante.
        if (r?.state === "seeding" && !scheduledPoll) {
          scheduledPoll = true;
          seedTimers.push(
            window.setTimeout(() => {
              if (!ignore) loadSentiment();
            }, 3000),
            window.setTimeout(() => {
              if (!ignore) loadSentiment();
            }, 8000),
          );
        }
      } catch (e) {
        if (ignore) return;
        setTSentiment((p) => ({
          ...p,
          loading: false,
          error: e?.message || "Error",
        }));
      }
    };

    loadSentiment();

    return () => {
      ignore = true;
      seedTimers.forEach((t) => window.clearTimeout(t));
    };
  }, [id, traktType, traktDeferredReady], !tSentiment.loading);

  // Carga las temporadas de la serie desde Trakt (con datos extendidos)
  useRestorableEffect(backSnapshot, "seasons", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    const load = async () => {
      if (type !== "tv") return;
      setTSeasons((p) => ({ ...p, loading: true, error: "" }));
      try {
        // Timeout generoso para temporadas de Trakt
        const r = await withTimeout(
          traktGetShowSeasons({ tmdbId: id, extended: "full" }),
          20000,
        );
        if (ignore) return;
        setTSeasons({
          loading: false,
          error: "",
          items: Array.isArray(r?.items) ? r.items : [],
        });
      } catch (e) {
        if (!ignore) {
          // Si es timeout, no mostrar error al usuario
          const isTimeout = e?.message === "Timeout";
          setTSeasons({
            loading: false,
            error: isTimeout ? "" : e?.message || "Error",
            items: [],
          });
        }
      }
    };
    load();
    return () => {
      ignore = true;
    };
  }, [id, type, traktDeferredReady], !tSeasons.loading);

  // Carga las listas de Trakt que contienen este contenido (popular o trending)
  // ⏱️ OPTIMIZACIÓN: Cargar DESPUÉS de scoreboard y stats (menor prioridad)
  useRestorableEffect(backSnapshot, "lists", () => {
    if (!traktDeferredReady) return;

    let ignore = false;
    let timeoutId = null;
    // Poll corto mientras el backend siembra contenido en la primera visita
    // (state === "seeding"): reintenta a los ~3s y ~8s, una sola vez, sin
    // bloquear con spinner. Se limpia al desmontar o si cambian id/tipo.
    let seedTimers = [];
    let scheduledPoll = false;

    const listsCacheKey = `showverse:trakt:lists:${traktType}:${id}:${tListsTab}`;
    // SWR: pintamos la caché al instante (sin spinner); el fetch revalida en 2º
    // plano, así al volver a entrar las listas aparecen ya cargadas.
    let hadCache = false;
    if (tLists.page === 1 && typeof window !== "undefined") {
      try {
        const raw = window.localStorage.getItem(listsCacheKey);
        const cached = raw ? JSON.parse(raw) : null;
        if (cached && Array.isArray(cached.items)) {
          hadCache = true;
          setTLists((p) => ({
            ...p,
            loading: false,
            error: "",
            items: cached.items,
            hasMore: !!cached.hasMore,
            total: Number(cached.total || 0),
          }));
        }
      } catch {}
    }

    const load = async () => {
      setTLists((p) => ({ ...p, loading: !hadCache, error: "" }));
      const retryDelays = [0, 1400];

      for (let attempt = 0; attempt < retryDelays.length; attempt++) {
        if (attempt > 0) {
          await new Promise((resolve) =>
            window.setTimeout(resolve, retryDelays[attempt]),
          );
          if (ignore) return;
        }

        try {
          // Cargar 10 listas con todos sus detalles
          const r = await withTimeout(
            traktGetLists({
              type: traktType,
              tmdbId: id,
              tab: tListsTab,
              page: tLists.page,
              limit: TITLE_LISTS_PAGE_SIZE,
              countOnly: false, // Siempre cargar listas completas con previews
            }),
            20000,
          );
          if (ignore) return;

          const hasItemsArray = Array.isArray(r?.items);
          const items = hasItemsArray ? r.items : [];
          const total = Number(r?.pagination?.itemCount || 0);
          const hasMore = !!(
            r?.pagination?.pageCount &&
            r?.pagination?.page < r?.pagination?.pageCount
          );
          const isTransient = !!r?.transient;

          if (
            !hasItemsArray &&
            isTransient &&
            attempt < retryDelays.length - 1
          ) {
            continue;
          }

          setTLists((p) => ({
            ...p,
            loading: false,
            error: "",
            items: p.page > 1 ? [...(p.items || []), ...items] : items,
            hasMore,
            total,
          }));
          // Persistimos solo la primera página (lo que se ve al entrar).
          if (tLists.page === 1 && typeof window !== "undefined") {
            try {
              window.localStorage.setItem(
                listsCacheKey,
                JSON.stringify({ items, hasMore, total, t: Date.now() }),
              );
            } catch {}
          }

          // Primera visita: el backend aun esta sembrando datos desde Trakt.
          // Reintentamos un par de veces sin mostrar spinner bloqueante.
          if (r?.state === "seeding" && !scheduledPoll) {
            scheduledPoll = true;
            seedTimers.push(
              window.setTimeout(() => {
                if (!ignore) load();
              }, 3000),
              window.setTimeout(() => {
                if (!ignore) load();
              }, 8000),
            );
          }
          return;
        } catch (e) {
          if (ignore) return;

          const isTimeout = e?.message === "Timeout";
          const isTransient =
            isTimeout ||
            /aborted|abort|fetch|network|server error/i.test(e?.message || "");

          if (isTransient && attempt < retryDelays.length - 1) {
            continue;
          }

          setTLists((p) => ({
            ...p,
            loading: false,
            error: hadCache ? "" : isTransient ? "" : e?.message || "Error",
          }));
          return;
        }
      }

      if (!ignore) {
        setTLists((p) => ({
          ...p,
          loading: false,
          error: "",
        }));
      }
    };

    // ⏱️ Pequeño delay para dejar que scoreboard y stats se asienten primero.
    // Reducido: la caché SWR ya pinta las listas al instante; este delay solo
    // afecta a la revalidación/primer acceso sin caché.
    timeoutId = setTimeout(() => {
      load();
    }, 400);

    return () => {
      ignore = true;
      if (timeoutId) clearTimeout(timeoutId);
      seedTimers.forEach((t) => window.clearTimeout(t));
    };
  // Incluir el límite en las dependencias invalida instantáneas de navegación
  // atrás creadas cuando solo se cargaban 6 listas y fuerza su revalidación.
  }, [id, traktType, tListsTab, tLists.page, traktDeferredReady, TITLE_LISTS_PAGE_SIZE], !tLists.loading);

  // Resetear paginacion de listas al cambiar de pestana
  useRestorableEffect(backSnapshot, "listsTabReset", () => {
    setTLists((p) => ({ ...p, items: [], page: 1, hasMore: false, total: 0 }));
    setExpandedTitleLists(false);
  }, [tListsTab]);

  return {
    tScoreboard,
    setTScoreboard,
    traktDeferredReady,
    setTraktDeferredReady,
    tSentiment,
    tCommentsTab,
    tCommentsByLikes,
    tComments,
    commentProfileUsernames,
    viewerComments,
    myComments,
    selectCommentsTab,
    selectCommentsByLikes,
    selectCommentsPage,
    loadCommentsSheetPage,
    handleCommentSubmit,
    handleCommentUpdate,
    handleCommentDelete,
    tSeasons,
    tListsTab,
    tLists,
    setTLists,
    titleListItems,
    visibleTitleLists,
    hiddenTitleListsCount,
    expandedTitleLists,
    setExpandedTitleLists,
  };
}
