"use client";

// Hoja de COMPARTIR de la ficha, al estilo de Spotify: arriba lo que se va a
// compartir y debajo las formas de mandarlo.
//   - Imagen: la "captura" de la ficha (/api/share/details-card).
//   - Vídeo: una historia corta que empieza con esa imagen y sigue con
//     visionados, puntuación, la reseña (siempre que la haya) y detalles
//     (ver lib/details/shareStory y lib/share/storyVideo). Solo se ofrece si el
//     navegador sabe codificar vídeo.
//
// La imagen se pide en cuanto el usuario se acerca al botón (`prefetchShare`)
// y el vídeo al elegirlo. Se guardan mientras el botón siga montado (la imagen,
// también en memoria de la pestaña y en el servidor): volver a abrir la hoja
// con los mismos estados no los regenera.
//
// La misma hoja comparte LISTAS y COLECCIONES (`kind="list"`): cambia de dónde
// salen la imagen y las capas del vídeo (lib/lists/shareList) y la historia
// llega ya armada por la página.

import useClientReady from "@/hooks/useClientReady";
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { shouldShowModeSwitch } from "@/lib/share/shareModeSwitch";
import { fitSharePreviewHeight } from "@/lib/share/sharePreviewFit";
import {
  AlertCircle,
  Check,
  Clapperboard,
  Copy,
  Download,
  Image as ImageIcon,
  Link2,
  Loader2,
  RotateCw,
  Share2,
  X,
} from "lucide-react";
import ModalTitleIcon from "@/components/details/ModalTitleIcon";

import useActionModalMotion from "@/hooks/useActionModalMotion";
import useModalGuard from "@/hooks/useModalGuard";
import {
  canSaveFileTypeFromApp,
  canShareFileFromApp,
  canShareImageFromApp,
  isAndroidApp,
  saveFileFromApp,
  shareFileFromApp,
  shareFromApp,
  shareImageFromApp,
} from "@/lib/android/appBridge";
import { shareCardFileName } from "@/lib/details/shareCard";
import { buildShareStoryPayload, sanitizeShareStory, storySceneIds } from "@/lib/details/shareStory";
import { listStorySceneIds, sanitizeListShareStory } from "@/lib/lists/shareList";
import { prepareListShare } from "@/lib/lists/shareListPosters";
import { prepareProfileShare } from "@/lib/profile/shareProfilePosters";
import { getLocalInProgress } from "@/lib/api/progressClient";
import { createStoryVideo, detectStoryVideoFormat } from "@/lib/share/storyVideo";
import { LIQUID_GLASS_PANEL, LIQUID_GLASS_MODAL_HEADER } from "@/lib/ui/liquidGlass";
import styles from "./DetailsShareSheet.module.css";
import { useLanguage } from "@/lib/language/LanguageProvider";

// Espera antes de preguntar por el vídeo: más que la entrada de la hoja.
const VIDEO_CHECK_DELAY_MS = 600;

// De dónde sale cada cosa según lo que se comparte.
const SHARE_KINDS = {
  details: {
    cardEndpoint: "/api/share/details-card",
    storyEndpoint: "/api/share/details-story",
    buildStory: (story, extras) => sanitizeShareStory(buildShareStoryPayload({ ...story, ...extras })),
    sceneIds: storySceneIds,
  },
  list: {
    cardEndpoint: "/api/share/list-card",
    storyEndpoint: "/api/share/list-story",
    buildStory: (story) => sanitizeListShareStory(story),
    sceneIds: listStorySceneIds,
    // Antes de pedir nada: los pósters de las tarjetas de la página (propio,
    // más votado o escalera de idioma).
    prepare: prepareListShare,
  },
  // Perfiles: solo imagen (lib/profile/shareProfile), sin vídeo.
  profile: {
    cardEndpoint: "/api/share/profile-card",
    // Antes de pedir nada: las portadas propias o más votadas de los favoritos.
    prepare: prepareProfileShare,
  },
};

// La ruta devuelve ya JPEG (~0,3-1 MB). Si llegase PNG (servidor sin sharp,
// ~3-4 MB por el póster a sangre) se pasa aquí a JPEG, que con el fondo opaco
// queda igual a la vista y pesa una fracción: se envía antes y las apps no lo
// recomprimen tanto.
async function toJpeg(blob) {
  if (blob.type === "image/jpeg") return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    const canvas = document.createElement("canvas");
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    canvas.getContext("2d").drawImage(bitmap, 0, 0);
    bitmap.close?.();
    const jpeg = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.92));
    return jpeg && jpeg.size < blob.size ? jpeg : blob;
  } catch {
    return blob;
  }
}

