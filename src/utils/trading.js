export function money(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);
}

export function pnl(trade) {
  const quantity = Number(trade.quantity) || 0;
  const entry = Number(trade.entry) || 0;
  const exit = Number(trade.exit) || 0;
  const gross = (trade.direction === 'Short' ? entry - exit : exit - entry) * quantity;
  return gross - (Number(trade.charges) || 0);
}

export function grossPnl(trade) {
  const quantity = Number(trade.quantity) || 0;
  const entry = Number(trade.entry) || 0;
  const exit = Number(trade.exit) || 0;
  return (trade.direction === 'Short' ? entry - exit : exit - entry) * quantity;
}

export function indiaTime(date = new Date()) {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Kolkata',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23'
  }).format(date);
}

export function indiaDate(date = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).formatToParts(date);
  const values = Object.fromEntries(parts.filter(part => part.type !== 'literal').map(part => [part.type, part.value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function shiftDateOnly(value, days) {
  const date = new Date(`${value}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function nextTradingDate(value, holidays = []) {
  const holidaySet = new Set(holidays);
  let candidate = shiftDateOnly(value, 1);
  for (let attempts = 0; attempts < 370; attempts += 1) {
    const weekday = new Date(`${candidate}T12:00:00.000Z`).getUTCDay();
    if (weekday !== 0 && weekday !== 6 && !holidaySet.has(candidate)) return candidate;
    candidate = shiftDateOnly(candidate, 1);
  }
  return candidate;
}
