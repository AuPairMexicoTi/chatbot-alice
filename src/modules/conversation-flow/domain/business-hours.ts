export const BUSINESS_TIME_ZONE = 'America/Mexico_City';

export interface BusinessHours {
  start: string;
  end: string;
  days: number[];
  holidays?: string[];
}

const ISO_WEEKDAYS: Record<string, number> = {
  Mon: 1,
  Tue: 2,
  Wed: 3,
  Thu: 4,
  Fri: 5,
  Sat: 6,
  Sun: 7,
};

const toMinutes = (time: string): number => {
  const [hours, minutes] = time.split(':').map(Number);
  return hours * 60 + minutes;
};

// El inicio esta incluido y el fin excluido: con 07:00-22:00, las 22:00 ya
// es fuera de horario. Si el fin es menor que el inicio, el turno cruza la
// medianoche y la parte de la madrugada pertenece al dia en que empezo.
export const isWithinBusinessHours = (
  now: Date,
  hours: BusinessHours,
): boolean => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: BUSINESS_TIME_ZONE,
    weekday: 'short',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string =>
    parts.find((candidate) => candidate.type === type)?.value ?? '';

  const day = ISO_WEEKDAYS[part('weekday')];
  const today = `${part('year')}-${part('month')}-${part('day')}`;
  const yesterday = new Date(Date.parse(today) - 86_400_000)
    .toISOString()
    .slice(0, 10);
  const isServiceDay = (weekday: number, date: string): boolean =>
    hours.days.includes(weekday) &&
    !hours.holidays?.some((holiday) => [date, date.slice(5)].includes(holiday));
  const current = Number(part('hour')) * 60 + Number(part('minute'));
  const start = toMinutes(hours.start);
  const end = toMinutes(hours.end);

  if (start <= end)
    return isServiceDay(day, today) && current >= start && current < end;

  const previousDay = day === 1 ? 7 : day - 1;
  return (
    (isServiceDay(day, today) && current >= start) ||
    (isServiceDay(previousDay, yesterday) && current < end)
  );
};
