import "dotenv/config";
import { runAgent } from "./index.js";

const scenarios = {
  1: "My train is cancelled. My PNR is 4521098763. I must reach Mumbai by 9 AM on 15 Dec, my budget is Rs 3000 and I prefer AC.",
  2: "My PNR is 8830021745. Train 12901 is running 3 hours late and I have a connection at Kota. I need to reach Mumbai by noon on 15 Dec.",
  3: "My PNR is 6102937455. My train is cancelled. I need to reach Mumbai by 9 AM on 16 Dec, budget Rs 3500, I prefer 3A.",
};

const arg = process.argv.slice(2).join(" ");
const message = scenarios[arg] ?? (arg || scenarios[1]);
console.log("PASSENGER:", message, "\n");

let n = 0;
try {
  const { answer, steps, usage } = await runAgent({
    userMessage: message,
    onStep: (s) => {
      n++;
      if (s.text) console.log(`  [step ${n}] says: ${s.text}`);
      for (const c of s.toolCalls) console.log(`  [step ${n}] calls ${c.name} ${JSON.stringify(c.input)}`);
      for (const r of s.toolResults) console.log(`  [step ${n}] result of ${r.name}: ${JSON.stringify(r.output).slice(0, 160)}...`);
    },
  });
  console.log("\n=== ANSWER ===");
  console.log(JSON.stringify(answer, null, 2));
  console.log(`\nSteps: ${steps} | Tokens: ${usage.totalTokens}`);
} catch (err) {
  console.error("\nAGENT FAILED:", err.message);
}