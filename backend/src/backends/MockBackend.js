import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { RailwayBackend, BackendError } from "./RailwayBackend.js";
import {
  addDays, toMinutes, formatMinutes, parseDateTime, connectionRisk,
} from "./helpers.js";

// read JSON files 
const dataDir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");
const load = (file) => JSON.parse(fs.readFileSync(path.join(dataDir, file), "utf-8"));

export class MockBackend extends RailwayBackend {
  constructor() {
    super();
    this.stations = load("stations.json");
    this.trains = load("trains.json");
    this.statuses = load("trainStatus.json");
    this.availability = load("availability.json");
    this.bookings = load("bookings.json"); 
  }

  
  resolveStation(input) {
    const q = String(input).trim().toLowerCase();
    const s = this.stations.find(
      (s) => s.code.toLowerCase() === q || s.name.toLowerCase() === q || s.city.toLowerCase() === q
    );
    if (!s) {
      const known = this.stations.map((s) => `${s.code} (${s.city})`).join(", ");
      throw new BackendError("UNKNOWN_STATION", `Unknown station "${input}". Known stations: ${known}.`);
    }
    return s.code;
  }

  getTrain(trainId) {
    const train = this.trains.find((t) => t.id === String(trainId));
    if (!train) throw new BackendError("UNKNOWN_TRAIN", `Unknown train "${trainId}".`);
    return train;
  }

  
  segment(train, from, to) {
    const i = train.stops.findIndex((s) => s.station === from);
    const j = train.stops.findIndex((s) => s.station === to);
    if (i === -1 || j === -1 || i >= j) return null;
    return { fromStop: train.stops[i], toStop: train.stops[j] };
  }

  statusFor(trainId, runDate) {
    const s = this.statuses.find((x) => x.trainId === trainId && x.date === runDate);
    return s ?? { trainId, date: runDate, status: "ON_TIME", delayMinutes: 0, reason: null };
  }

 
  buildOption(train, seg, runDate) {
    const st = this.statusFor(train.id, runDate);
    const dep = toMinutes(runDate, seg.fromStop.day, seg.fromStop.dep);
    const arr = toMinutes(runDate, seg.toStop.day, seg.toStop.arr);
    const km = seg.toStop.km - seg.fromStop.km;
    return {
      trainId: train.id,
      trainName: train.name,
      from: seg.fromStop.station,
      to: seg.toStop.station,
      runDate,
      boardingDate: formatMinutes(dep).slice(0, 10),
      status: st.status,
      delayMinutes: st.delayMinutes,
      disruptionReason: st.reason,
      scheduledDeparture: formatMinutes(dep),
      scheduledArrival: formatMinutes(arr),
      expectedDeparture: formatMinutes(dep + st.delayMinutes), 
      expectedArrival: formatMinutes(arr + st.delayMinutes),
      durationMinutes: arr - dep,
      classes: Object.entries(train.classes).map(([cls, ratePerKm]) => ({
        class: cls,
        fare: Math.round(ratePerKm * km),
        availability: this.availability[runDate]?.[train.id]?.[cls] ?? { status: "UNKNOWN" },
      })),
    };
  }

  
  planLegs(legs) {
    return legs.map((leg) => {
      const train = this.getTrain(leg.trainId);
      const from = this.resolveStation(leg.from);
      const to = this.resolveStation(leg.to);
      const seg = this.segment(train, from, to);
      if (!seg) throw new BackendError("INVALID_ROUTE", `Train ${train.id} does not run from ${from} to ${to}.`);
      if (!train.classes[leg.class]) throw new BackendError("UNKNOWN_CLASS", `Train ${train.id} has no class ${leg.class}.`);
      const runDate = addDays(leg.date, -seg.fromStop.day);
      if (this.statusFor(train.id, runDate).status === "CANCELLED") {
        throw new BackendError("TRAIN_CANCELLED", `Train ${train.id} is cancelled on ${runDate}.`);
      }
      const avail = this.availability[runDate]?.[train.id]?.[leg.class];
      if (!avail || avail.status === "FULL") {
        throw new BackendError("NO_SEATS", `No seats in ${leg.class} on train ${train.id} for ${leg.date}.`);
      }
      const seatStatus = avail.status === "AVAILABLE" ? "CNF" : `${avail.status}/${avail.position}`;
      const fare = Math.round(train.classes[leg.class] * (seg.toStop.km - seg.fromStop.km));
      return {
        leg: { trainId: train.id, trainName: train.name, from, to, class: leg.class, fare, seatStatus, date: leg.date },
        runDate,
        avail,
      };
    });
  }

 

