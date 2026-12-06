// Comparación de cadenas en tiempo constante (no depende de dónde difieren).
// Sin dependencias de Node para que funcione igual en runtime Node y Edge.
export function safeEqual(a, b) {
  const x = String(a ?? '')
  const y = String(b ?? '')
  let diff = x.length ^ y.length
  const len = Math.max(x.length, y.length)
  for (let i = 0; i < len; i += 1) {
    diff |= (x.charCodeAt(i) || 0) ^ (y.charCodeAt(i) || 0)
  }
  return diff === 0
}
