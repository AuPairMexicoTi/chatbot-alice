import { registerAs } from '@nestjs/config';

export const businessHoursConfig = registerAs('businessHours', () => ({
  start: process.env.BUSINESS_HOURS_START || '07:00',
  end: process.env.BUSINESS_HOURS_END || '22:00',
  // Dias con atencion en formato ISO: 1 = lunes ... 7 = domingo.
  days: (process.env.BUSINESS_HOURS_DAYS || '1,2,3,4,5')
    .split(',')
    .map((day) => Number.parseInt(day.trim(), 10)),
  // Festivos sin atencion: MM-DD (cada año) o YYYY-MM-DD (una sola fecha).
  holidays: (
    process.env.BUSINESS_HOURS_HOLIDAYS ||
    '01-01,05-01,09-16,12-25,2027-02-01,2027-03-15,2027-11-15'
  )
    .split(',')
    .map((date) => date.trim()),
  // Vacio = texto por defecto construido con el horario configurado.
  outOfHoursMessage: process.env.OUT_OF_HOURS_MESSAGE ?? '',
}));

export type BusinessHoursConfig = ReturnType<typeof businessHoursConfig>;