  async getBooking(pnr) {
    const booking = this.bookings.find((b) => b.pnr === String(pnr));
    if (!booking) throw new BackendError("BOOKING_NOT_FOUND", `No booking found for PNR ${pnr}.`);
    
    const legs = booking.legs.map((leg) => {
      const train = this.getTrain(leg.trainId);
      const seg = this.segment(train, leg.from, leg.to);
      const o = this.buildOption(train, seg, addDays(booking.date, -seg.fromStop.day));
      return {
        ...leg,
        trainName: o.trainName,
        trainStatus: o.status,
        delayMinutes: o.delayMinutes,
        disruptionReason: o.disruptionReason,
        expectedDeparture: o.expectedDeparture,
        expectedArrival: o.expectedArrival,
      };
    });
    return { ...booking, legs };
  }

  async getTrainStatus(trainId, date) {
    const train = this.getTrain(trainId);
    return { trainName: train.name, ...this.statusFor(train.id, date) };
  }

 
  async searchTrains({ from, to, date, departAfter, arriveBy }) {
    const f = this.resolveStation(from);
    const t = this.resolveStation(to);
    const options = [];
    for (const train of this.trains) {
      const seg = this.segment(train, f, t);
      if (!seg) continue;
      const opt = this.buildOption(train, seg, addDays(date, -seg.fromStop.day));
      if (opt.status === "CANCELLED") continue; 
      if (departAfter && parseDateTime(opt.expectedDeparture) < parseDateTime(departAfter)) continue;
      if (arriveBy && parseDateTime(opt.expectedArrival) > parseDateTime(arriveBy)) continue;
      options.push(opt);
    }
    return options.sort((a, b) => parseDateTime(a.expectedArrival) - parseDateTime(b.expectedArrival));
  }

  
  async searchWithConnections({ from, to, date, maxLayoverMinutes = 720 }) {
    const f = this.resolveStation(from);
    const t = this.resolveStation(to);
    const routes = [];

    for (const A of this.trains) {
      if (this.segment(A, f, t)) continue; 
      for (const station of this.stations) {
        const via = station.code;
        if (via === f || via === t) continue;
        const segA = this.segment(A, f, via);
        if (!segA) continue;
        const optA = this.buildOption(A, segA, addDays(date, -segA.fromStop.day));
        if (optA.status === "CANCELLED") continue;

        for (const B of this.trains) {
          if (B.id === A.id) continue;
          const segB = this.segment(B, via, t);
          if (!segB) continue;

         
          const arrivalDate = optA.expectedArrival.slice(0, 10);
          for (const depDate of [arrivalDate, addDays(arrivalDate, 1)]) {
            const optB = this.buildOption(B, segB, addDays(depDate, -segB.fromStop.day));
            const wait = parseDateTime(optB.expectedDeparture) - parseDateTime(optA.expectedArrival);
            if (wait < 0) continue; 
            if (wait <= maxLayoverMinutes && optB.status !== "CANCELLED") {
              routes.push({
                from: f,
                to: t,
                legs: [optA, optB],
                connection: { station: via, ...connectionRisk(optA.expectedArrival, optB.expectedDeparture) },
                expectedDeparture: optA.expectedDeparture,
                expectedArrival: optB.expectedArrival,
              });
            }
            break;
          }
        }
      }
    }
    return routes
      .sort((a, b) => parseDateTime(a.expectedArrival) - parseDateTime(b.expectedArrival))
      .slice(0, 10);
  }

  
  async checkAvailability({ trainId, cls, date }) {
    const train = this.getTrain(trainId);
    if (!train.classes[cls]) {
      throw new BackendError("UNKNOWN_CLASS", `Train ${train.id} has classes: ${Object.keys(train.classes).join(", ")}.`);
    }
    const availability = this.availability[date]?.[train.id]?.[cls] ?? { status: "UNKNOWN" };
    return { trainId: train.id, class: cls, date, trainStatus: this.statusFor(train.id, date).status, ...availability };
  }