// El portapapeles solo admite PNG: se convierte al copiar, no al generar.
async function toPng(blob) {
  if (blob.type === "image/png") return blob;
  const bitmap = await createImageBitmap(blob);
  const canvas = document.createElement("canvas");
  canvas.width = bitmap.width;
  canvas.height = bitmap.height;
  canvas.getContext("2d").drawImage(bitmap, 0, 0);
  bitmap.close?.();
  const png = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
  if (!png) throw new Error("png");
  return png;
}

// --- Peticiones compartidas entre la hoja y el botón.
//
// El botón de compartir llama a `prefetchShare` en cuanto el usuario se acerca
// (ratón encima, foco, primer toque): la imagen empieza a generarse antes del
// clic y, al abrir la hoja, esta se engancha a la misma petición en vez de
// lanzar otra. También sirve al reabrir: lo ya pedido no se repite.
const SHARE_REQUESTS_MAX = 12;
const shareRequests = new Map();

function sharedRequest(key, start) {
  let promise = shareRequests.get(key);
  if (!promise) {
    promise = start();
    shareRequests.set(key, promise);
    while (shareRequests.size > SHARE_REQUESTS_MAX) shareRequests.delete(shareRequests.keys().next().value);
    // Un fallo no se guarda: «Reintentar» vuelve a pedirla.
    promise.catch(() => {
      if (shareRequests.get(key) === promise) shareRequests.delete(key);
    });
  }
  return promise;
}

function prepareShare(config, card, story) {
  const key = `prepare|${JSON.stringify([card, story])}`;
  return sharedRequest(key, () =>
    config.prepare(card, story).catch(() => ({ card, story })),
  );
}

// La imagen de portada ya lista para compartir: `{ blob }` (JPEG).
function requestShareImage(config, cardKey) {
  return sharedRequest(`${config.cardEndpoint}|${cardKey}`, async () => {
    const res = await fetch(config.cardEndpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: cardKey,
    });
    if (!res.ok) throw new Error(`card ${res.status}`);
    return { blob: await toJpeg(await res.blob()) };
  });
}

/** Empieza a preparar la imagen de compartir antes de abrir la hoja. */
export function prefetchShare({ kind = "details", card, story = null }) {
  if (!card || typeof window === "undefined") return;
  const config = SHARE_KINDS[kind] || SHARE_KINDS.details;
  const prepared = config.prepare
    ? prepareShare(config, card, story).then((result) => result.card)
    : Promise.resolve(card);
  prepared.then((nextCard) => requestShareImage(config, JSON.stringify(nextCard))).catch(() => {});
}

function blobToBase64(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

function extensionOf(blob) {
  return blob.type === "image/jpeg" ? "jpg" : "png";
}

// Se sondea con un fichero vacío del mismo tipo: así se sabe antes de tenerlo y
// la fila de opciones no cambia al terminar de generarse.
function canShareFiles(mimeType, extension) {
  try {
    const probe = new File([new Uint8Array(1)], `probe.${extension}`, { type: mimeType });
    return typeof navigator !== "undefined" && !!navigator.canShare?.({ files: [probe] });
  } catch {
    return false;
  }
}

function downloadBlob(href, fileName) {
  const link = document.createElement("a");
  link.href = href;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

// Descarga por URL para la app de Android: se repite la petición de la imagen
// (el servidor la tiene guardada) para tener un identificador vigente, y el
// enlace lo recoge el gestor de descargas del sistema.
async function downloadImageByUrl(config, cardKey, fileName) {
  const res = await fetch(config.cardEndpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: cardKey,
  });
  const id = res.ok ? res.headers.get("X-Share-Image-Id") : null;
  res.body?.cancel().catch(() => {});
  if (!id) throw new Error(`download ${res.status}`);
  downloadBlob(`/api/share/export/${id}?name=${encodeURIComponent(fileName)}`, fileName);
}

function canCopyImage() {
  return (
    typeof window !== "undefined" &&
    typeof window.ClipboardItem === "function" &&
    typeof navigator.clipboard?.write === "function"
  );
}

// Opción redonda con etiqueta debajo. Mismo lenguaje que los botones de los
// modales de acciones (StarRating, listas): cristal `bg-white/5` para las
// secundarias y la píldora blanca de "Guardar" para la principal.
function ShareOption({
  icon: Icon,
  label,
  onClick,
  primary = false,
  disabled = false,
  busy = false,
  done = false,
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled || busy}
      className="group/opt flex min-w-0 flex-col items-center gap-2.5 rounded-2xl px-1 py-1 text-center outline-none disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
    >
      <span
        className={`flex h-12 w-12 items-center justify-center rounded-full transition duration-300 group-active/opt:scale-95 ${
          done
            ? "bg-emerald-500/15 text-emerald-300 backdrop-blur-xl"
            : primary
              ? "bg-white/90 text-black shadow-[0_10px_30px_-10px_rgba(255,255,255,0.45)] group-hover/opt:bg-white"
              : "bg-white/5 text-white/70 backdrop-blur-xl group-hover/opt:bg-white/10 group-hover/opt:text-white"
        }`}
      >
        {busy ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
        ) : done ? (
          <Check className="h-5 w-5" aria-hidden="true" />
        ) : (
          <Icon className="h-5 w-5" aria-hidden="true" />
        )}
      </span>
      <span className="text-balance text-[10px] font-bold uppercase leading-tight tracking-wider text-white/50 transition-colors group-hover/opt:text-white/80">
        {label}
      </span>
    </button>
  );
}

