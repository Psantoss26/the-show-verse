// src/lib/ui/countGlyphs.js
//
// Cifras de PT Sans Bold (las de la web) como trazados, para centrar un número
// en su círculo por geometría. Como texto no se puede: Chrome lo coloca en
// píxel de dispositivo y cada cifra trae huecos laterales distintos.
//
// Sacadas de src/app/fonts/pt-sans-700-latin.woff2, en unidades de la fuente
// (1000 por em), con la y hacia abajo y la línea base en 0. `left` y `right`
// son los bordes pintados de la cifra.

const DIGITS = [
  { advance: 567, left: 40, right: 528, d: "M40 -351Q40 -535 103 -624Q166 -714 284 -714Q410 -714 469 -625Q528 -537 528 -351Q528 -166 465 -76Q401 14 283 14Q158 14 99 -80Q40 -175 40 -351ZM170 -351Q170 -229 197 -162Q223 -96 284 -96Q343 -96 371 -157Q398 -218 398 -351Q398 -472 372 -538Q346 -604 283 -604Q223 -604 197 -542Q170 -480 170 -351Z" },
  { advance: 567, left: 63, right: 500, d: "M101 -110L240 -110L240 -505L255 -573L207 -514L118 -453L63 -528L291 -712L364 -712L364 -110L500 -110L500 0L101 0Z" },
  { advance: 567, left: 69, right: 490, d: "M475 -529Q475 -478 457 -426Q438 -374 410 -324Q381 -274 347 -227Q312 -181 279 -142L226 -101L226 -96L298 -110L490 -110L490 0L69 0L69 -67Q93 -92 123 -125Q153 -159 184 -196Q214 -234 243 -274Q272 -314 295 -354Q318 -395 332 -433Q345 -471 345 -505Q345 -546 322 -572Q298 -599 247 -599Q215 -599 182 -585Q148 -572 125 -551L73 -643Q112 -675 162 -694Q211 -714 278 -714Q321 -714 357 -702Q393 -690 419 -667Q445 -644 460 -609Q475 -575 475 -529Z" },
  { advance: 567, left: 78, right: 498, d: "M241 -96Q303 -96 336 -129Q368 -162 368 -209Q368 -266 334 -293Q300 -320 227 -320L155 -320L155 -389L276 -554L333 -599L254 -590L86 -590L86 -700L468 -700L468 -629L327 -440L283 -413L283 -408L325 -414Q360 -411 392 -398Q423 -385 447 -360Q470 -336 484 -300Q498 -264 498 -217Q498 -158 479 -115Q459 -72 425 -43Q390 -14 344 0Q298 14 245 14Q201 14 154 6Q107 -2 78 -17L113 -125Q139 -112 171 -104Q202 -96 241 -96Z" },
  { advance: 567, left: 19, right: 553, d: "M553 -195L443 -195L443 0L322 0L322 -195L19 -195L19 -269L336 -705L443 -705L443 -299L553 -299ZM322 -452L331 -536L327 -536L293 -464L189 -329L139 -291L203 -299L322 -299Z" },
  { advance: 567, left: 68, right: 486, d: "M220 -101Q286 -101 321 -133Q356 -165 356 -221Q356 -281 315 -309Q274 -337 198 -337L119 -334L119 -700L463 -700L463 -578L231 -578L231 -443L272 -447Q321 -445 361 -429Q400 -413 428 -384Q456 -356 471 -315Q486 -275 486 -225Q486 -166 466 -121Q446 -76 411 -46Q375 -16 327 -1Q279 14 222 14Q177 14 137 7Q96 -1 68 -14L103 -122Q126 -112 154 -106Q181 -101 220 -101Z" },
  { advance: 567, left: 52, right: 520, d: "M520 -217Q520 -168 504 -126Q487 -84 457 -53Q427 -22 385 -4Q342 14 291 14Q239 14 196 -2Q152 -19 120 -52Q88 -85 70 -135Q52 -185 52 -251Q52 -350 81 -430Q109 -510 158 -569Q206 -629 271 -665Q335 -702 407 -714L436 -611Q386 -603 344 -580Q302 -557 270 -525Q237 -493 215 -453Q192 -414 183 -372Q203 -397 235 -414Q267 -432 315 -432Q360 -432 398 -418Q436 -404 463 -376Q490 -349 505 -309Q520 -269 520 -217ZM394 -210Q394 -322 284 -322Q244 -322 217 -304Q189 -286 178 -262Q176 -251 176 -243Q176 -235 176 -227Q176 -203 183 -179Q190 -156 204 -137Q217 -119 238 -107Q259 -96 288 -96Q335 -96 365 -128Q394 -160 394 -210Z" },
  { advance: 567, left: 60, right: 511, d: "M104 0L333 -539L377 -588L317 -578L60 -578L60 -700L511 -700L511 -662L231 0Z" },
  { advance: 567, left: 61, right: 507, d: "M61 -171Q61 -206 70 -233Q79 -261 96 -283Q112 -306 135 -324Q157 -342 183 -357Q134 -388 106 -428Q78 -469 78 -529Q78 -568 93 -602Q107 -636 135 -661Q162 -686 201 -700Q240 -714 289 -714Q334 -714 371 -702Q408 -690 435 -668Q461 -646 476 -614Q490 -583 490 -545Q490 -486 464 -445Q437 -404 386 -370Q446 -335 477 -293Q507 -251 507 -185Q507 -140 491 -103Q474 -67 444 -41Q414 -15 372 0Q330 14 280 14Q230 14 190 1Q149 -13 121 -37Q92 -61 77 -95Q61 -129 61 -171ZM383 -184Q383 -207 372 -226Q361 -245 344 -260Q326 -276 305 -289Q283 -302 261 -314Q214 -287 197 -255Q179 -224 179 -193Q179 -153 207 -124Q234 -96 283 -96Q328 -96 356 -118Q383 -140 383 -184ZM202 -527Q202 -503 211 -485Q220 -467 236 -453Q251 -440 271 -428Q290 -417 311 -407Q371 -458 371 -519Q371 -561 347 -582Q322 -604 287 -604Q243 -604 223 -581Q202 -558 202 -527Z" },
  { advance: 567, left: 45, right: 517, d: "M45 -481Q45 -532 61 -575Q76 -618 106 -648Q135 -679 178 -696Q220 -714 275 -714Q388 -714 453 -646Q517 -579 517 -450Q517 -334 488 -249Q458 -165 409 -108Q359 -52 294 -22Q229 8 157 14L129 -88Q184 -95 227 -115Q270 -135 301 -164Q332 -194 352 -231Q371 -269 379 -312Q355 -286 328 -276Q300 -266 254 -266Q216 -266 179 -279Q141 -292 112 -318Q82 -345 64 -385Q45 -426 45 -481ZM171 -488Q171 -431 203 -402Q235 -373 283 -373Q324 -373 350 -386Q376 -399 390 -418Q393 -439 393 -458Q393 -486 386 -513Q379 -540 365 -561Q350 -582 328 -594Q305 -607 274 -607Q225 -607 198 -575Q171 -544 171 -488Z" },
];

