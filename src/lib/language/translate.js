// El texto en español es la clave: si falta la traducción, se ve el español (o
// lo que diga `fallback`, el t() del proveedor de fuera).
export function createTranslator(messages, fallback) {
  return (text, values) => {
    const known = messages && Object.hasOwn(messages, text);
    if (!known && fallback) return fallback(text, values);
    const translated = known ? messages[text] : text;
    if (!values) return translated;
    return translated.replace(/\{(\w+)\}/g, (match, name) =>
      Object.hasOwn(values, name) ? String(values[name]) : match,
    );
  };
}

/** Marca un texto que se define fuera de un componente y se traduce al pintarlo con t(). */
export const msg = (text) => text;
