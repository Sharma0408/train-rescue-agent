const MIN = 60000; // milliseconds in a minute


export function addDays(dateStr, n) {
  const d = new Date(`${dateStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}


export function toMinutes(dateStr, dayOffset, hhmm) {
  const [h, m] = hhmm.split(":").map(Number);
  return Date.parse(`${dateStr}T00:00:00Z`) / MIN + dayOffset * 1440 + h * 60 + m;
}

export function formatMinutes(total) {
  return new Date(total * MIN).toISOString().slice(0, 16);
}


export function parseDateTime(dt) {
  return Date.parse(`${dt}:00Z`) / MIN;
}

// Compares arrival of train 1 with departure of train 2.
export function connectionRisk(arrival, departure) {
  const bufferMinutes = parseDateTime(departure) - parseDateTime(arrival);
  let risk;
  if (bufferMinutes < 0) risk = "MISSED";
  else if (bufferMinutes < 20) risk = "HIGH";
  else if (bufferMinutes < 45) risk = "MEDIUM";
  else risk = "LOW";
  return { bufferMinutes, risk };
}

