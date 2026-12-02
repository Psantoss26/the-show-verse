import assert from 'node:assert/strict';
import test from 'node:test';
import { reviewTextKey } from './reviewText.js';

test('reseñas con el mismo texto: iguales aunque cambien los espacios', () => {
  // Casos reales de las cuentas espejo: espacio duro (U+00A0) en lugar de
  // espacio normal y un espacio de más antes de un salto de párrafo.
  assert.equal(
    reviewTextKey('De las mejores románticas que he visto'),
    reviewTextKey('De las mejores románticas que he visto'),
  );
  assert.equal(reviewTextKey('increíble \n\ncreo que'), reviewTextKey('increíble\n\ncreo que'));
  assert.equal(reviewTextKey('  Hola.  '), reviewTextKey('Hola.'));
  // Mismo texto escrito con acentos compuestos o descompuestos.
  assert.equal(reviewTextKey('café'), reviewTextKey('café'));
});

test('reseñas con distinto texto: distintas, aunque empiecen igual', () => {
  assert.notEqual(reviewTextKey('Muy buena.'), reviewTextKey('Muy buena. La segunda vez, mejor.'));
  assert.notEqual(reviewTextKey('Muy buena'), reviewTextKey('muy buena'));
  assert.notEqual(reviewTextKey('Muy buena.'), reviewTextKey('Muy buena!'));
});

test('texto vacío: sin clave', () => {
  assert.equal(reviewTextKey(''), '');
  assert.equal(reviewTextKey('  \n'), '');
  assert.equal(reviewTextKey(null), '');
});
