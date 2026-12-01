// Filas que se abren al pulsar en cualquier parte, como las del Diario, pero
// que llevan dentro otros enlaces (avatar, autor, lista…) o botones (spoiler,
// «leer más»): no pueden ser un único <Link> sin anidar enlaces. La fila
// delega el clic en su enlace principal, marcado con `data-row-primary`, que
// conserva su propio onClick (vista previa en el panel) y su href.
//
// Uso:
//   <article className={ROW_PRIMARY_CLASS} onClick={openRowPrimary}>
//     …<Link href={href} {...ROW_PRIMARY_PROPS}>Título</Link>…
//   </article>

export const ROW_PRIMARY_PROPS = { "data-row-primary": "" };

// Mano y el mismo aclarado al pasar el ratón que la fila del Diario. El título
// se ilumina con `group-hover/row:`.
export const ROW_PRIMARY_CLASS = "group/row cursor-pointer transition-colors hover:bg-white/[0.035]";

const INTERACTIVE =
  "a, button, input, textarea, select, label, summary, [role='button'], [role='link'], [role='menuitem']";

export function shouldDelegateRowClick(event) {
  if (event.defaultPrevented) return false;
  const row = event.currentTarget;
  const target = event.target;
  // Un enlace o botón propio de la fila (también el principal, que recibe el
  // clic reenviado y lo vuelve a burbujear hasta aquí) se ocupa de sí mismo.
  if (target && typeof target.closest === "function") {
    const interactive = target.closest(INTERACTIVE);
    if (interactive && row?.contains?.(interactive)) return false;
  }
  // Seleccionar texto de la reseña no abre el título.
  const selection = typeof window !== "undefined" ? window.getSelection?.() : null;
  if (selection && !selection.isCollapsed && row?.contains?.(selection.anchorNode)) return false;
  return true;
}

export function openRowPrimary(event) {
  if (!shouldDelegateRowClick(event)) return;
  const link = event.currentTarget.querySelector("[data-row-primary]");
  if (!link) return;
  // Con las teclas modificadoras (cmd/ctrl = pestaña nueva), como un clic en
  // el propio enlace.
  link.dispatchEvent(
    new MouseEvent("click", {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      ctrlKey: event.ctrlKey,
      metaKey: event.metaKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
    }),
  );
}
