import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';

test('booklet text becomes numbered S1 lines, whatever the line endings', () => {
  const expected = [
    { id: 'S1-L1', text: 'Immunisation record' },
    { id: 'S1-L2', text: 'MMR Priorix 03/04/2025' },
  ];
  expect(bookletLines('Immunisation record\nMMR Priorix 03/04/2025\n')).toEqual(expected);
  expect(bookletLines('Immunisation record\r\nMMR Priorix 03/04/2025\r\n')).toEqual(expected);
});
