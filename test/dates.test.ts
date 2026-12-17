import { describe, expect, it } from 'vitest';
import { addMonths, ageInYears, dateReadings } from '../src/domain/dates.js';

describe('dateReadings', () => {
  it('returns both readings when day and month could swap', () => {
    expect(dateReadings('03/04/2025')).toEqual(['2025-03-04', '2025-04-03']);
  });
  it('returns one reading when only one is a valid date', () => {
    expect(dateReadings('25/04/2025')).toEqual(['2025-04-25']);
    expect(dateReadings('04/25/2025')).toEqual(['2025-04-25']);
  });
  it('returns one reading when day equals month', () => {
    expect(dateReadings('05.05.2025')).toEqual(['2025-05-05']);
  });
  it('reads ISO and named-month dates', () => {
    expect(dateReadings('2025-4-3')).toEqual(['2025-04-03']);
    expect(dateReadings('3 Apr 2025')).toEqual(['2025-04-03']);
    expect(dateReadings('April 3, 2025')).toEqual(['2025-04-03']);
    expect(dateReadings('3 Sept 2025')).toEqual(['2025-09-03']);
  });
  it('refuses what it would have to guess', () => {
    expect(dateReadings('03/04/25')).toEqual([]); // century unknown
    expect(dateReadings('31/02/2025')).toEqual([]);
    expect(dateReadings('3 Mayday 2025')).toEqual([]);
    expect(dateReadings('soon')).toEqual([]);
  });
});

describe('date maths', () => {
  it('clamps month ends', () => {
    expect(addMonths('2024-01-31', 1)).toBe('2024-02-29');
    expect(addMonths('2025-01-31', 1)).toBe('2025-02-28');
    expect(addMonths('2025-11-15', 3)).toBe('2026-02-15');
  });
  it('counts whole years of age', () => {
    expect(ageInYears('2013-06-10', '2026-06-09')).toBe(12);
    expect(ageInYears('2013-06-10', '2026-06-10')).toBe(13);
  });
});
