import { z } from "zod";

const leg = z.object({
  trainId: z.string(),
  from: z.string().describe("Station code, e.g. NDLS"),
  to: z.string().describe("Station code, e.g. BCT"),
  travelClass: z.string(),
  boardingDate: z.string().describe("YYYY-MM-DD, copied from search results"),
});

export const optionSchema = z.object({
  rank: z.number().int(),
  title: z.string().describe("Short label, e.g. 'Direct on 12925 in 2A'"),
  legs: z.array(leg),
  departure: z.string().describe("YYYY-MM-DDTHH:MM expected departure"),
  arrival: z.string().describe("YYYY-MM-DDTHH:MM expected arrival, including delays"),
  totalFare: z.number(),
  seatStatus: z.string().describe("CNF, RAC/8, WL/5 and so on"),
  connectionRisk: z.enum(["NONE", "LOW", "MEDIUM", "HIGH"]),
  meetsDeadline: z.boolean(),
  withinBudget: z.boolean(),
  reason: z.string().describe("One or two sentences: why this option"),
});

export const agentAnswerSchema = z.object({
  status: z.enum(["NEEDS_INFO", "OPTIONS", "PROPOSAL_CREATED", "INFO_ONLY", "NO_OPTIONS"]),
    deadline: z.string().describe("The passenger's arrival deadline as YYYY-MM-DDTHH:MM, or an empty string if none was given"),
  budget: z.number().describe("The passenger's budget in rupees, or 0 if none was given"),
  problemType: z.enum([
    "DELAY", "CANCELLATION", "MISSED_CONNECTION", "BOOKING_ISSUE", "ALTERNATIVE_REQUEST", "UNKNOWN",
  ]),
  message: z.string().describe("The reply shown to the passenger, plain and short"),
  question: z.string().describe("Only when status is NEEDS_INFO, else empty string"),
  options: z.array(optionSchema).max(3),
  proposalId: z.string().describe("Only when status is PROPOSAL_CREATED, else empty string"),
});