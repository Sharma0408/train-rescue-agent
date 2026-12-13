import "dotenv/config";
import { generateText } from "ai";
import { google } from "@ai-sdk/google";


const candidates = [
  "gemini-flash-lite-latest",
  "gemini-2.5-flash-lite",
  "gemini-2.5-flash",
  "gemini-flash-latest",
];

for (const name of candidates) {
  const start = Date.now();
  try {
    const { text } = await generateText({
      model: google(name),
      prompt: "Reply with the single word: pong",
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(25000),
    });
    console.log(`OK     ${name.padEnd(28)} ${Date.now() - start} ms  -> ${text.trim()}`);
  } catch (e) {
    const why = e.statusCode ? `status ${e.statusCode}` : e.name === "TimeoutError" || /timeout/i.test(e.message) ? "timeout" : e.message.slice(0, 80);
    console.log(`FAILED ${name.padEnd(28)} ${Date.now() - start} ms  (${why})`);
  }
}