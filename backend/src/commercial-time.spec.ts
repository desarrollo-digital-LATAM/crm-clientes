import { commercialInstant, limaDay } from './commercial-time';

it.each([
  ['2030-12-31T23:59', '2031-01-01T04:59:00.000Z'],
  ['2031-01-01T00:00', '2031-01-01T05:00:00.000Z'],
  ['2031-01-01', '2031-01-01T05:00:00.000Z'],
  ['2032-02-29T10:00', '2032-02-29T15:00:00.000Z'],
  ['2032-02-29T10:00:07.123Z', '2032-02-29T10:00:07.123Z'],
])('accepts commercial time or explicit offset: %s', (value, expected) => {
  expect(commercialInstant({ value })).toEqual(new Date(expected));
});

it('rejects nonexistent dates', () => {
  expect((commercialInstant({ value: '2031-02-29T10:00' }) as Date).getTime()).toBeNaN();
});

it('keeps the last minute of February in February', () => {
  expect(limaDay(new Date('2032-03-01T04:59Z'))).toEqual({
    start: new Date('2032-02-29T05:00Z'), end: new Date('2032-03-01T05:00Z'),
  });
});