  async checkConnectionRisk(arrival, departure) {
    return connectionRisk(arrival, departure);
  }

 
  async previewBooking({ passenger, legs }) {
    const planned = this.planLegs(legs);
    return {
      passenger,
      legs: planned.map((p) => p.leg),
      totalFare: planned.reduce((sum, p) => sum + p.leg.fare, 0),
    };
  }

  
  async bookTicket({ passenger, legs }) {
    const planned = this.planLegs(legs); 

    // everything is fine, take the seats and create the booking
    for (const p of planned) {
      if (p.avail.status === "AVAILABLE") {
        p.avail.seats -= 1;
        if (p.avail.seats <= 0) this.availability[p.runDate][p.leg.trainId][p.leg.class] = { status: "FULL" };
      }
    }
    const booking = {
      pnr: String(Math.floor(1e9 + Math.random() * 9e9)),
      passenger,
      date: legs[0].date,
      status: planned.every((p) => p.leg.seatStatus === "CNF") ? "CONFIRMED" : "WAITLISTED",
      refundEligible: false,
      legs: planned.map((p) => ({
        trainId: p.leg.trainId,
        from: p.leg.from,
        to: p.leg.to,
        class: p.leg.class,
        fare: p.leg.fare,
        seatStatus: p.leg.seatStatus,
      })),
    };
    this.bookings.push(booking);
    return structuredClone(booking);
  }

  
  async previewCancellation(pnr) {
    const booking = this.bookings.find((b) => b.pnr === String(pnr));
    if (!booking) throw new BackendError("BOOKING_NOT_FOUND", `No booking found for PNR ${pnr}.`);
    if (booking.status === "REFUNDED" || booking.status === "CANCELLED_BY_PASSENGER") {
      throw new BackendError("ALREADY_CANCELLED", `Booking ${pnr} is already cancelled.`);
    }
    const total = booking.legs.reduce((sum, l) => sum + l.fare, 0);
    const railwayCancelled = booking.status === "CANCELLED_BY_RAILWAY";
    return {
      pnr: booking.pnr,
      currentStatus: booking.status,
      refundAmount: railwayCancelled ? total : Math.round(total * 0.75),
      refundRule: railwayCancelled ? "Cancelled by railway: full refund" : "Passenger cancellation: 25% charge",
    };
  }

  async cancelTicket(pnr) {
    const booking = this.bookings.find((b) => b.pnr === String(pnr));
    if (!booking) throw new BackendError("BOOKING_NOT_FOUND", `No booking found for PNR ${pnr}.`);
    if (booking.status === "REFUNDED" || booking.status === "CANCELLED_BY_PASSENGER") {
      throw new BackendError("ALREADY_CANCELLED", `Booking ${pnr} is already cancelled.`);
    }
    const total = booking.legs.reduce((sum, l) => sum + l.fare, 0);
    
    const railwayCancelled = booking.status === "CANCELLED_BY_RAILWAY";
    const refundAmount = railwayCancelled ? total : Math.round(total * 0.75);
    booking.status = railwayCancelled ? "REFUNDED" : "CANCELLED_BY_PASSENGER";
    return { pnr: booking.pnr, status: booking.status, refundAmount };
  }
}