/** Alto de una cifra de PT Sans en unidades de la fuente. */
const DIGIT_HEIGHT = 700;

/**
 * Coloca `count` centrado en una píldora de `height` px (círculo si cabe).
 * Devuelve el ancho de la píldora, la escala y el origen de cada cifra.
 */
export function layoutCount(count, { height, digitHeight = 8, paddingX = 5 }) {
  const digits = [...String(Math.max(0, Math.trunc(Number(count) || 0)))].map((c) => DIGITS[Number(c)]);
  const scale = digitHeight / DIGIT_HEIGHT;
  const last = digits.length - 1;
  let pen = 0;
  const origins = digits.map((digit) => {
    const x = pen;
    pen += digit.advance;
    return x;
  });
  const inkLeft = digits[0].left;
  const inkRight = origins[last] + digits[last].right;
  // Ancho par, como el alto: el centro cae en píxel entero.
  const width = Math.max(height, 2 * Math.ceil(((inkRight - inkLeft) * scale) / 2 + paddingX));
  const x0 = width / 2 - ((inkLeft + inkRight) / 2) * scale;
  return {
    width,
    scale,
    y: height / 2 + digitHeight / 2,
    glyphs: digits.map((digit, i) => ({ d: digit.d, x: x0 + origins[i] * scale })),
    ink: { left: x0 + inkLeft * scale, right: x0 + inkRight * scale },
  };
}
