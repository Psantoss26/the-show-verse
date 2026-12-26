// Cristal ligero en la app de Android: lo que se desplaza en la ficha y las barras
// fijas de toda la app pierden el desenfoque y se quedan con un tinte
// (`html[data-sv-glass-light]` en globals.css).
//
// Es lo normal: solo conservan el desenfoque las GPU de gama alta de la lista
// (inferidas por generación, sin medir). Al revés, con una lista de modestas,
// cada móvil lento que faltara en ella iba a tirones. Una desconocida, o sin
// WebGL, va con cristal ligero.

export const ANDROID_GPU_STORAGE_KEY = "sv-android-gpu";

const POWERFUL_GPU =
  /Adreno\D*(?:7[3-9]\d|8[2-9]\d)\b|Immortalis|Mali-G71\d MC1\d|Mali-G1-Ultra|Xclipse 9\d\d/;

// Va en el <head>, antes del primer pintado: puesto más tarde, el cristal
// cambiaría a la vista. Preguntar la GPU crea un contexto WebGL, así que se
// guarda su nombre (no la decisión: la lista puede cambiar) en el dispositivo.
export const LIGHT_GLASS_BOOT_SCRIPT = `if(navigator.userAgent.indexOf("TheShowVerseApp/")!==-1){var k="${ANDROID_GPU_STORAGE_KEY}",u=null;try{u=localStorage.getItem(k)}catch(e){}if(!u){try{var g=document.createElement("canvas").getContext("webgl");if(g){var i=g.getExtension("WEBGL_debug_renderer_info"),l=g.getExtension("WEBGL_lose_context");u=g.getParameter(i?i.UNMASKED_RENDERER_WEBGL:g.RENDERER);if(l)l.loseContext();if(u)localStorage.setItem(k,u)}}catch(e){}}if(!${POWERFUL_GPU}.test(u||""))document.documentElement.setAttribute("data-sv-glass-light","")}`;
