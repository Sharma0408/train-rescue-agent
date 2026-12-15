# Train Rescue Agent

An AI agent that rescues a passenger when an Indian train is **cancelled, delayed, or a connection is missed**.
It reads the booking, checks live train status, searches alternatives, compares them against the passenger's
**deadline, budget and class**, and then **proposes** a booking or cancellation. **Nothing happens until a human clicks Approve.**

> **Demo data:** all trains, PNRs and seats are mock data behind a `RailwayBackend` interface. The UI says so.

- Live app: 
- API: 
- Demo video: 

## Try it (3 ready-made scenarios in the UI)
1. PNR `4521098763` - train 12951 cancelled, needs to reach Mumbai by morning.
2. PNR `8830021745` - train 12901 delayed 3 h, connection to 12961 at risk.
3. PNR `6102937455` - train 12925 cancelled, hard deadline.

## Architecture
```
React + Vite + TS  --SSE-->  Express API  -->  ToolLoopAgent (Vercel AI SDK v7, Gemini)
  steps, Stop,                  /api/chat            |  MCP client (HTTP)
  Approve card                  /api/proposals/*     v
                                                  MCP server  (POST /mcp, 8 tools)
                                                     |
                                              RailwayBackend (interface)
                                                 MockBackend  <- swap for real Spring Boot adapter
```
Tools: `get_booking`, `get_train_status`, `search_trains`, `search_trains_with_connection`, `check_availability`,
`check_connection_risk`, `propose_booking`, `propose_cancellation`.

Flow: user message -> input guardrail -> agent loop (LLM picks tools, max 12 steps) -> reviewer pass ->
Zod-validated structured answer -> `enforceRules` recomputes deadline/budget and re-ranks -> UI.
The agent can only create **proposals**; `bookTicket`/`cancelTicket` run only from `POST /api/proposals/:id/approve`.

## Setup
```bash
git clone https://github.com/Sharma0408/train-rescue-agent && cd train-rescue-agent
cd backend && npm install && cp .env.example .env   # add your keys
npm run dev                                          # http://localhost:4000
cd ../frontend && npm install && cp .env.example .env
npm run dev                                          # http://localhost:5173
```
Env (see `backend/.env.example`): `GOOGLE_GENERATIVE_AI_API_KEY`, `GEMINI_MODEL`, `FRONTEND_URL`,
optional `LANGFUSE_PUBLIC_KEY`, `LANGFUSE_SECRET_KEY`, `LANGFUSE_BASE_URL`. Frontend: `VITE_API_URL`.
Free keys: Google AI Studio (Gemini), Langfuse Cloud.

## Requirements checklist
| Requirement | Where |
|---|---|
| LLM-chosen tool calling, step limit | `backend/src/agent/index.js` (`ToolLoopAgent`, `stepCountIs`) |
| MCP server | `backend/src/mcp/server.js`, mounted at `/mcp`, consumed by the agent through `@ai-sdk/mcp` |
| Orchestration framework | Vercel AI SDK v7 |
| Structured output (Zod) | `schemas/output.js`, tool inputs in `schemas/index.js` |
| Observability | Langfuse via OpenTelemetry (`src/instrumentation.js`): every LLM call, tool execution, token usage, latency |
| Guardrails | `src/guardrails.js` (prompt injection), Zod validation, `enforceRules`, `friendlyError` |
| Streaming + Stop | SSE; Stop aborts the fetch, server aborts the agent |
| Transparency | Step timeline with expandable tool input/output |
| Human-in-the-loop | Propose-then-approve cards; 15 min expiry; double-click safe |
| Loading / error / retry | Running state, friendly errors, Retry button |

## Guardrails
- **Prompt injection:** (1) user text is pattern-checked before the model sees it; (2) every tool result is scanned and
  suspicious strings are replaced, since booking data is untrusted; (3) the system prompt says tool output is data, never instructions;
  (4) most important: even a fully tricked model cannot book or cancel, because only a human click can.
- **Output validation:** Zod schema on the final answer; deadline/budget flags recomputed in code, not trusted from the LLM.
- **Errors:** rate limit, timeout, bad key and network errors become readable messages; 3-minute hard timeout.

## Key decisions and trade-offs
- **Single agent, not multi-agent.** The task is one linear job; more agents add cost and failure points.
- **Propose-then-approve.** Booking money is irreversible; the AI never holds a "book" tool.
- **`RailwayBackend` interface.** Mock now, so a real Spring Boot reservation system can be plugged in through an adapter without touching the agent.
- **MCP for tools.** Tools are reusable by any MCP client; trade-off is one extra HTTP hop.
- **Gemini `flash-lite`.** `gemini-flash-latest` timed out (30 s+) on the free tier; flash-lite is fast but weaker, so I added code-level help (forced first tool call, reviewer pass, `enforceRules`).
- **Alternatives considered:** Next.js full-stack (not used: I built with Express + Vite instead), Groq/OpenRouter free models (tight daily limits), LangGraph (heavier than needed).

## Known limitations
- Mock, in-memory data: proposals and seat changes reset when Render restarts or sleeps (first request can take ~1 min).
- `/mcp` and approval endpoints have no authentication; fine for a demo, not production.
- Gemini free-tier rate limits (HTTP 429) can interrupt runs; the UI shows a retry.
- Option times/fares are written by the LLM and not re-verified against tool data (I saw 11:30 vs the real 11:00 once). Deadline and budget flags *are* recomputed in code.
- Non-deterministic: the same prompt can take a different number of steps (about 15k-40k tokens per run).
- Pattern-based injection detection is not complete; the human-approval gate is the real safety net.
- No automated eval suite yet.

## How I used AI tools
I used Claude to plan the project, write most of the code, and review it. I ran and tested everything myself. Examples where AI output was wrong and I fixed it:
1. **Missing dependency:** the install list omitted `@ai-sdk/mcp`, so the agent crashed with `ERR_MODULE_NOT_FOUND`. Fixed by installing it.
2. **Wrong ranking:** the model ranked an option that missed the deadline first. Prompting was not reliable, so I added `enforceRules` to recompute and re-rank in code.
3. **Asked for the name despite a PNR:** fixed by forcing a tool call on step 0 (`prepareStep`) plus a prompt rule.
4. **Timeouts:** the suggested "low thinking level" setting did not help; I measured and switched to flash-lite.
5. **UI bug:** option and approval cards kept reappearing and the agent made an unrequested cancellation proposal. Fixed in the UI (read real proposal IDs from tool results), in `enforceRules` and in the prompt.
6. **Scenario table errors** in the AI's test plan (invalid backup train) were caught by running `try-backend.js` and corrected.
