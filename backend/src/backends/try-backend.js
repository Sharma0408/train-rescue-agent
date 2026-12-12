//Test it without any AI
import { getBackend } from "./index.js";

const backend = getBackend();

console.log("=== Booking 4521098763 ===");
console.log(JSON.stringify(await backend.getBooking("4521098763"), null, 2));

console.log("\n=== Status of 12901 on 14 Dec ===");
console.log(await backend.getTrainStatus("12901", "2026-12-14"));

console.log("\n=== Direct trains Delhi -> Mumbai, 14 Dec ===");
const direct = await backend.searchTrains({ from: "Delhi", to: "Mumbai", date: "2026-12-14" });
for (const t of direct) {
  const cls = t.classes.map((c) => `${c.class} Rs${c.fare} ${c.availability.status}`).join(" | ");
  console.log(`${t.trainId} ${t.trainName}: arrives ${t.expectedArrival}, ${cls}`);
}

console.log("\n=== One-change routes Delhi -> Mumbai, 14 Dec ===");
const routes = await backend.searchWithConnections({ from: "Delhi", to: "Mumbai", date: "2026-12-14" });
for (const r of routes) {
  const ids = r.legs.map((l) => l.trainId).join(" + ");
  console.log(`${ids} via ${r.connection.station}: wait ${r.connection.bufferMinutes} min (${r.connection.risk}), arrives ${r.expectedArrival}`);
}