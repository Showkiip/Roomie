function key(date: Date) {
  return `${String(date.getFullYear()).padStart(4, '0')}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

function parse(value: string) {
  const date = new Date(`${value}T12:00:00`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000-') || !Number.isFinite(date.getTime()) || key(date) !== value) throw Error('Invalid calendar date.');
  return date;
}

// Local noon keeps date-only events on the same calendar day across DST changes.
export function calendarDays(month: string): (string | null)[] {
  const date = parse(`${month}-01`);
  date.setDate(date.getDate() - (date.getDay() + 6) % 7);
  return Array.from({ length: 42 }, () => {
    const value = date.getFullYear() < 1 || date.getFullYear() > 9999 ? null : key(date);
    date.setDate(date.getDate() + 1);
    return value;
  });
}

// Six rows of seven. One wrapping row sized every cell at 1/7 of the width, and Android
// rounds each cell up to a whole pixel, so the seventh day wrapped onto a line of its own.
export function calendarWeeks(month: string): (string | null)[][] {
  const days = calendarDays(month);
  return Array.from({ length: 6 }, (_, week) => days.slice(week * 7, week * 7 + 7));
}

export function shiftCalendarMonth(value: string, offset: number) {
  const date = parse(value);
  if (!Number.isInteger(offset)) throw Error('Invalid month offset.');
  const day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + offset);
  if (date.getFullYear() < 1 || date.getFullYear() > 9999) throw Error('Month is outside the calendar range.');
  const last = new Date(date);
  last.setMonth(last.getMonth() + 1);
  last.setDate(0);
  date.setDate(Math.min(day, last.getDate()));
  return key(date);
}

export function calendarDateLabel(value: string) {
  return parse(value).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
}
