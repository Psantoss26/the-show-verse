// ¿Se enseña el selector Imagen/Vídeo del modal de compartir?
//
// Saber qué códec hay tarda (carga mediabunny, y a propósito con la hoja ya
// quieta). Mientras se comprueba (`videoFormat` undefined) se da por hecho que
// sí si el navegador tiene WebCodecs: así el selector ocupa su sitio desde el
// primer fotograma. Al esperar a la respuesta, el modal recién abierto crecía
// 32 px y la vista previa encogía y bajaba. Solo se retira si no hay códec.
export function shouldShowModeSwitch({ hasStory, videoFormat, hasEncoder }) {
  if (!hasStory || videoFormat === null) return false;
  return videoFormat !== undefined || hasEncoder;
}
