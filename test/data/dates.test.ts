import { expect, test } from 'vitest';
import { dateLikeMatches, writtenDates } from '../../src/data/dates.ts';

test('a day/month-ambiguous date keeps both readings, earliest first', () => {
  expect(writtenDates('MMR Priorix 03/04/2025')).toEqual([{ written: '03/04/2025', readings: ['2025-03-04', '2025-04-03'] }]);
});

test('a date whose day equals its month has one reading', () => {
  expect(writtenDates('04/04/2025')).toEqual([{ written: '04/04/2025', readings: ['2025-04-04'] }]);
});

test('impossible calendar readings are dropped', () => {
  expect(writtenDates('25/03/2025')).toEqual([{ written: '25/03/2025', readings: ['2025-03-25'] }]);
  expect(writtenDates('31/04/2025')).toEqual([{ written: '31/04/2025', readings: [] }]);
});

test('a date with an English month name has one reading', () => {
  expect(writtenDates('MMR Priorix 11 Feb 2025')).toEqual([{ written: '11 Feb 2025', readings: ['2025-02-11'] }]);
  expect(writtenDates('30 Feb 2025')).toEqual([{ written: '30 Feb 2025', readings: [] }]);
});

test('an ISO date has one reading (spec 014)', () => {
  expect(writtenDates('MMR Priorix 2025-02-11 Lot PH905F')).toEqual([{ written: '2025-02-11', readings: ['2025-02-11'] }]);
  expect(writtenDates('2025-02-30')).toEqual([{ written: '2025-02-30', readings: [] }]);
});

test('a dotted date is read like a slashed one, so its order is never guessed (spec 014)', () => {
  expect(writtenDates('ROR Priorix 03.04.2025')).toEqual([{ written: '03.04.2025', readings: ['2025-03-04', '2025-04-03'] }]);
  expect(writtenDates('ROR Priorix 29.09.2025')).toEqual([{ written: '29.09.2025', readings: ['2025-09-29'] }]);
});

test('date-like matching is broader than the parser', () => {
  expect(dateLikeMatches('MMR 2025-02-11')).toEqual(['2025-02-11']);
  expect(dateLikeMatches('MMR 11.02.25')).toEqual(['11.02.25']);
  expect(dateLikeMatches('MMR Priorix 11 Feb 2025')).toEqual(['2025']);
  expect(dateLikeMatches('Name: Leo Marchetti  ID: T0000001A')).toEqual([]);
  expect(writtenDates('MMR 11.02.25')).toEqual([]);
});