// Bordes de la vista previa FUNDIDOS con el cristal del modal: la imagen no se
// recorta en seco con un rectángulo (ni lleva aro), se desvanece en un margen
// estrecho por los cuatro lados, igual que la portada de la ficha se funde con
// su fondo. Es la intersección de un degradado horizontal y uno vertical.
const PREVIEW_FEATHER = {
  WebkitMaskImage:
    "linear-gradient(to right, transparent, #000 5%, #000 95%, transparent), linear-gradient(to bottom, transparent, #000 2.5%, #000 96%, transparent)",
  WebkitMaskComposite: "source-in",
  maskImage:
    "linear-gradient(to right, transparent, #000 5%, #000 95%, transparent), linear-gradient(to bottom, transparent, #000 2.5%, #000 96%, transparent)",
  maskComposite: "intersect",
};

// Selector Imagen / Vídeo: la misma píldora que las opciones principales.
function ModeSwitch({ mode, onChange }) {
  const { t } = useLanguage();
  const options = [
    { id: "image", label: t("Imagen"), icon: ImageIcon },
    { id: "video", label: t("Vídeo"), icon: Clapperboard },
  ];
  return (
    <div role="radiogroup" aria-label={t("Formato")} className="mx-auto mb-5 grid w-full max-w-[16rem] grid-cols-2 gap-1 rounded-full bg-white/5 p-1 backdrop-blur-xl">
      {options.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          role="radio"
          aria-checked={mode === id}
          onClick={() => onChange(id)}
          className={`flex h-9 items-center justify-center gap-2 rounded-full text-[11px] font-extrabold uppercase tracking-wider transition duration-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400 ${
            mode === id
              ? "bg-white/90 text-black shadow-[0_10px_30px_-10px_rgba(255,255,255,0.45)]"
              : "text-white/60 hover:bg-white/10 hover:text-white"
          }`}
        >
          <Icon className="h-4 w-4" aria-hidden="true" />
          {label}
        </button>
      ))}
    </div>
  );
}

