export function dateOnly(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000-') &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function addDays(value, days) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function rotationMember(series, dueDate) {
  const index = Math.floor((Date.parse(dueDate) - Date.parse(series.start_date)) / 86400000 / series.interval_days);
  return series.rotation_member_ids[index % series.rotation_member_ids.length];
}
export function recurrenceDates(series, from, to, limit = 400) {
  const elapsed = Math.max(0, Math.ceil((Date.parse(from) - Date.parse(series.start_date)) / 86400000 / series.interval_days));
  const dates = [];
  for (let date = addDays(series.start_date, elapsed * series.interval_days); date <= to && dates.length < limit; date = addDays(date, series.interval_days)) dates.push(date);
  return dates;
}
