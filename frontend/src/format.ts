const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

const CITIES: Record<string, string> = {
  NDLS: "Delhi",
  KOTA: "Kota",
  BRC: "Vadodara",
  ST: "Surat",
  BCT: "Mumbai",
};

export function fmtDateTime(value: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
  if (!m) return value;
  return `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]}, ${m[4]}:${m[5]}`;
}

export function city(code: string): string {
  return CITIES[code] ?? code;
}

export function rupees(n: number): string {
  return `₹${n.toLocaleString("en-IN")}`;
}

export function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
}

export function str(value: unknown): string {
  return typeof value === "string" || typeof value === "number" ? String(value) : "";
}
