import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import test from 'node:test'

// El bloque derecho del navbar se aparta del drawer con una variable CSS que
// viaja por TRES archivos sin ninguna importación entre ellos: el provider la
// publica en una regla CSS propia, el navbar publica su tope y globals.css las combina. Un
// renombrado en cualquiera de ellos desactivaría el desplazamiento en silencio
// -- sin error de compilación, sin test rojo y sin nada visible hasta abrir una
// ficha--, así que el contrato se comprueba aquí.
const INSET_VAR = '--sv-detail-drawer-inset'
const MAX_VAR = '--sv-navbar-right-shift-max'

const read = (relative) =>
  readFile(new URL(relative, import.meta.url), 'utf8')

test('el provider publica el ancho del drawer en una regla para el navbar', async () => {
  const provider = await read('../../components/dashboard/DetailModalProvider.jsx')

  assert.match(provider, new RegExp(`DRAWER_INSET_VAR = "${INSET_VAR}"`))
  // En una regla con el selector de las piezas que la leen, NUNCA en <html>:
  // cualquier escritura en el `style` de la raíz recalcula el documento entero
  // (~115 ms en la APK de la tablet con Favoritos abierto).
  assert.match(provider, /drawerInsetRule\(\)\.style\.setProperty\(DRAWER_INSET_VAR/)
  assert.match(provider, /drawerInsetRule\(\)\.style\.removeProperty\(DRAWER_INSET_VAR/)
  assert.doesNotMatch(provider, /documentElement\.style\.(set|remove)Property\(DRAWER_INSET_VAR/)
  assert.doesNotMatch(provider, /root\.style\.(set|remove)Property\(DRAWER_INSET_VAR/)
  // Se publica en los DOS modos: el panel tapa el borde derecho esté acoplado
  // o superpuesto. Superpuesto, directamente; acoplado, dentro de la mutación
  // del FLIP (`alongside` de applyContentMargin), en el mismo recálculo de
  // estilos que el margen de la página.
  const start = provider.indexOf("const updateDrawerWidth")
  const body = provider.slice(start, provider.indexOf("}, [docked", start))
  const overlay = body.slice(body.indexOf("if (!docked || !contentRef.current) {"))
  assert.ok(overlay.length < body.length, "no se encontró la rama superpuesta")
  assert.match(
    overlay.slice(0, overlay.indexOf("return;")),
    /publishDrawerInset\(width\);/,
    "superpuesto dejaría de publicar el ancho y el navbar no se apartaría",
  )
  assert.match(
    body,
    /applyContentMargin\([\s\S]*?\(\) => publishDrawerInset\(width\),?\s*\)/,
    "acoplado dejaría de publicar el ancho y el navbar no se apartaría",
  )
  // Y se retira al cerrar, o la barra se quedaría apartada sin motivo.
  assert.match(provider, /publishDrawerInset\(null\)/)
  // Al abrir y al cerrar se mueve con el reloj del panel, no con su transición
  // CSS: al cerrar volvía a su sitio antes de que el panel saliera.
  assert.match(provider, /syncDrawerInsetWithPanel\(false\)/)
  assert.match(provider, /syncDrawerInsetWithPanel\(true\)/)
})

test('el navbar publica el hueco libre como tope', async () => {
  const navbar = await read('../../components/navigation/Navbar.jsx')

  assert.match(navbar, new RegExp(`"${MAX_VAR}"`))
  // En <html>, no en el header: la ficha de teléfono acoplada del drawer
  // también lo lee para no moverse tanto como para tapar esos botones, y
  // cuelga de otra rama del árbol.
  assert.match(navbar, /document\.documentElement\.style\.setProperty\(\s*\n\s*"--sv-navbar-right-shift-max"/)
  assert.match(navbar, /className="sv-navbar-right-shift /)
})

test('la regla combina las dos variables y acota el recorrido', async () => {
  const css = await read('../../app/globals.css')
  const rule = css.slice(css.indexOf('.sv-navbar-right-shift {'))

  assert.ok(rule.startsWith('.sv-navbar-right-shift {'), 'falta la regla')
  const body = rule.slice(0, rule.indexOf('}'))

  // `min(...)` es lo que impide que el bloque se monte sobre las secciones
  // cuando el panel es más ancho que el carril central.
  assert.match(body, /min\(/)
  assert.ok(body.includes(`var(${INSET_VAR}, 0px)`), 'falta el ancho del drawer')
  assert.ok(body.includes(`var(${MAX_VAR}, 0px)`), 'falta el tope')
  // Con `transform`, no con padding/margin: si cambiara, el ancho medido del
  // bloque dependería del propio desplazamiento y el tope se realimentaría.
  assert.match(body, /transform:\s*translate3d/)
})

test('el arrastre del tirador desactiva la transición', async () => {
  const [modal, css] = await Promise.all([
    read('../../components/dashboard/DetailModal.jsx'),
    read('../../app/globals.css')
  ])

  // Sin esto el bloque iría ~320ms por detrás del tirador.
  assert.match(modal, /dataset\.svDrawerResizing = ""/)
  assert.match(modal, /delete document\.documentElement\.dataset\.svDrawerResizing/)
  assert.match(
    css,
    /:root\[data-sv-drawer-resizing\] \.sv-navbar-right-shift \{\s*transition: none;/
  )
})

test("en tablet la barra INFERIOR también se aparta del drawer", async () => {
  const [navbar, css] = await Promise.all([
    read("../../components/navigation/Navbar.jsx"),
    read("../../app/globals.css"),
  ])

  assert.match(navbar, /className=\{`sv-navbar-bottom-shift desktop:hidden fixed/)

  const rule = css.slice(css.indexOf(".sv-navbar-bottom-shift {"))
  const body = rule.slice(0, rule.indexOf("}"))

  // Centrado y compactación se componen con propiedades independientes.
  assert.match(body, /left: 50%;/)
  assert.match(body, /translate: calc\(-50% \+ \(var\(--sv-bottom-space\) - 100vw\) \/ 2\) 0;/)
  const transition = body.slice(body.indexOf("transition:"))
  assert.match(transition, /translate 320ms/)
  assert.match(transition, /scale 300ms/)
  assert.doesNotMatch(transition, /(?:left|width) \d+ms/)

  // Y se estrecha: en una tablet de 768px con el panel a la mitad, la barra de
  // 28rem no cabe en los 384px que quedan por mucho que se desplace.
  assert.match(body, /width: min\(calc\(var\(--sv-bottom-space\) - 2rem\), 28rem\);/)

  // Solo desde 768px: por debajo no hay drawer —en móvil la ficha se abre como
  // página— y la barra conserva su tamaño de siempre.
  assert.ok(
    css.lastIndexOf("@media (min-width: 768px)", css.indexOf(".sv-navbar-bottom-shift {")) > -1,
    "la regla tiene que quedar dentro del breakpoint de tablet",
  )
})
