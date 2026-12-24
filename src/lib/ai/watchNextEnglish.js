// src/lib/ai/watchNextEnglish.js
//
// INGLÉS del intérprete del Asistente (watchNextIntent.js). En vez de repetir
// todas las expresiones regulares en otro idioma, la petición inglesa se pasa
// a palabras clave en español y la interpreta el mismo código: así los dos
// idiomas dan siempre los mismos criterios. NO es un traductor: solo cubre lo
// que el intérprete sabe leer; lo demás queda como estaba.
//
// Puro y sin red: se prueba en watchNextIntent.test.mjs.

const SPANISH_WORDS = /\b(?:una?|algo|de|del|que|en|con|sin|para|mis?|como|pero|menos|mas|el|la|los|las|y|o|pelis?|peliculas?|quiero|dame|recomiendame|sugiereme|ponme|busco|buscame|ver|sea|este|parecid[oa]s?|nada|comedias?|largas?|cortas?)\b/g;
const ENGLISH_WORDS = /\b(?:an|the|of|with|without|for|to|my|and|or|but|like|something|anything|movies?|shows?|on|in|under|over|than|that|is|i|it|watch|from|give|recommend|suggest|want|short|long|best|good|new|funny|scary|rated)\b/g;

/** Con la web en inglés se puede seguir escribiendo en español. */
export function looksSpanish(text) {
  const es = (text.match(SPANISH_WORDS) || []).length;
  const en = (text.match(ENGLISH_WORDS) || []).length;
  return es > en;
}

const PROVIDER_NAMES = "netflix|prime(?: video)?|amazon(?: prime)?|hbo(?: max)?|max|disney ?\\+?|movistar|filmin|apple(?: tv)?|skyshowtime|rakuten|atresplayer|rtve|flixole|mubi|crunchyroll|pluto";
const COUNT_UNIT = "(?:hours?|hrs?|h|minutes?|mins?)";
const AMOUNT = "\\d+(?:\\.\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten";

