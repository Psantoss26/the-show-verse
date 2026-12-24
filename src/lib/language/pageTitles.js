// Título de la pestaña en inglés.
//
// El HTML es el mismo para todos y su <title> llega en español. Un script del
// <head> pone delante otro <title> con el texto en inglés (el navegador muestra
// el primero) y lo mantiene al navegar. El de Next no se toca, y el que pone
// una pantalla (documentTitle.js) va delante de los dos.

export const PAGE_TITLES = {
  Administración: "Administration",
  Asistente: "Assistant",
  "Conectando cuenta": "Connecting account",
  "Conectando TMDb": "Connecting TMDb",
  "Verificar correo": "Verify email",
  "Biblioteca Plex": "Plex library",
  Calendario: "Calendar",
  Completadas: "Completed",
  "Continuar viendo": "Continue watching",
  "Corregir detección": "Correct detection",
  "Detecciones del navegador": "Browser detections",
  Descubrir: "Discover",
  Ficha: "Details",
  Favoritos: "Favorites",
  Historial: "History",
  "En progreso": "In progress",
  "Iniciar sesión": "Sign in",
  Miembros: "Members",
  Películas: "Movies",
  Inicio: "Home",
  Planes: "Plans",
  Perfil: "Profile",
  Ajustes: "Settings",
  "Tu año en The Show Verse": "Your year on The Show Verse",
  Series: "TV Shows",
  Social: "Social",
  Pendientes: "Watchlist",
  Listas: "Lists",
  Sección: "Section",
};

/**
 * Título en inglés, o null si ya vale el que hay. Viaja como texto dentro del
 * script de abajo: no puede usar nada de fuera de sus argumentos.
 */
export function englishPageTitle(full, path, titles) {
  if (/^\/(details|lists)\//.test(path)) return null;
  const [, name, suffix] = full.match(/^(.*?)( • TSV)?$/);
  const parts = name.split(" · ").map((part) => {
    if (Object.prototype.hasOwnProperty.call(titles, part)) return titles[part];
    return part
      .replace(/^Tu (\d{4}) en The Show Verse$/, "Your $1 on The Show Verse")
      .replace(/^Seguidores de (@.+)$/, "$1's followers")
      .replace(/^(@.+) sigue a$/, "$1 is following");
  });
  const translated = parts.join(" · ");
  if (translated !== name) return translated + (suffix || "");
  // Las secciones del dashboard ponen el suyo al hidratar.
  return suffix && path.startsWith("/dashboard/") ? "TSV" : null;
}

export const PAGE_TITLE_SCRIPT = `(function(){if(!/(?:^|; )showverse_lang=en(?:;|$)/.test(document.cookie))return;
var T=${JSON.stringify(PAGE_TITLES)},E=${englishPageTitle.toString()},own=null;
function run(){var all=document.head.querySelectorAll("title"),next=null;
for(var i=0;i<all.length;i++)if(all[i]!==own&&!all[i].hasAttribute("data-sv-page-title")){next=all[i];break}
var text=next&&E(next.textContent,location.pathname,T);
if(!text){if(own){own.remove();own=null}return}
if(!own){own=document.createElement("title");own.setAttribute("data-sv-title-en","")}
if(own.textContent!==text)own.textContent=text;
all=[].slice.call(document.head.querySelectorAll("title"));
if(all.indexOf(own)<0||all.indexOf(own)!==all.indexOf(next)-1)document.head.insertBefore(own,next)}
run();new MutationObserver(run).observe(document.head,{childList:true,subtree:true,characterData:true})})()`;
