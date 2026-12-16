import {
  defaultOutOfHoursMessage,
  isWithinBusinessHours,
} from './business-hours';

// Ciudad de Mexico es UTC-6 todo el año; 2026-12-16 es miercoles.
const mexico = (dateTime: string): Date => new Date(`${dateTime}-06:00`);
const everyDay = {
  start: '07:00',
  end: '22:00',
  days: [1, 2, 3, 4, 5, 6, 7],
};

describe('business hours', () => {
  it.each([
    ['2026-12-16T06:59:00', false],
    ['2026-12-16T07:00:00', true],
    ['2026-12-16T21:59:00', true],
    ['2026-12-16T22:00:00', false],
    ['2026-12-16T00:00:00', false],
  ])('evaluates %s in Mexico City time', (dateTime, expected) => {
    expect(isWithinBusinessHours(mexico(dateTime), everyDay)).toBe(expected);
  });

  it('treats days without service as out of hours', () => {
    const weekdays = { ...everyDay, days: [1, 2, 3, 4, 5] };

    expect(isWithinBusinessHours(mexico('2026-12-19T12:00:00'), weekdays)).toBe(
      false,
    );
  });

  it.each(['2026-12-25', '12-25'])(
    'treats holiday %s as out of hours',
    (date) => {
      const hours = { ...everyDay, holidays: [date] };

      expect(isWithinBusinessHours(mexico('2026-12-25T12:00:00'), hours)).toBe(
        false,
      );
      expect(isWithinBusinessHours(mexico('2026-12-24T12:00:00'), hours)).toBe(
        true,
      );
    },
  );

  it('supports a shift that crosses midnight', () => {
    const night = { start: '22:00', end: '07:00', days: [3] };

    expect(isWithinBusinessHours(mexico('2026-12-16T23:00:00'), night)).toBe(
      true,
    );
    expect(isWithinBusinessHours(mexico('2026-12-17T06:00:00'), night)).toBe(
      true,
    );
    expect(isWithinBusinessHours(mexico('2026-12-16T12:00:00'), night)).toBe(
      false,
    );
  });

  it('builds the official message with the configured hours', () => {
    expect(defaultOutOfHoursMessage(everyDay)).toContain(
      'Lunes a viernes: 7:00 a. m. a 10:00 p. m.',
    );
  });
});