export default function DetailsShareSheet({
  open,
  onClose,
  card: sourceCard,
  story: sourceStory,
  title,
  text,
  getUrl,
  kind = "details",
}) {
  const { t } = useLanguage();
  const config = SHARE_KINDS[kind] || SHARE_KINDS.details;

  // PREPARACIÓN ASÍNCRONA (listas): el payload que llega de la página se
  // completa al abrir la hoja (p. ej. con los pósters ingleses de sus
  // tarjetas) y la imagen y el vídeo esperan a tenerlo. Se guarda mientras el
  // botón siga montado, como la imagen: reabrir con lo mismo no repite nada.
  const prepareKey = config.prepare && sourceCard ? JSON.stringify([sourceCard, sourceStory]) : "";
  const [prepared, setPrepared] = useState(null);
  useEffect(() => {
    if (!open || !prepareKey || prepared?.key === prepareKey) return undefined;
    let cancelled = false;
    prepareShare(config, sourceCard, sourceStory)
      .then((result) => {
        if (!cancelled) setPrepared({ key: prepareKey, ...result });
      });
    return () => {
      cancelled = true;
    };
    // `sourceCard` y `sourceStory` van dentro de `prepareKey`; `prepared` se
    // lee solo para no repetir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, prepareKey]);
  const preparing = !!prepareKey && prepared?.key !== prepareKey;
  const card = !prepareKey ? sourceCard : preparing ? null : prepared.card;
  const story = !prepareKey ? sourceStory : preparing ? null : prepared.story;
  const titleId = useId();
  const closeRef = useRef(null);
  const portalReady = useClientReady();
  // { key, blob, file, objectUrl } de la última imagen generada.
  const [image, setImage] = useState(null);
  const [status, setStatus] = useState("idle"); // idle | loading | ready | error
  const [attempt, setAttempt] = useState(0);
  const [busy, setBusy] = useState(null);
  const [done, setDone] = useState(null);
  const [message, setMessage] = useState("");
  const doneTimer = useRef(null);

  // --- Vídeo.
  const [mode, setMode] = useState("image");
  // undefined: comprobando; null: este navegador no sabe codificar vídeo.
  const [videoFormat, setVideoFormat] = useState(undefined);
  // { key, file, objectUrl } del último vídeo generado.
  const [video, setVideo] = useState(null);
  const [videoStatus, setVideoStatus] = useState("idle");
  const [videoProgress, setVideoProgress] = useState(0);
  const [videoAttempt, setVideoAttempt] = useState(0);

  useModalGuard({ open, onClose, closeOnBack: true });
  // Entrada y salida como los demás modales de acción: nace del botón de
  // compartir y vuelve a él. `present` sigue en true durante la salida, así que
  // lo que se vacía al cerrar espera a que acabe (si no, el panel cambiaría de
  // contenido mientras se encoge). Con `portalReady`: la hoja se monta ya
  // abierta en el primer clic, antes de poder pintar el portal, y la entrada
  // debe lanzarse cuando el panel ya está en el DOM.
  const { present, closing, panelRef, backdropRef } = useActionModalMotion(open && portalReady);

  // ALTO DE LA VISTA PREVIA: el que deja libre el tope real del panel tras la
  // cabecera, los botones y el selector, para que la imagen se vea entera sin
  // desplazar el modal (sharePreviewFit.js). Se mide al abrir y cada vez que
  // cambian la ventana o el alto de cabecera y botones (etiquetas en dos
  // líneas, mensajes de estado).
  const headRef = useRef(null);
  const bodyRef = useRef(null);
  const footRef = useRef(null);
  const previewRef = useRef(null);
  const [previewHeight, setPreviewHeight] = useState(null);
  const measurePreviewRef = useRef(null);
  // Tras cada render: lo de encima de la vista previa (selector Imagen/Vídeo)
  // puede cambiar sin que cambie el tamaño de nada observado. Si el alto no
  // cambia, React descarta el setState.
  useLayoutEffect(() => {
    measurePreviewRef.current?.();
  });
  useLayoutEffect(() => {
    if (!present) return undefined;
    const panel = panelRef.current;
    const head = headRef.current;
    const body = bodyRef.current;
    const foot = footRef.current;
    if (!panel || !head || !body || !foot) return undefined;
    const measure = () => {
      const preview = previewRef.current;
      if (!preview) return;
      const bodyStyle = getComputedStyle(body);
      const h = fitSharePreviewHeight({
        maxPanel: parseFloat(getComputedStyle(panel).maxHeight),
        head: head.offsetHeight,
        foot: foot.offsetHeight,
        bodyExtra: preview.offsetTop - body.offsetTop,
        width: body.clientWidth - parseFloat(bodyStyle.paddingLeft) - parseFloat(bodyStyle.paddingRight),
        cap: preview.dataset.cap === "short" ? 512 : 544,
      });
      setPreviewHeight(h);
    };
    measurePreviewRef.current = measure;
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(head);
    ro.observe(foot);
    ro.observe(body);
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("resize", measure);
      measurePreviewRef.current = null;
    };
  }, [present, panelRef]);

  // DATOS DEL VÍDEO QUE LA FICHA NO TIENE CARGADOS. Se piden al abrir la hoja
  // (no al cargar la ficha, que no los necesita): el progreso de «Continuar
  // viendo» del título y, en las series, las notas que el usuario ha dado a sus
  // episodios. El vídeo espera a tenerlos para no generarse dos veces.
  const extrasKey = kind === "details" && story?.tmdbId ? `${story.type}:${story.tmdbId}` : "";
  const [storyExtras, setStoryExtras] = useState(null);
  useEffect(() => {
    if (!present) {
      setStoryExtras(null);
      return undefined;
    }
    if (!open || !extrasKey) return undefined;
    let cancelled = false;
    const tmdbId = Number(story.tmdbId);
    (async () => {
      const [rows, ratings] = await Promise.all([
        getLocalInProgress().catch(() => []),
        // Un episodio no enseña la lista de episodios: sus notas sobran.
        story.type === "tv" && story.episode == null
          ? fetch(`/api/trakt/ratings?type=episode&tmdbId=${tmdbId}`, { cache: "no-store" })
              .then((res) => (res.ok ? res.json() : null))
              .catch(() => null)
          : null,
      ]);
      if (cancelled) return;
      // El progreso más reciente del título (en una serie, su episodio).
      const current = (Array.isArray(rows) ? rows : [])
        .filter((row) => Number(row?.tmdbId) === tmdbId && row?.mediaType === story.type)
        .sort((a, b) => String(b?.updatedAt || "").localeCompare(String(a?.updatedAt || "")))[0];
      const episodeUserRatings = {};
      for (const row of Array.isArray(ratings?.results) ? ratings.results : []) {
        const season = Number(row?.season);
        const episode = Number(row?.episode);
        const rating = Number(row?.rating);
        if (Number.isInteger(season) && Number.isInteger(episode) && Number.isFinite(rating)) {
          episodeUserRatings[`S${season}E${episode}`] = rating;
        }
      }
      setStoryExtras({
        key: extrasKey,
        continueWatching:
          current && typeof current.percent === "number"
            ? { percent: current.percent * 100, season: current.season ?? null, episode: current.episode ?? null }
            : null,
        episodeUserRatings,
      });
    })();
    return () => {
      cancelled = true;
    };
    // `story` se lee al pedir; su identidad (tipo + id) va en `extrasKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, present, extrasKey]);
  const extrasReady = !extrasKey || storyExtras?.key === extrasKey;

  const cardKey = card ? JSON.stringify(card) : "";
  const imageReady = status === "ready" && image?.key === cardKey;

  const storyPayload = story
    ? config.buildStory(story, {
        continueWatching: extrasReady ? storyExtras?.continueWatching : null,
        episodeUserRatings: extrasReady ? storyExtras?.episodeUserRatings : null,
      })
    : null;
  const sceneIds = storyPayload ? config.sceneIds(card, storyPayload) : [];
  const videoKey = storyPayload ? `${cardKey}|${JSON.stringify(storyPayload)}` : "";
  const videoReady = videoStatus === "ready" && video?.key === videoKey;

  // Generar (o reutilizar) la imagen al abrir.
  useEffect(() => {
    if (!open || !card) return undefined;
    if (image?.key === cardKey) {
      setStatus("ready");
      return undefined;
    }
    // Sin cancelar al cerrar: la petición es compartida (ver `sharedRequest`)
    // y su resultado sirve al volver a abrir.
    let cancelled = false;
    setStatus("loading");
    requestShareImage(config, cardKey).then(
      ({ blob }) => {
        if (cancelled) return;
        const file = new File([blob], shareCardFileName(title, extensionOf(blob)), {
          type: blob.type || "image/png",
        });
        setImage({ key: cardKey, blob, file, objectUrl: URL.createObjectURL(blob) });
        setStatus("ready");
      },
      () => {
        if (!cancelled) setStatus("error");
      },
    );
    return () => {
      cancelled = true;
    };
    // `image` se lee solo para no regenerar: no debe relanzar la petición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, cardKey, attempt]);

  // ¿Sabe este navegador codificar vídeo? Se pregunta una vez, al abrir, pero
  // con la hoja ya quieta: carga y ejecuta el codificador, y a la vez que la
  // entrada la cortaba la primera vez. Si ya se ha elegido «Vídeo», enseguida.
  const wantsVideo = mode === "video";
  useEffect(() => {
    if (!open || !sourceStory || videoFormat !== undefined) return undefined;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      detectStoryVideoFormat().then((format) => {
        if (!cancelled) setVideoFormat(format);
      });
    }, wantsVideo ? 0 : VIDEO_CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, sourceStory, videoFormat, wantsVideo]);

  // Generar (o reutilizar) el vídeo al elegirlo. Parte de la imagen de portada,
  // así que espera a que esté. Cerrar o cambiar de modo cancela la generación.
  useEffect(() => {
    if (!open || mode !== "video" || !videoFormat || !imageReady || !storyPayload || !extrasReady) return undefined;
    if (video?.key === videoKey) {
      setVideoStatus("ready");
      return undefined;
    }
    const controller = new AbortController();
    setVideoStatus("loading");
    setVideoProgress(0);
    (async () => {
      try {
        const blob = await createStoryVideo({
          card,
          story: storyPayload,
          sceneIds,
          cover: image.blob,
          format: videoFormat,
          endpoint: config.storyEndpoint,
          onProgress: setVideoProgress,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;
        const file = new File([blob], shareCardFileName(title, videoFormat.extension), {
          type: videoFormat.mimeType,
        });
        setVideo({ key: videoKey, file, objectUrl: URL.createObjectURL(blob) });
        setVideoStatus("ready");
      } catch (error) {
        if (error?.name !== "AbortError") {
          console.error("No se pudo crear el vídeo", error);
          setVideoStatus("error");
        }
      }
    })();
    return () => controller.abort();
    // Igual que la imagen: `video`, `card`, `storyPayload` y `sceneIds` van
    // dentro de `videoKey`.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, mode, videoFormat, imageReady, videoKey, videoAttempt, extrasReady]);

  // Liberar las URL de las vistas previas al cambiarlas o al desmontar.
  const objectUrl = image?.objectUrl;
  useEffect(() => () => objectUrl && URL.revokeObjectURL(objectUrl), [objectUrl]);
  const videoUrl = video?.objectUrl;
  useEffect(() => () => videoUrl && URL.revokeObjectURL(videoUrl), [videoUrl]);
  useEffect(() => () => clearTimeout(doneTimer.current), []);

  // Foco al botón de cerrar al abrir (en la primera apertura, cuando el portal
  // ya está montado); al cerrar limpia los avisos.
  useEffect(() => {
    if (open) {
      if (portalReady) closeRef.current?.focus({ preventScroll: true });
    } else if (!present) {
      setBusy(null);
      setDone(null);
      setMessage("");
    }
  }, [open, present, portalReady]);

  const flashDone = useCallback((key, note) => {
    setDone(key);
    setMessage(note);
    clearTimeout(doneTimer.current);
    doneTimer.current = setTimeout(() => setDone(null), 2000);
  }, []);

  const url = useCallback(() => getUrl?.() || "", [getUrl]);
  const shareText = useCallback(() => [text, url()].filter(Boolean).join("\n"), [text, url]);

  // Con el formato aún por comprobar (undefined), «Vídeo» ya enseña su espera;
  // hasta saberlo se supone MP4, el habitual.
  const isVideo = mode === "video" && videoFormat !== null;
  const media = isVideo
    ? { ready: videoReady, file: video?.file, objectUrl: video?.objectUrl, noun: t("vídeo") }
    : { ready: imageReady, file: image?.file, objectUrl: image?.objectUrl, noun: t("imagen") };
  const mediaMime = isVideo ? (videoFormat?.mimeType ?? "video/mp4") : "image/jpeg";
  const mediaExtension = isVideo ? (videoFormat?.extension ?? "mp4") : "jpg";

  const inApp = portalReady && isAndroidApp();
  // En la app: `shareFile` (imagen o vídeo) y, en versiones anteriores, solo
  // `shareImage` para la imagen.
  const appCanShareMedia = inApp && (canShareFileFromApp() || (!isVideo && canShareImageFromApp()));
  const webCanShareMedia = portalReady && !inApp && canShareFiles(mediaMime, mediaExtension);
  const showShareMedia = appCanShareMedia || webCanShareMedia;
  const showCopyImage = !isVideo && !inApp && !webCanShareMedia && portalReady && canCopyImage();
  // En la app solo la imagen. El WebView no descarga URLs `blob:`: la guarda el
  // lado nativo y, en las versiones que aún no saben, el gestor de descargas
  // del sistema a partir de una URL (`downloadImageByUrl`).
  const showSave = !inApp || !isVideo;
  const showShareLink =
    inApp || (portalReady && typeof navigator !== "undefined" && typeof navigator.share === "function");

  // --- Acciones. Cada una se lanza directamente desde el clic: la Web Share
  // API exige la activación del usuario, por eso imagen y vídeo ya están hechos.
  const onShareMedia = async () => {
    if (!media.ready) return;
    setMessage("");
    const failed = isVideo ? t("No se pudo compartir el vídeo.") : t("No se pudo compartir la imagen.");
    if (appCanShareMedia) {
      setBusy("media");
      try {
        const base64 = await blobToBase64(media.file);
        const options = { base64, mimeType: media.file.type, fileName: media.file.name, text, url: url() };
        const ok = canShareFileFromApp() ? shareFileFromApp(options) : shareImageFromApp(options);
        if (!ok) setMessage(failed);
      } catch {
        setMessage(failed);
      } finally {
        setBusy(null);
      }
      return;
    }
    try {
      await navigator.share({ files: [media.file], title, text: shareText() });
    } catch (error) {
      if (error?.name !== "AbortError") setMessage(failed);
    }
  };

  const onSave = async () => {
    if (!media.ready) return;
    if (inApp) {
      setMessage("");
      setBusy("save");
      try {
        if (!canSaveFileTypeFromApp(media.file.type)) {
          await downloadImageByUrl(config, cardKey, media.file.name);
          flashDone("save", t("Descarga iniciada."));
          return;
        }
        // Solo el fichero: sin el texto ni el enlace que acompañan al compartir.
        const base64 = await blobToBase64(media.file);
        const ok = saveFileFromApp({ base64, mimeType: media.file.type, fileName: media.file.name });
        if (ok) flashDone("save", t("Imagen guardada."));
        else setMessage(t("No se pudo guardar la imagen."));
      } catch {
        setMessage(t("No se pudo guardar la imagen."));
      } finally {
        setBusy(null);
      }
      return;
    }
    downloadBlob(media.objectUrl, media.file.name);
    flashDone("save", isVideo ? t("Vídeo guardado.") : t("Imagen guardada."));
  };

  const onCopyImage = async () => {
    if (!imageReady) return;
    try {
      // La conversión va DENTRO del ClipboardItem (una promesa): así la
      // escritura sigue ligada al clic aunque tarde un momento.
      await navigator.clipboard.write([new window.ClipboardItem({ "image/png": toPng(image.blob) })]);
      flashDone("copyImage", t("Imagen copiada al portapapeles."));
    } catch {
      setMessage(t("No se pudo copiar la imagen."));
    }
  };

  const onCopyLink = async () => {
    const href = url();
    if (!href) return;
    try {
      await navigator.clipboard.writeText(href);
      flashDone("copyLink", t("Enlace copiado."));
    } catch {
      setMessage(t("No se pudo copiar el enlace."));
    }
  };

  const onShareLink = async () => {
    const href = url();
    if (!href) return;
    if (inApp) {
      shareFromApp(text || title, href);
      return;
    }
    try {
      await navigator.share({ title, text, url: href });
    } catch (error) {
      if (error?.name !== "AbortError") setMessage(t("No se pudo compartir el enlace."));
    }
  };

  const changeMode = (next) => {
    setMode(next);
    setMessage("");
    setDone(null);
  };

  if (!present || !portalReady) return null;

  // La principal es la primera forma de mandar la imagen o el vídeo que haya.
  const primaryAction = showShareMedia ? "share" : showCopyImage ? "copy" : showSave ? "save" : null;
  // Con `sourceStory` y no con el payload: no aparece de golpe al terminar de
  // preparar. Tampoco espera a la comprobación del códec (shareModeSwitch.js).
  const showModeSwitch = shouldShowModeSwitch({
    hasStory: !!sourceStory,
    videoFormat,
    hasEncoder: typeof window.VideoEncoder === "function",
  });
  const progressPct = Math.round(videoProgress * 100);

  // Misma estructura y acabado que los modales de las acciones de la ficha
  // (puntuación, listas, enlaces): portal, velo `bg-black/60` difuminado,
  // tarjeta centrada `rounded-[2rem]` de LIQUID_GLASS_PANEL y cabecera
  // LIQUID_GLASS_MODAL_HEADER.
  return createPortal(
    <div
      data-detail-modal-layer=""
      className={`fixed inset-0 z-[10000] flex items-center justify-center p-4${closing ? " pointer-events-none" : ""}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
    >
      <div
        ref={backdropRef}
        className="absolute inset-0 bg-black/60 backdrop-blur-lg"
        onClick={onClose}
        aria-hidden="true"
      />

      <div
        ref={panelRef}
        className={`relative flex sv-modal-max-h w-full max-w-[440px] flex-col overflow-hidden rounded-[2rem] ${LIQUID_GLASS_PANEL}`}
      >
        <div ref={headRef} className={`flex w-full shrink-0 items-center justify-between gap-3 ${LIQUID_GLASS_MODAL_HEADER} p-6 sm:px-8 sm:pb-6 sm:pt-8`}>
          <div className="flex min-w-0 items-center gap-3">
            <ModalTitleIcon icon={Share2} tone="neutral" />
            <div className="min-w-0">
              <h2
                id={titleId}
                className="bg-gradient-to-r from-white to-zinc-400 bg-clip-text text-xl font-black text-transparent"
              >
                {t("Compartir")}
              </h2>
              <p className="mt-1 truncate text-xs font-medium uppercase tracking-wide text-zinc-500">
                {title}
              </p>
            </div>
          </div>
          <button
            ref={closeRef}
            type="button"
            onClick={onClose}
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/5 text-white/70 shadow-sm transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-yellow-400"
            aria-label={t("Cerrar")}
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div ref={bodyRef} className="sv-modal-scroll-fade min-h-0 flex-1 overflow-y-auto px-6 pt-2 sm:px-8 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {showModeSwitch && <ModeSwitch mode={mode} onChange={changeMode} />}

          {/* Vista previa: lo que se va a compartir, sin marco. */}
          <div
            ref={previewRef}
            data-cap={showModeSwitch ? "short" : undefined}
            className={`relative mx-auto aspect-[9/16] max-w-full ${
              showModeSwitch ? "h-[min(calc(85dvh-21rem),32rem)]" : "h-[min(calc(85dvh-18rem),34rem)]"
            }`}
            style={previewHeight ? { height: previewHeight } : undefined}
          >
            {isVideo ? (
              videoReady ? (
                <video
                  key={video.objectUrl}
                  src={video.objectUrl}
                  className="h-full w-full rounded-[1.5rem] object-cover"
                  style={PREVIEW_FEATHER}
                  autoPlay
                  loop
                  muted
                  playsInline
                  aria-label={t("Vídeo para compartir de {title}", { title })}
                />
              ) : videoStatus === "error" ? (
                <div className="flex h-full flex-col items-center justify-center gap-4 rounded-[1.5rem] bg-white/[0.03] p-6 text-center">
                  <AlertCircle className="h-7 w-7 text-white/40" aria-hidden="true" />
                  <p className="text-sm font-bold text-white/70">{t("No se pudo crear el vídeo.")}</p>
                  <button
                    type="button"
                    onClick={() => setVideoAttempt((value) => value + 1)}
                    className="inline-flex h-11 items-center gap-2 rounded-full bg-white/5 px-5 text-xs font-extrabold uppercase tracking-wide text-white/80 backdrop-blur-xl transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
                  >
                    <RotateCw className="h-4 w-4" aria-hidden="true" />
                    {t("Reintentar")}
                  </button>
                </div>
              ) : (
                <div
                  className="relative flex h-full flex-col items-center justify-center gap-4 overflow-hidden rounded-[1.5rem] bg-white/[0.03] px-8"
                  style={PREVIEW_FEATHER}
                  role="status"
                >
                  {/* Mientras: la portada, que es el primer fotograma del vídeo. */}
                  {imageReady && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={image.objectUrl}
                      alt=""
                      className="absolute inset-0 h-full w-full object-cover opacity-30"
                      draggable="false"
                    />
                  )}
                  <Clapperboard className="relative h-7 w-7 text-yellow-300" aria-hidden="true" />
                  <p className="relative text-[10px] font-bold uppercase tracking-widest text-white/70">
                    {t("Creando vídeo…")}{" "}{progressPct}%
                  </p>
                  <div
                    className="relative h-1.5 w-full max-w-[12rem] overflow-hidden rounded-full bg-black/35 backdrop-blur-md"
                    role="progressbar"
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-valuenow={progressPct}
                    aria-label={t("Progreso del vídeo")}
                  >
                    <div
                      className="h-full rounded-full bg-gradient-to-r from-yellow-200/80 via-yellow-100 to-white shadow-[0_0_14px_rgba(250,204,21,0.45)] transition-[width] duration-200 ease-out"
                      style={{ width: `${progressPct}%` }}
                    />
                  </div>
                </div>
              )
            ) : imageReady ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={image.objectUrl}
                alt={t("Imagen para compartir de {title}", { title })}
                className="h-full w-full rounded-[1.5rem] object-cover"
                style={PREVIEW_FEATHER}
                draggable="false"
              />
            ) : status === "error" ? (
              <div className="flex h-full flex-col items-center justify-center gap-4 rounded-[1.5rem] bg-white/[0.03] p-6 text-center">
                <AlertCircle className="h-7 w-7 text-white/40" aria-hidden="true" />
                <p className="text-sm font-bold text-white/70">{t("No se pudo preparar la imagen.")}</p>
                <button
                  type="button"
                  onClick={() => setAttempt((value) => value + 1)}
                  className="inline-flex h-11 items-center gap-2 rounded-full bg-white/5 px-5 text-xs font-extrabold uppercase tracking-wide text-white/80 backdrop-blur-xl transition hover:bg-white/10 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-yellow-400"
                >
                  <RotateCw className="h-4 w-4" aria-hidden="true" />
                  {t("Reintentar")}
                </button>
              </div>
            ) : (
              <div
                className="relative flex h-full flex-col items-center justify-center gap-3 overflow-hidden rounded-[1.5rem] bg-white/[0.03]"
                style={PREVIEW_FEATHER}
                role="status"
              >
                <div
                  className={`${styles.shimmer} pointer-events-none absolute inset-0 bg-gradient-to-r from-transparent via-white/[0.06] to-transparent`}
                  aria-hidden="true"
                />
                <Loader2 className="h-6 w-6 animate-spin text-yellow-300" aria-hidden="true" />
                <p className="text-[10px] font-bold uppercase tracking-widest text-white/40">{t("Preparando imagen…")}</p>
              </div>
            )}
          </div>

        </div>

        <div ref={footRef} className="shrink-0 px-5 pb-6 pt-5 sm:px-8 sm:pb-7">
          <div className="grid auto-cols-fr grid-flow-col gap-2">
            {showShareMedia && (
              <ShareOption
                icon={isVideo ? Clapperboard : ImageIcon}
                label={isVideo ? t("Compartir vídeo") : t("Compartir imagen")}
                onClick={onShareMedia}
                primary={primaryAction === "share"}
                disabled={!media.ready}
                busy={busy === "media"}
              />
            )}
            {showCopyImage && (
              <ShareOption
                icon={Copy}
                label={t("Copiar imagen")}
                onClick={onCopyImage}
                primary={primaryAction === "copy"}
                disabled={!imageReady}
                done={done === "copyImage"}
              />
            )}
            {showSave && (
              <ShareOption
                icon={Download}
                label={isVideo ? t("Guardar vídeo") : t("Guardar imagen")}
                onClick={onSave}
                primary={primaryAction === "save"}
                disabled={!media.ready}
                busy={busy === "save"}
                done={done === "save"}
              />
            )}
            <ShareOption
              icon={Link2}
              label={t("Copiar enlace")}
              onClick={onCopyLink}
              done={done === "copyLink"}
            />
            {showShareLink && (
              <ShareOption icon={Share2} label={t("Enviar enlace")} onClick={onShareLink} />
            )}
          </div>
          <p className="mt-3 min-h-4 text-center text-xs font-semibold text-white/50" aria-live="polite">
            {t(message)}
          </p>
        </div>
      </div>
    </div>,
    document.body,
  );
}
