
import { z } from "zod";

export const dateStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use the format YYYY-MM-DD")
  .describe("A date as YYYY-MM-DD");

export const dateTimeStr = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, "Use the format YYYY-MM-DDTHH:MM")
  .describe("Date and time as YYYY-MM-DDTHH:MM (24-hour, Indian time)");

export const pnrStr = z.string().regex(/^\d{10}$/, "A PNR is exactly 10 digits").describe("10-digit PNR");

export const trainIdStr = z.string().regex(/^\d{5}$/, "A train number is exactly 5 digits").describe("5-digit train number");

export const classCode = z.enum(["1A", "2A", "3A", "SL"]).describe("Travel class");

export const stationStr = z.string().min(2).max(40).describe("Station code (NDLS) or city name (Delhi)");

export const bookingLeg = z.object({
  trainId: trainIdStr,
  from: stationStr,
  to: stationStr,
  travelClass: classCode,
  boardingDate: dateStr.describe("Copy `boardingDate` from the search result for this train"),
});