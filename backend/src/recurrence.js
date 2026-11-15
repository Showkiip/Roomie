export function dateOnly(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000-') &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
export function addDays(value, days) {
  const date = new Date(`${value}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
export function periodIndex(series, dueDate) {
  return series.interval_months
    ? (Number(dueDate.slice(0,4))-Number(series.start_date.slice(0,4)))*12 + Number(dueDate.slice(5,7))-Number(series.start_date.slice(5,7))
    : Math.floor((Date.parse(dueDate) - Date.parse(series.start_date)) / 86400000 / series.interval_days);
}
export function rotationMember(series, dueDate) {
  const index = periodIndex(series,dueDate) + (series.rotation_offset ?? 0);
  return series.rotation_member_ids[((index % series.rotation_member_ids.length)+series.rotation_member_ids.length)%series.rotation_member_ids.length];
}
export function occurrenceDate(series,index) {
  if(!series.interval_months)return addDays(series.start_date,index*series.interval_days);
  const start=new Date(`${series.start_date}T12:00:00Z`);
  const year=start.getUTCFullYear();const month=start.getUTCMonth()+index;
  const last=new Date(Date.UTC(year,month+1,0)).getUTCDate();
  return new Date(Date.UTC(year,month,Math.min(start.getUTCDate(),last),12)).toISOString().slice(0,10);
}
export function assignedMembers(series,dueDate) {
  return series.assignment_mode==='together' ? [...series.rotation_member_ids] : series.assignment_mode==='fixed' ? series.rotation_member_ids.slice(0,1) : [rotationMember(series,dueDate)];
}
export function recurrenceDates(series, from, to, limit = 400) {
  const fromTime = Date.parse(from), toTime = Date.parse(to);
  let index = series.interval_months
    ? Math.max(0,(Number(from.slice(0,4))-Number(series.start_date.slice(0,4)))*12 + Number(from.slice(5,7))-Number(series.start_date.slice(5,7)))
    : Math.max(0,Math.ceil((Date.parse(from)-Date.parse(series.start_date))/86400000/series.interval_days));
  const dates = [];
  while(dates.length<limit){
    const date=occurrenceDate(series,index++);
    if(Date.parse(date)>toTime)break;
    if(Date.parse(date)>=fromTime)dates.push(date);
  }
  return dates;
}
