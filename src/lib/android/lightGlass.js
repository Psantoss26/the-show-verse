// Cristal ligero de la ficha en la app de Android: con una GPU modesta, lo que
// se desplaza pierde el desenfoque y se queda con su tinte
// (`html[data-sv-glass-light]` en globals.css).
//
// Medido en un Galaxy Note 10+ (Mali-G76): unos 53 fps con el cristal completo y
// 59 sin él. Las demás GPU de la lista son de su generación o anteriores, o
// de gama baja (inferido, sin medir). Una desconocida conserva el cristal.

export const ANDROID_GPU_STORAGE_KEY = "sv-android-gpu";

const MODEST_GPU =
  /Mali-(?:T\d+|4\d\d|G(?:31|51|52|57|71|72|76))\b|Adreno\D*(?:[2-5]\d\d|6[0-4]\d)/;

// Va en el <head>, antes del primer pintado: puesto más tarde, el cristal
// cambiaría a la vista. Preguntar la GPU crea un contexto WebGL, así que se
// guarda su nombre (no la decisión: la lista puede cambiar) en el dispositivo.
export const LIGHT_GLASS_BOOT_SCRIPT = `if(navigator.userAgent.indexOf("TheShowVerseApp/")!==-1){try{var k="${ANDROID_GPU_STORAGE_KEY}",u=null;try{u=localStorage.getItem(k)}catch(e){}if(!u){var g=document.createElement("canvas").getContext("webgl");if(g){var i=g.getExtension("WEBGL_debug_renderer_info"),l=g.getExtension("WEBGL_lose_context");u=g.getParameter(i?i.UNMASKED_RENDERER_WEBGL:g.RENDERER);if(l)l.loseContext();try{if(u)localStorage.setItem(k,u)}catch(e){}}}if(u&&${MODEST_GPU}.test(u))document.documentElement.setAttribute("data-sv-glass-light","")}catch(e){}}`;
