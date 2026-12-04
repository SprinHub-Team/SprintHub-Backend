import { z } from 'zod';

export const dateRangeSchema = z.object({
  startDate: z.union([z.iso.date(), z.iso.datetime({ offset: true })], { error: 'Ingresa una fecha de inicio válida' })
    .transform(value => new Date(value.length === 10 ? value + 'T00:00:00-05:00' : value)),
  endDate: z.union([z.iso.date(), z.iso.datetime({ offset: true })], { error: 'Ingresa una fecha de fin válida' })
    .transform(value => new Date(value.length === 10 ? value + 'T23:59:59.999-05:00' : value)),
});

export function datesInOrder(range: { startDate: Date; endDate: Date }): boolean {
  return range.startDate < range.endDate;
}
