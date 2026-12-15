import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { getBackend } from "../backends/index.js";
import { BackendError } from "../backends/RailwayBackend.js";
import { createProposal } from "../proposals.js";
import {
  dateStr, dateTimeStr, pnrStr, trainIdStr, classCode, stationStr, bookingLeg,
} from "../schemas/index.js";
import { sanitizeToolText } from "../guardrails.js";

const ok = (data) => {
  const { value, flagged } = sanitizeToolText(data);
  if (flagged) console.warn("Injection-like text in tool result");
  return { content: [{ type: "text", text: JSON.stringify(value) }] };
};

const fail = (err) => {
  const known = err instanceof BackendError;
  if (!known) console.error("Tool crashed:", err);
  return {
    isError: true, 
    content: [{
      type: "text",
      text: JSON.stringify({
        error: known ? err.code : "INTERNAL_ERROR",
        message: known ? err.message : "Unexpected error while running this tool.",
      }),
    }],
  };
};


const run = (fn) => async (args) => {
  try { return ok(await fn(args)); } catch (e) { return fail(e); }
};

const READ_ONLY = { readOnlyHint: true };

export function createMcpServer() {
  const backend = getBackend();
  const server = new McpServer({ name: "railway-tools", version: "1.0.0" });

  server.registerTool("get_booking", {
    title: "Get booking",
    description:
      "Look up a booking by its 10-digit PNR. Returns passenger, booking status, and every leg with the LIVE status " +
      "of its train (ON_TIME, DELAYED with delayMinutes, or CANCELLED) and expected departure/arrival times. " +
      "Use this first when the passenger gives a PNR.",
    inputSchema: { pnr: pnrStr },
    annotations: READ_ONLY,
  }, run(({ pnr }) => backend.getBooking(pnr)));

  server.registerTool("get_train_status", {
    title: "Get train status",
    description:
      "Live status of one train for one run date: ON_TIME, DELAYED (with delayMinutes) or CANCELLED, with the reason. " +
      "runDate is the date the train leaves its FIRST station.",
    inputSchema: { trainId: trainIdStr, runDate: dateStr },
    annotations: READ_ONLY,
  }, run(({ trainId, runDate }) => backend.getTrainStatus(trainId, runDate)));

  server.registerTool("search_trains", {
    title: "Search direct trains",
    description:
      "Find direct trains between two stations. `date` is the date the passenger leaves the `from` station. " +
      "Cancelled trains are excluded. Results are sorted by expected arrival and include delays, fares per class, " +
      "and seat availability per class. Use departAfter / arriveBy to filter by time.",
    inputSchema: {
      from: stationStr,
      to: stationStr,
      date: dateStr,
      departAfter: dateTimeStr.optional(),
      arriveBy: dateTimeStr.optional().describe("Only return trains expected to arrive by this time"),
    },
    annotations: READ_ONLY,
  }, run((args) => backend.searchTrains(args)));

  server.registerTool("search_trains_with_connection", {
    title: "Search routes with one change",
    description:
      "Find routes that need ONE change of train. Each route has two legs plus the connection: the station, " +
      "bufferMinutes between arrival and the next departure, and a risk level (LOW, MEDIUM, HIGH, MISSED). " +
      "Delays are already included. Never recommend a route whose risk is HIGH or MISSED without warning the passenger.",
    inputSchema: {
      from: stationStr,
      to: stationStr,
      date: dateStr,
      maxLayoverMinutes: z.number().int().min(10).max(1440).optional(),
    },
    annotations: READ_ONLY,
  }, run((args) => backend.searchWithConnections(args)));

  server.registerTool("check_availability", {
    title: "Check seat availability",
    description:
      "Re-check seats for one train and class. Statuses: AVAILABLE (with seats), RAC, WL (waitlist, with position), FULL. " +
      "`runDate` must be copied from the search result (the `runDate` field).",
    inputSchema: { trainId: trainIdStr, travelClass: classCode, runDate: dateStr },
    annotations: READ_ONLY,
  }, run(({ trainId, travelClass, runDate }) =>
    backend.checkAvailability({ trainId, cls: travelClass, date: runDate })));

  server.registerTool("check_connection_risk", {
    title: "Check connection risk",
    description:
      "Given the arrival time of the first train and the departure time of the next, returns the gap in minutes and " +
      "a risk level: MISSED (negative gap), HIGH (<20 min), MEDIUM (<45 min), LOW (45+ min).",
    inputSchema: { arrival: dateTimeStr, departure: dateTimeStr },
    annotations: READ_ONLY,
  }, run(({ arrival, departure }) => backend.checkConnectionRisk(arrival, departure)));

  server.registerTool("propose_booking", {
    title: "Propose a booking",
    description:
      "Propose a booking for the passenger to approve. This does NOT book anything: it validates the legs, " +
      "calculates the fare, and saves a pending proposal that the passenger must approve in the app. " +
      "After calling it, tell the passenger to review the proposal. Copy trainId and boardingDate from search results.",
    inputSchema: {
      passenger: z.string().min(2).max(60).describe("Passenger name"),
      legs: z.array(bookingLeg).min(1).max(2),
    },
  }, run(async ({ passenger, legs }) => {
    const request = {
      passenger,
      legs: legs.map((l) => ({ trainId: l.trainId, from: l.from, to: l.to, class: l.travelClass, date: l.boardingDate })),
    };
    const preview = await backend.previewBooking(request);
    const summary =
      preview.legs.map((l) => `${l.trainId} ${l.trainName} ${l.from}->${l.to}, ${l.class}, Rs ${l.fare} (${l.seatStatus})`).join(" + ") +
      ` | Total Rs ${preview.totalFare}`;
    const proposal = createProposal("BOOKING", summary, request);
    return {
      proposalId: proposal.id,
      status: "PENDING_USER_APPROVAL",
      summary,
      preview,
      note: "NOTHING has been booked yet. Ask the passenger to review and approve this proposal in the app.",
    };
  }));

  server.registerTool("propose_cancellation", {
    title: "Propose a cancellation",
    description:
      "Propose cancelling a booking and refunding it. This does NOT cancel anything: it calculates the refund and saves " +
      "a pending proposal that the passenger must approve in the app.",
    inputSchema: { pnr: pnrStr },
  }, run(async ({ pnr }) => {
    const preview = await backend.previewCancellation(pnr);
    const summary = `Cancel PNR ${pnr}: refund Rs ${preview.refundAmount} (${preview.refundRule})`;
    const proposal = createProposal("CANCELLATION", summary, { pnr });
    return {
      proposalId: proposal.id,
      status: "PENDING_USER_APPROVAL",
      summary,
      preview,
      note: "NOTHING has been cancelled yet. Ask the passenger to review and approve this proposal in the app.",
    };
  }));

  return server;
}