export const NSE_2026_HOLIDAYS = new Set(['2026-01-15','2026-01-26','2026-03-03','2026-03-26','2026-03-31','2026-04-03','2026-04-14','2026-05-01','2026-05-28','2026-06-26','2026-09-14','2026-10-02','2026-10-20','2026-11-10','2026-11-24','2026-12-25']);

export function isNseHoliday(date, entries = []) {
  const manual = Array.isArray(entries)
    ? entries.find(item => item?.date === date && item?.isHoliday)
    : entries instanceof Set && entries.has(date) ? { note: 'Special trading holiday' } : null;
  if (String(date).startsWith('2026-')) {
    return NSE_2026_HOLIDAYS.has(date) || Boolean(manual && /special|emergency|unscheduled|exchange notice/i.test(String(manual.note || '')));
  }
  return Boolean(manual);
}

export function validNseHolidayEntries(entries = []) {
  return entries.filter(item => item?.isHoliday && isNseHoliday(item.date, entries));
}
