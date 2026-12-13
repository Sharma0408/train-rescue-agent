import "dotenv/config";
import { generateText } from "ai";
import { google } from "@ai-sdk/google";

const name = process.env.GEMINI_MODEL || "gemini-flash-lite-latest";
console.log("Model:", name, "| key set:", Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY));

const start = Date.now();
try {
  const { text } = await generateText({
    model: google(name),
    prompt: "Reply with the single word: pong",
    maxRetries: 0, 
    abortSignal: AbortSignal.timeout(30000),
  });
  console.log("OK in", Date.now() - start, "ms:", text);
} catch (e) {
  console.error("FAILED after", Date.now() - start, "ms");
  console.error("status:", e.statusCode ?? "none");
  console.error("message:", e.message);
  console.error("body:", String(e.responseBody ?? "").slice(0, 300));
}