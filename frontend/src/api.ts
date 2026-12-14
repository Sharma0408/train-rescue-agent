import type { Answer, ChatError, HistoryItem, Proposal, Step } from "./types";

export const API_URL: string = import.meta.env.VITE_API_URL || "http://localhost:4000";

type StreamHandlers = {
  onStep: (step: Step) => void;
  onAnswer: (answer: Answer, tokens: number) => void;
  onError: (error: ChatError) => void;
};

// Sends a message and reads the answer as a stream of events (Server-Sent Events).
// Aborting `signal` (the Stop button) closes the connection, and the server then stops the agent.
export async function streamChat(
  message: string,
  history: HistoryItem[],
  signal: AbortSignal,
  handlers: StreamHandlers
): Promise<void> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message, history }),
      signal,
    });
  } catch (e) {
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    handlers.onError({
      code: "NETWORK",
      message: "Could not reach the server. If it has been idle it may still be waking up (up to a minute). Please retry.",
      retryable: true,
    });
    return;
  }

  if (!res.ok || !res.body) {
    let msg = "The server rejected the request.";
    try {
      msg = (await res.json()).message ?? msg;
    } catch {
      /* keep the default message */
    }
    handlers.onError({ code: "REQUEST_FAILED", message: msg, retryable: res.status >= 500 });
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let finished = false;

  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    let end: number;
    while ((end = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const event = /^event: (.*)$/m.exec(block)?.[1];
      const data = /^data: (.*)$/m.exec(block)?.[1];
      if (!event || !data) continue; // keep-alive pings have neither
      const payload = JSON.parse(data);
      if (event === "step") handlers.onStep(payload as Step);
      else if (event === "answer") {
        finished = true;
        handlers.onAnswer(payload.answer as Answer, payload.tokens as number);
      } else if (event === "error") {
        finished = true;
        handlers.onError(payload as ChatError);
      }
    }
  }

  if (!finished) {
    handlers.onError({
      code: "STREAM_CLOSED",
      message: "The connection closed before the agent finished. Please retry.",
      retryable: true,
    });
  }
}

async function proposalRequest(path: string, method: "GET" | "POST"): Promise<Proposal> {
  const res = await fetch(`${API_URL}/api/proposals/${path}`, { method });
  const body = await res.json().catch(() => ({}));
  // 422 means "approved, but the railway refused it" and still carries the proposal
  if (!res.ok && res.status !== 422) throw new Error(body.message ?? "Request failed");
  return body as Proposal;
}

export const getProposal = (id: string) => proposalRequest(id, "GET");
export const approveProposal = (id: string) => proposalRequest(`${id}/approve`, "POST");
export const rejectProposal = (id: string) => proposalRequest(`${id}/reject`, "POST");
