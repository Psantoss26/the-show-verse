import test from 'node:test'
import assert from 'node:assert/strict'
import { safeEqual } from './safeEqual.js'

test('safeEqual: iguales y distintas', () => {
  assert.equal(safeEqual('abc', 'abc'), true)
  assert.equal(safeEqual('abc', 'abd'), false)
  assert.equal(safeEqual('abc', 'abcd'), false)
  assert.equal(safeEqual('', ''), true)
  assert.equal(safeEqual('', 'a'), false)
})

test('safeEqual: valores nulos y no cadena', () => {
  assert.equal(safeEqual(null, ''), true)
  assert.equal(safeEqual(undefined, 'a'), false)
  assert.equal(safeEqual('ñ', 'ñ'), true)
})
