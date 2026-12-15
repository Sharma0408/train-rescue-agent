import "./instrumentation.js";
import { checkUserInput, detectInjection } from "./guardrails.js";
import "dotenv/config";
import express from "express";
import cors from "cors";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { createMcpServer } from "./mcp/server.js";
import { runAgent } from "./agent/index.js";
import { chatRequestSchema } from "./schemas/chat.js";
import { getProposal, publicProposal } from "./proposals.js";
import { approveProposal, rejectProposal } from "./approvals.js";
import { BackendError } from "./backends/RailwayBackend.js";

const app = express();
app.use(cors({ origin: process.env.FRONTEND_URL || "*" }));
app.use(express.json({ limit: "50kb" }));

app.get("/api/health", (req, res) => {
  res.json({ status: "ok", time: new Date().toISOString() });
});


app.post("/mcp", async (req, res) => {
  const server = createMcpServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  try {
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  } catch (err) {
    console.error("MCP request failed:", err);
    if (!res.headersSent) {
      res.status(500).json({ jsonrpc: "2.0", error: { code: -32603, message: "Internal server error" }, id: null });
    }
  }
});
const notAllowed = (req, res) =>
  res.status(405).json({ jsonrpc: "2.0", error: { code: -32000, message: "Method not allowed." }, id: null });
app.get("/mcp", notAllowed);
app.delete("/mcp", notAllowed);


function unwrap(output) {
  const text = output?.content?.find?.((c) => c.type === "text")?.text;
  if (typeof text !== "string") return { ok: true, data: output };
  const ok = !output.isError;
  let data = text;
  try { data = JSON.parse(text); } catch {  }
  const json = JSON.stringify(data);
  return { ok, data: json.length > 6000 ? json.slice(0, 6000) + "…" : data };
}


function friendlyError(e) {
  const msg = String(e?.message ?? "");
  if (e?.statusCode === 429 || /quota|rate.?limit|429/i.test(msg)) {
    return { code: "RATE_LIMITED", message: "The AI service is busy right now (free-tier limit). Please wait a minute and retry.", retryable: true };
  }
  if (e?.name === "TimeoutError" || /timeout/i.test(msg)) {
    return { code: "TIMEOUT", message: "The agent took too long and was stopped. Please retry.", retryable: true };
  }
  if (e?.statusCode === 401 || e?.statusCode === 403 || /api key/i.test(msg)) {
    return { code: "AUTH", message: "The AI service rejected the server's API key.", retryable: false };
  }
  if (/ECONNREFUSED|fetch failed/i.test(msg)) {
    return { code: "TOOLS_UNREACHABLE", message: "The railway tool server could not be reached. Please retry.", retryable: true };
  }
  return { code: "AGENT_ERROR", message: "The agent hit an unexpected problem. Please retry.", retryable: true };
}

app.post("/api/chat", async (req, res) => {

  const parsed = chatRequestSchema.safeParse(req.body);
  if (!parsed.success) {
    return res.status(400).json({ error: "INVALID_REQUEST", message: parsed.error.issues[0]?.message ?? "Invalid request" });
  }
  const { message, history } = parsed.data;

const g = checkUserInput(message);
if (!g.ok) {
  return res.status(400).json({ error: "PROMPT_INJECTION", message: g.message });
}
if (history.some((h) => detectInjection(h.text ?? h.content ?? ""))) {
  return res.status(400).json({ error: "PROMPT_INJECTION", message: "Your earlier messages contain text I can't act on. Please start a new request." });
}
  res.writeHead(200, {
    "Content-Type": "text/event-stream",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", 
  });
  res.flushHeaders?.();

  const send = (event, data) => {
    if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  
  const controller = new AbortController();
  let userStopped = false;
  res.on("close", () => {
    if (!res.writableEnded) {
      userStopped = true;
      controller.abort();
    }
  });
  const ping = setInterval(() => !res.writableEnded && res.write(": ping\n\n"), 10_000); 

  send("start", { ok: true });
  let n = 0;
  try {
    const { answer, steps, usage } = await runAgent({
      history,
      userMessage: message,
      abortSignal: AbortSignal.any([controller.signal, AbortSignal.timeout(180_000)]),
      onStep: (s) => {
        n += 1;
        const text = s.text && !s.text.trim().startsWith("{") ? s.text : ""; 
        send("step", {
          n,
          text,
          calls: s.toolCalls,
          results: s.toolResults.map((r) => ({ name: r.name, ...unwrap(r.output) })),
        });
      },
    });
    send("answer", { answer, steps, tokens: usage.totalTokens });
  } catch (e) {
    if (!userStopped) {
      console.error("Chat failed:", e);
      send("error", friendlyError(e));
    }
  } finally {
    clearInterval(ping);
    res.end();
  }
});


app.get("/api/proposals/:id", (req, res) => {
  const p = getProposal(req.params.id);
  if (!p) return res.status(404).json({ error: "PROPOSAL_NOT_FOUND", message: "No such proposal." });
  res.json(publicProposal(p));
});

const handleProposal = (action) => async (req, res) => {
  try {
    const p = await action(req.params.id);
    res.status(p.status === "FAILED" ? 422 : 200).json(publicProposal(p));
  } catch (e) {
    if (e instanceof BackendError) {
      return res.status(e.code === "PROPOSAL_NOT_FOUND" ? 404 : 409).json({ error: e.code, message: e.message });
    }
    console.error(e);
    res.status(500).json({ error: "INTERNAL_ERROR", message: "Unexpected error." });
  }
};
app.post("/api/proposals/:id/approve", handleProposal(approveProposal));
app.post("/api/proposals/:id/reject", handleProposal(rejectProposal));


app.use((err, req, res, next) => {
  if (err?.type === "entity.parse.failed") return res.status(400).json({ error: "BAD_JSON", message: "Request body is not valid JSON." });
  console.error(err);
  res.status(500).json({ error: "INTERNAL_ERROR", message: "Unexpected error." });
});

const PORT = process.env.PORT || 4000;
app.listen(PORT, () => console.log(`Backend running on port ${PORT}`));