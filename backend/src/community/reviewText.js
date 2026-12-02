// Texto de una reseña para reconocer otra literalmente igual del mismo
// usuario y título: mismas letras, mayúsculas y signos, sin tener en cuenta
// los espacios (el espacio duro de Letterboxd, uno de más antes de un salto
// de párrafo…) ni la forma de escribir los acentos. Dos reseñas con distinto
// texto del mismo título se pueden guardar; dos con este mismo texto, no.
export function reviewTextKey(body) {
  return String(body ?? '')
    .normalize('NFC')
    .replace(/\s+/g, ' ')
    .trim();
}
