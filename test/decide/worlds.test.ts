import { expect, test } from 'vitest';
import { splitBy, worldsOf, type Dimension, type World } from '../../src/decide/worlds.ts';

const binary = (line: number): Dimension => ({ id: `date:S1-L${line}`, readings: ['2025-03-04', '2025-04-03'] });
const readingsOf = (worlds: ReturnType<typeof worldsOf>) => (worlds === 'too many' ? worlds : worlds.map((world) => Object.fromEntries(world)));

// ADR 0002: one world per combination of readings, every combination exactly once.
test('dimensions multiply into one world per combination of readings', () => {
  const day: Dimension = { id: 'date:S1-L3', readings: ['2025-02-01', '2025-01-02'] };
  const month: Dimension = { id: 'date:S1-L4', readings: ['2025-03-04', '2025-04-03', '2025-12-12'] };
  expect(readingsOf(worldsOf([day, month]))).toEqual(
    day.readings.flatMap((first) => month.readings.map((second) => ({ 'date:S1-L3': first, 'date:S1-L4': second }))),
  );
  expect(readingsOf(worldsOf([]))).toEqual([{}]);
});

// ADR 0002: the number of worlds is capped at 4,096; above the cap the whole case escalates.
test('4,096 worlds are enumerated; one more dimension is too many', () => {
  const twelve = Array.from({ length: 12 }, (_, index) => binary(index + 1));
  expect(readingsOf(worldsOf(twelve))).toHaveLength(4096);
  expect(worldsOf([...twelve, binary(13)])).toBe('too many');
});

// ADR 0002: splitBy lists the dimensions that change a verdict on their own, and no others.
test('splitBy names only the dimensions that change the outcome on their own', () => {
  const worlds = worldsOf([binary(1), binary(2), binary(3)]);
  if (worlds === 'too many') throw new Error('three dimensions are under the cap');
  const late = (world: World, line: number) => world.get(`date:S1-L${line}`) === '2025-04-03';

  expect(splitBy(worlds, () => 'counts')).toEqual([]);
  expect(splitBy(worlds, (world) => (late(world, 2) ? 'counts' : 'does_not_count'))).toEqual(['date:S1-L2']);
  expect(splitBy(worlds, (world) => (late(world, 1) && late(world, 3) ? 'counts' : 'does_not_count'))).toEqual(['date:S1-L1', 'date:S1-L3']);
});
