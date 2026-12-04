import assert from 'node:assert/strict'
import test from 'node:test'

// rAF manual: cada llamada a `tick()` es un fotograma.
let callbacks = []
globalThis.window = {
  requestAnimationFrame: (cb) => {
    callbacks.push(cb)
    return callbacks.length
  },
}
const tick = () => {
  const run = callbacks
  callbacks = []
  for (const cb of run) cb()
}
const el = (transition = '') => ({ style: { transition } })

const { skipTransitionOnce } = await import('./skipTransitionOnce.js')

test('apaga la transición y la devuelve dos fotogramas después', () => {
  const a = el()
  skipTransitionOnce(a)
  assert.equal(a.style.transition, 'none')
  tick()
  assert.equal(a.style.transition, 'none', 'el primer rAF puede ir antes del recálculo')
  tick()
  assert.equal(a.style.transition, '')
})

test('varias llamadas en el mismo fotograma comparten un rAF', () => {
  const a = el()
  const b = el()
  skipTransitionOnce(a)
  skipTransitionOnce(b)
  skipTransitionOnce(a)
  assert.equal(callbacks.length, 1)
  tick()
  tick()
  assert.equal(a.style.transition, '')
  assert.equal(b.style.transition, '')
})

test('respeta una transición en línea que puso el componente', () => {
  const a = el('transform 300ms ease')
  skipTransitionOnce(a)
  assert.equal(a.style.transition, 'transform 300ms ease')
  assert.equal(callbacks.length, 0)
})

test('no pisa una transición que el componente escribe mientras tanto', () => {
  const a = el()
  skipTransitionOnce(a)
  a.style.transition = 'scale 288ms ease'
  tick()
  tick()
  assert.equal(a.style.transition, 'scale 288ms ease')
})
