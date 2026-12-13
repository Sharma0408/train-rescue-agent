import { z } from "zod";

export const chatRequestSchema = z.object({
  message: z.string().trim().min(1, "Message is empty").max(1000, "Message is too long (max 1000 characters)"),
  history: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().max(4000),
      })
    )
    .max(20)
    .default([]),
});