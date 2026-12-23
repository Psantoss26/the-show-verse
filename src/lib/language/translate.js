// El texto en español es la clave: si falta la traducción, se ve el español.
export function createTranslator(messages) {
  return (text, values) => {
    const translated = messages && Object.hasOwn(messages, text) ? messages[text] : text;
    if (!values) return translated;
    return translated.replace(/\{(\w+)\}/g, (match, name) =>
      Object.hasOwn(values, name) ? String(values[name]) : match,
    );
  };
}