// Orden: las frases, antes que las palabras sueltas que contienen. Cada trozo
// sustituido queda protegido y ninguna regla posterior lo vuelve a tocar.
const RULES = [
  // Relleno que confundiría a las reglas de abajo.
  [/\bi(?:'d| would) (?:like|love)(?: to (?:watch|see))?\b/, "quiero"],
  [/\b(?:would you like|as long as|free time|in (?:english|spanish)|at the moment)\b/, " "],

  // Pedir un número de títulos.
  [/\b(?:recommend|suggest)(?: me| us)?\b/, "recomiendame"],
  [/\b(?:give|show|find|get) (?:me|us)\b/, "dame"],
  [/\bdo not (?:want|like|feel like|fancy)\b/, "no quiero"],
  [/\bnot in the mood for\b/, "no me apetece"],
  [/\bi (?:want|need)\b/, "quiero"],
  [/\ba couple(?: of)?\b/, "un par de"],

  // Pendientes, ya vistos, próximos y gratis.
  [/\b(?:(?:from|on|in|off) )?my (?:watch ?list|list|saved (?:titles|movies|shows|list))\b/, "de mi lista"],
  [/\b(?:that )?i(?:'ve| have) saved\b/, "que tengo guardadas"],
  [/\b(?:that )?i(?:'ve| have)? already (?:seen|watched|saw)\b/, "que ya haya visto"],
  [/\balready (?:seen|watched)\b/, "ya vistas"],
  [/\b(?:re ?watch(?:ing)?|(?:watch|see) (?:it |them )?again)\b/, "volver a ver"],
  [/\bupcoming(?: (?:releases?|movies|films|shows|series))?\b|\bcoming soon\b/, "proximos estrenos"],
  [/\b(?:most )?(?:anticipated|awaited)\b/, "mas esperadas"],
  [/\bfree\b/, "gratis"],

  // Gustos propios.
  [/\b(?:based on|according to) (?:my (?:tastes?|favou?rites|history)|what i(?:'ve| have)? (?:watched|seen|like))\b/, "segun mis gustos"],
  [/\b(?:similar to|like|in the (?:style|vein) of) my (?:favou?rites?|favou?rite (?:movies|films|shows|series|titles)|tastes?)\b/, "como mis favoritas"],

  // Público y ánimo.
  [/\bwith (?:my |the |our )?(?:kids?|child(?:ren)?|sons?|daughters?|nephews?|nieces?)\b/, "con ninos"],
  [/\bfor (?:my |the |our |small |young )*(?:kids?|children)\b|\bkids?\b|\bchildren'?s?\b|\b(?:my )?\d+ year olds?\b/, "para ninos"],
  [/\b(?:the )?(?:whole|entire) family\b/, "toda la familia"],
  [/\bfamily(?: friendly)?\b/, "familiar"],
  [/\b(?:with my (?:girlfriend|boyfriend|partner|wife|husband)|(?:for )?(?:a )?date(?: night)?|as a couple)\b/, "en pareja"],
  [/\b(?:makes? me|to|that will make me|for a) laughs?\b|\blaugh(?:s|ing)?\b/, "para reir"],
  [/\b(?:makes? me|to|a good) cry\b|\btear ?jerkers?\b/, "llorar"],
  [/\b(?:moving|emotional|touching|sad)\b/, "emotiva"],
  [/\b(?:makes? me|to make me) think\b|\bthought provoking\b/, "me haga pensar"],
  [/\b(?:mind (?:bending|blowing)|clever|smart|complex|(?:plot )?twists?|twisty)\b/, "compleja"],
  [/\b(?:unwind|relax(?:ing)?|wind down|chill(?: out)?|switch off|disconnect)\b/, "desconectar"],
  [/\b(?:light(?: ?hearted)?|easy(?: going)?|feel ?good|uplifting|co[sz]y|heart ?warming|cheerful|comforting)\b/, "ligera"],
  [/\b(?:intense|gripping|thrilling|exciting|fast paced|addictive|bingeable|edge of (?:my|your|the) seat)\b/, "intensa"],
  [/\b(?:to scare me|scares? me)\b/, "que me asuste"],
  [/\b(?:terrifying|creepy|spooky|chilling)\b/, "miedo aterradora"],
  [/\b(?:scary|scares?|frightening)\b/, "miedo"],

  // Géneros.
  [/\brom ?coms?\b|\bromantic comed(?:y|ies)\b/, "comedia romantica"],
  [/\b(?:science fiction|sci ?fi)\b/, "ciencia ficcion"],
  [/\btime (?:travel(?:l?ing)?|loops?)\b/, "viajes en el tiempo"],
  [/\b(?:true (?:story|stories|events)|real (?:story|events))\b/, "hechos reales"],
  [/\b(?:based on|inspired by)\b/, " "],
  [/\blove stor(?:y|ies)\b/, "historia de amor"],
  [/\b(?:romance|romantic)s?\b/, "romance"],
  [/\bserial killers?\b/, "asesinos en serie"],
  [/\b(?:crimes?|murders?|police|cops?)\b/, "crimen"],
  [/\b(?:mobsters?|mob|mafia)\b/, "mafia"],
  [/\b(?:heists?|robber(?:y|ies))\b/, "atracos"],
  [/\b(?:myster(?:y|ies)|whodunn?its?)\b/, "misterio"],
  [/\bmartial arts\b/, "artes marciales"],
  [/\b(?:action|fights?|explosions|shootouts?)\b/, "accion"],
  [/\badventur(?:es?|ous)\b/, "aventuras"],
  [/\bepics?\b/, "epica"],
  [/\b(?:animated|animations?)\b/, "animacion"],
  [/\bcartoons?\b/, "dibujos"],
  [/\b(?:comed(?:y|ies)|funny|hilarious|humou?r|stand ?up)\b/, "comedia"],
  [/\bdocuseries\b/, "docuserie"],
  [/\bdocumentar(?:y|ies)\b/, "documental"],
  [/\bdramatic\b/, "drama"],
  [/\b(?:fantasy|magic(?:al)?|wizards?|witch(?:es)?|dragons?|elves)\b/, "fantasia"],
  [/\b(?:histor(?:y|ical)|period (?:drama|piece)s?|medieval)\b/, "historica"],
  [/\b(?:ghosts?|haunted|exorcisms?|slashers?|horror)\b/, "terror"],
  [/\bzombies?\b/, "zombis"],
  [/\bmusicals?\b/, "musical"],
  [/\b(?:music|concerts?)\b/, "musica"],
  [/\b(?:post ?)?apocalyp(?:se|tic)\b/, "postapocaliptica"],
  [/\bdystopian?s?\b/, "distopia"],
  [/\b(?:space|outer space)\b/, "espacio"],
  [/\bartificial intelligence\b/, "inteligencia artificial"],
  [/\bfuturistic\b/, "futurista"],
  [/\b(?:tense|tension|suspenseful)\b/, "tensa"],
  [/\bpsychological\b/, "psicologica"],
  [/\b(?:wars?|soldiers?|ww(?:2|ii)|world war (?:two|ii|2))\b/, "guerra"],
  [/\bcowboys?\b/, "vaqueros"],
  [/\breality (?:tv|shows?|series)\b/, "reality"],
  [/\bgame shows?\b/, "concurso"],
  [/\bsuper ?hero(?:es)?\b/, "superheroes"],
  [/\b(?:christmas|xmas|festive)\b/, "navidad"],
  [/\b(?:coming of age|teen(?:age)?(?:rs?)?|high school)\b/, "adolescentes"],

  // País.
  [/\bk ?dramas?\b/, "kdrama"],
  [/\b(?:korean|(?:from )?(?:south )?korea)\b/, "coreana"],
  [/\b(?:japanese|(?:from )?japan)\b/, "japonesa"],
  [/\b(?:spanish|(?:from )?spain)\b/, "espanola"],
  [/\b(?:mexican|(?:from )?mexico)\b/, "mexicana"],
  [/\bargentin(?:ian|e|a)\b/, "argentina"],
  [/\b(?:french|(?:from )?france)\b/, "francesa"],
  [/\b(?:italian|(?:from )?italy)\b/, "italiana"],
  [/\b(?:german|(?:from )?germany)\b/, "alemana"],
  [/\b(?:british|english|from (?:the )?(?:uk|england|united kingdom))\b/, "britanica"],
  [/\b(?:turkish|(?:from )?turkey)\b/, "turca"],
  [/\bindian\b/, "bollywood"],
  [/\b(?:nordic|scandinavian|swedish|danish|norwegian)\b/, "nordica"],

  // Cines.
  [/\b(?:in|at) (?:the )?(?:movie )?(?:theat(?:er|re)s?|cinemas?)\b|\bnow playing\b|\bgo(?:ing)? to the (?:movies|cinema)\b/, "en cines"],

  // Duración y temporadas.
  [/\ban? hour and a half\b/, "hora y media"],
  [/\bhalf (?:an )?hour episodes?\b/, "episodios de media hora"],
  [/\b(?:short|shorter|quick|brief) episodes?\b/, "episodios cortos"],
  [/\b(?:long|longer) episodes?\b/, "episodios largos"],
  [/\b(?:mini ?series|limited series)\b/, "miniserie"],
  [/\b(?:a )?(?:single|one) season\b/, "una sola temporada"],
  [/\bseasons?\b/, "temporadas"],
  [/\bepisodes?\b/, "episodios"],
  [/\b(?:no|not) (?:more|longer|over) than\b|\bnot over\b/, "no mas de"],
  [/\b(?:less|fewer|shorter) than\b|\b(?:under|below)\b/, "menos de"],
  [/\b(?:more|longer|higher|better|greater) than\b|\b(?:over|above)\b/, "mas de"],
  [/\bat least\b|\bminimum(?: of)?\b/, "al menos"],
  [/\b(?:at most|maximum(?: of)?)\b/, "como mucho"],
  [/\bup to\b/, "hasta"],
  [new RegExp(`\\b(?:about|around|roughly)(?= (?:${AMOUNT}) ${COUNT_UNIT}\\b)`), "sobre"],
  [/\bnot too long\b/, "que no dure mucho"],
  [/\b(?:short|shorter|quick)\b/, "corta"],
  [/\b(?:long|longer)\b/, "larga"],

  // Nota.
  [/\bor (?:higher|more|above|better|over)\b/, "o mas"],
  [/\b(?:masterpieces?|must (?:see|watch)|all time (?:best|greats?)|best (?:ever|of all time)|cult classics?)\b/, "obra maestra"],
  [/\b(?:(?:well|highly|top|best) (?:rated|reviewed)|(?:critically )?acclaimed)\b/, "bien valorada"],
  [/\b(?:award winning|oscar winning)\b/, "premiada"],
  [/\b(?:(?:really|very) good|great|excellent)\b/, "muy buena"],
  [/\bworth (?:watching|it|my time)\b/, "que valga la pena"],
  [/\b(?:the )?best\b/, "las mejores"],
  [/\b(?:rated|rating(?: of)?|score(?: of)?)\b/, "nota de"],

  // Época.
  [/\b(?:the )?((?:19|20)\d0s)\b/, "los $1"],
  [/\b(?:the )?'?([3-9]0s)\b/, "los $1"],
  [/\b(?:the )?sixties\b/, "sesenta"],
  [/\b(?:the )?seventies\b/, "setenta"],
  [/\b(?:the )?eighties\b/, "ochenta"],
  [/\b(?:the )?nineties\b/, "noventa"],
  [/\bbetween\b/, "entre"],
  [/\b(?:since|after)\b/, "desde"],
  [/\b(?:before|older than)\b/, "antes de"],
  [/\bthis year(?:'s)?\b/, "de este ano"],
  [/\blast year(?:'s)?\b/, "del ano pasado"],
  [/\b(?:new|latest) (?:movies?|films?)\b/, "nuevas peliculas"],
  [/\b(?:new|latest) (?:tv )?(?:shows?|series)\b/, "nuevas series"],
  [/\b(?:new releases?|recent(?:ly released)?|just released|just came out|latest)\b/, "recientes"],
  [/\bmodern\b/, "moderna"],
  [/\b(?:classics?|old(?:er)?|vintage|black and white)\b/, "clasica"],

  // Tipo.
  [/\bmovies?\b/, "pelicula"],
  [/\b(?:tv |television )?(?:shows?|series)\b/, "serie"],

  // Negación. «or» dentro de una negación ya llega como «nor».
  [/\bnothing (?:with|about|of)\b/, "nada de"],
  [/\bnothing\b/, "nada que sea"],
  [/\b(?:without|avoid(?:ing)?|except(?: for)?|other than|excluding)\b/, "sin"],
  [/\b(?:(?:is|are|do|does|did|was|has|have|had) )?not\b/, "no"],
  [/\bneither\b|\bnor\b/, "ni"],

  // Palabras de unión que los patrones españoles esperan.
  [/\bany(?:thing)?\b/, "algo"],
  [/\bsomething\b/, "algo"],
  [/\bthings?\b/, "cosas"],
  [/\btoo\b/, "demasiado"],
  [/\b(?:much|many)\b/, "mucho"],
  [/\bthat\b/, "que"],
  [/\bhours?\b|\bhrs?\b/, "horas"],
  [/\bminutes?\b/, "minutos"],
  [/\ban?\b/, "una"],
  [/\bone\b/, "una"],
  [/\btwo\b/, "dos"],
  [/\bthree\b/, "tres"],
  [/\bfour\b/, "cuatro"],
  [/\bfive\b/, "cinco"],
  [/\bsix\b/, "seis"],
  [/\bseven\b/, "siete"],
  [/\beight\b/, "ocho"],
  [/\bnine\b/, "nueve"],
  [/\bten\b/, "diez"],
  [/\bthe\b/, "la"],
  [/\bwith\b/, "con"],
  [/\bfor\b/, "para"],
  [/\b(?:from|of|about)\b/, "de"],
  [/\b(?:on|in)\b/, "en"],
  [/\band\b/, "y"],
  [/\bor\b/, "o"],
  [/\bto\b/, "a"],
  [/\bbut\b/, "pero"],
];

const RULES_G = RULES.map(([re, out]) => [new RegExp(re.source, "g"), out]);

/** Petición en inglés (ya normalizada) → palabras clave en español. */
export function englishToSpanish(normalized) {
  let text = ` ${normalized} `
    .replace(/[‘’]/g, "'")
    .replace(/\bcan't\b/g, "can not")
    .replace(/\bwon't\b/g, "will not")
    .replace(/n't\b/g, " not")
    // «gore-free»: sin gore. Los demás guiones separan palabras (2-hour).
    .replace(/\b([a-z]+)-free\b/g, "without $1")
    .replace(/([a-z0-9])-(?=[a-z])/g, "$1 ")
    // «two and a half hours», «90 minutes max», «a 2 hour movie».
    .replace(/\b([a-z]+|\d+) and a half hours\b/g, "$1 hours y media")
    .replace(new RegExp(`\\b((?:${AMOUNT}) ${COUNT_UNIT}) (?:or (?:less|under|shorter)|max(?:imum)?|tops|at most)\\b`, "g"), "at most $1")
    .replace(new RegExp(`\\ban? (\\d+|two|three|four) (${COUNT_UNIT})\\b`, "g"), "de $1 $2")
    .replace(new RegExp(`\\b(on (?:${PROVIDER_NAMES}) (?:or|and)) (?!on\\b)(?=${PROVIDER_NAMES})`, "g"), "$1 on ");

  // «without romance or horror»: la negación alcanza a toda la enumeración.
  const reach = /(\b(?:without|not?|nor|avoid|except|nothing)\b(?! (?:more|longer|over)\b)[^,.;!?]*?) or\b(?! (?:higher|more|above|better|over)\b)/;
  while (reach.test(text)) text = text.replace(reach, "$1 nor");

  const done = [];
  for (const [re, out] of RULES_G) {
    text = text.replace(re, (_, group) => {
      done.push(out.replace("$1", typeof group === "string" ? group : ""));
      return ` \uE000${done.length - 1}\uE001 `;
    });
  }
  return text
    .replace(/\uE000(\d+)\uE001/g, (_, index) => done[Number(index)])
    .replace(/\s+/g, " ")
    .trim();
}

const SIMILAR_CUE = /\b(similar to|in the (?:style|vein) of|along the lines of|reminiscent of|if i (?:liked|loved|enjoyed)|i (?:really )?(?:liked|loved|enjoyed)|(?<!\b(?:would|you|feel|not|i'd|we'd|don't)\s)like)\s+/g;
const SIMILAR_STOP = new RegExp(`[,.;!?]|\\s+(?:but|and (?:that|with)|that|which|although|with|without|for|what)\\s|\\s+(?:on|in|at)\\s+(?:${PROVIDER_NAMES}|(?:the )?(?:theat|cinema))`, "i");

/** Título de «like X», «similar to X»… con sus mayúsculas, o null. */
export function similarTitleInEnglish(original) {
  const src = String(original || "").replace(/[‘’]/g, "'");
  const quoted = src.match(/[«"“]([^«»"“”]{2,60})[»"”]/);
  if (quoted) return quoted[1].trim();
  for (const m of src.toLowerCase().matchAll(SIMILAR_CUE)) {
    const tail = src.slice(m.index + m[0].length);
    const end = tail.search(SIMILAR_STOP);
    const title = (end >= 0 ? tail.slice(0, end) : tail)
      .trim()
      .slice(0, 60)
      .replace(/^the (?:show|series|movie|film|saga)\s+/i, "")
      .trim();
    if (title.length < 2) continue;
    // «like» a secas solo introduce un título si va en mayúscula.
    if (m[1] === "like" && !/^[A-ZÁÉÍÓÚÑ0-9]/.test(title)) continue;
    if (/^(?:it|that|this|those|these|my|your|something|an?)\b(?! [A-Z])/i.test(title)) continue;
    return title;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Etiquetas de los criterios, para la respuesta.

const LABELS = {
  acción: "action", aventuras: "adventure", animación: "animated", comedia: "comedy", crimen: "crime",
  documental: "documentary", drama: "drama", familia: "family", fantasía: "fantasy", historia: "historical",
  terror: "horror", música: "music", misterio: "mystery", romance: "romance", "ciencia ficción": "science fiction",
  suspense: "thriller", bélica: "war", western: "western", reality: "reality",
  "algo ligero": "something light", "para reír": "for a laugh", "para emocionarse": "to be moved", "con tensión": "gripping",
  "para pensar": "thought-provoking", "que dé miedo": "scary", "para ver en pareja": "for date night",
  "para ver con niños": "to watch with kids",
  "basada en hechos reales": "based on a true story", "de atracos": "about heists", "viajes en el tiempo": "time travel",
  zombis: "zombies", navideña: "Christmas", superhéroes: "superheroes", "de crecer": "coming of age", distopía: "dystopian",
  miniserie: "miniseries",
  coreana: "Korean", japonesa: "Japanese", española: "Spanish", mexicana: "Mexican", argentina: "Argentinian",
  francesa: "French", italiana: "Italian", alemana: "German", británica: "British", turca: "Turkish", india: "Bollywood",
  nórdica: "Nordic",
  "de las mejor valoradas": "among the highest rated", "bien valoradas": "well rated",
  recientes: "recent", "de los últimos años": "from the last few years", clásicas: "classics",
  "de una temporada": "with a single season",
};

const LABEL_PATTERNS = [
  [/^nota de (.+) o más$/, (n) => `rated ${n.replace(",", ".")} or higher`],
  [/^de (\d+) temporadas como mucho$/, (n) => `with ${n} seasons at most`],
  [/^de menos de (\d+) temporadas$/, (n) => `with fewer than ${n} seasons`],
  [/^de (\d+) temporadas o más$/, (n) => `with ${n} seasons or more`],
  [/^de (\d{4}) a (\d{4})$/, (a, b) => `from ${a} to ${b}`],
  [/^desde (\d{4})$/, (y) => `from ${y} on`],
  [/^anterior a (\d{4})$/, (y) => `before ${y}`],
  [/^de los (\d+)$/, (d) => `from the ${d}s`],
  [/^de (\d{4})$/, (y) => `from ${y}`],
];

/** Etiqueta española de un criterio → inglés (la misma si no se conoce). */
export function englishLabel(label) {
  if (LABELS[label]) return LABELS[label];
  for (const [re, build] of LABEL_PATTERNS) {
    const m = String(label || "").match(re);
    if (m) return build(...m.slice(1));
  }
  return label;
}
