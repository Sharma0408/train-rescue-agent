import { useEffect, useRef, useState } from "react";
import type { HistoryItem, RouteOption, Turn } from "./types";
import { streamChat } from "./api";
import { fmtDateTime, rupees } from "./format";
import StepTimeline from "./components/StepTimeline";
import OptionCard from "./components/OptionCard";
import ApprovalCard from "./components/ApprovalCard";

const SCENARIOS = [
  {
    label: "Cancelled train",
    text: "My train is cancelled. My PNR is 4521098763. I must reach Mumbai by 9 AM on 15 Dec, my budget is Rs 3000 and I prefer AC.",
  },
  {
    label: "Delay and missed connection",
    text: "My PNR is 8830021745. Train 12901 is running 3 hours late and I have a connection at Kota. I need to reach Mumbai by noon on 15 Dec.",
  },
  {
    label: "Preferred class is full",
    text: "My PNR is 6102937455. My train is cancelled. I need to reach Mumbai by 9 AM on 16 Dec, budget Rs 3500, I prefer 3A.",
  },
];


function buildHistory(turns: Turn[]): HistoryItem[] {
  const history: HistoryItem[] = [];
  for (const t of turns) {
    if (t.status !== "done" || !t.answer) continue;
    const a = t.answer;
    const lines = [a.message];
    if (a.question) lines.push(`Question: ${a.question}`);
    for (const o of a.options) {
      lines.push(
        `Option ${o.rank}: ${o.title}; ${o.legs
          .map((l) => `train ${l.trainId} ${l.from}-${l.to} ${l.travelClass} boarding ${l.boardingDate}`)
          .join(" + ")}; arrives ${o.arrival}; fare ${o.totalFare}; risk ${o.connectionRisk}`
      );
    }
    if (a.proposalId) lines.push(`Proposal ${a.proposalId} was created and is waiting for the passenger's approval.`);
    history.push({ role: "user", content: t.user.slice(0, 1000) });
    history.push({ role: "assistant", content: lines.join("\n").slice(0, 3500) });
  }
  return history.slice(-16);
}



function proposalIdsOf(turn: Turn): string[] {
  const ids: string[] = [];
  for (const step of turn.steps) {
    for (const r of step.results) {
      if (!r.name.startsWith("propose_") || !r.ok) continue;
      const id = (r.data as { proposalId?: unknown } | null)?.proposalId;
      if (typeof id === "string" && !ids.includes(id)) ids.push(id);
    }
  }
  const claimed = turn.answer?.proposalId;
  if (claimed && !ids.includes(claimed)) ids.push(claimed);
  return ids;
}

function findPnr(turns: Turn[]): string {
  for (let i = turns.length - 1; i >= 0; i--) {
    const m = turns[i].user.match(/\b\d{10}\b/g);
    if (m) return m[m.length - 1];
  }
  return "";
}

function chooseMessage(option: RouteOption, pnr: string): string {
  const legs = option.legs
    .map((l) => `train ${l.trainId} from ${l.from} to ${l.to} in ${l.travelClass}, boarding date ${l.boardingDate}`)
    .join("; then ");
  return `Please book option ${option.rank} (${option.title}): ${legs}.${pnr ? ` My PNR is ${pnr}.` : ""}`;
}

export default function App() {
  const [turns, setTurns] = useState<Turn[]>([]);
  const [input, setInput] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);

  const running = turns.some((t) => t.status === "running");

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [turns]);

  function patch(id: string, change: (t: Turn) => Turn) {
    setTurns((all) => all.map((t) => (t.id === id ? change(t) : t)));
  }

  async function send(text: string, retryId?: string) {
    const message = text.trim();
    if (!message || running) return;

    const at = retryId ? turns.findIndex((t) => t.id === retryId) : turns.length;
    const prior = turns.slice(0, at < 0 ? turns.length : at);
    const history = buildHistory(prior);
    const id = crypto.randomUUID();

    setTurns([...prior, { id, user: message, steps: [], status: "running" }]);
    setInput("");

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      await streamChat(message, history, controller.signal, {
        onStep: (step) => patch(id, (t) => ({ ...t, steps: [...t.steps, step] })),
        onAnswer: (answer, tokens) => patch(id, (t) => ({ ...t, status: "done", answer, tokens })),
        onError: (error) => patch(id, (t) => ({ ...t, status: "error", error })),
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") {
        patch(id, (t) => ({ ...t, status: "stopped" }));
      } else {
        patch(id, (t) => ({
          ...t,
          status: "error",
          error: { code: "UNKNOWN", message: "Something went wrong. Please retry.", retryable: true },
        }));
      }
    } finally {
      abortRef.current = null;
    }
  }

  const pnr = findPnr(turns);

  return (
    <div className="app">
      <header className="top">
        <div>
          <h1>Train Rescue Agent</h1>
          <p>An AI agent that finds a way to your destination when a train is delayed or cancelled.</p>
        </div>
        <span className="demo-badge" title="All trains, seats and bookings are made-up demo data">
          Demo data · not live railway information
        </span>
      </header>

      <main className="chat">
        {turns.length === 0 && (
          <section className="intro">
            <h2>What went wrong with your journey?</h2>
            <p>
              Describe the problem and include your PNR. The agent will check your booking, search for alternatives, compare
              them with your deadline and budget, and ask before booking anything.
            </p>
            <div className="chips">
              {SCENARIOS.map((s) => (
                <button key={s.label} className="chip" onClick={() => void send(s.text)}>
                  {s.label}
                </button>
              ))}
            </div>
            <p className="hint">Demo PNRs: 4521098763 · 8830021745 · 6102937455 · 9017738452 (waitlisted)</p>
          </section>
        )}

        {turns.map((turn, index) => {
          const isLast = index === turns.length - 1;
          const a = turn.answer;
          return (
            <div key={turn.id} className="turn">
              <div className="bubble user">{turn.user}</div>

              <StepTimeline steps={turn.steps} running={turn.status === "running"} />

              {turn.status === "stopped" && (
                <div className="notice">
                  You stopped the agent.
                  {isLast && (
                    <button className="link" onClick={() => void send(turn.user, turn.id)}>
                      Run it again
                    </button>
                  )}
                </div>
              )}

              {turn.status === "error" && turn.error && (
                <div className="notice error" role="alert">
                  <strong>{turn.error.message}</strong>
                  {isLast && turn.error.retryable && (
                    <button className="secondary" onClick={() => void send(turn.user, turn.id)}>
                      Retry
                    </button>
                  )}
                </div>
              )}

              {a && (
                <div className="answer">
                  <div className="bubble agent">{a.message}</div>
                  {a.status === "NEEDS_INFO" && a.question && <div className="bubble agent ask">{a.question}</div>}

                  {a.deadline && (
                    <p className="hint">
                      Deadline: {fmtDateTime(a.deadline)}
                      {a.budget > 0 ? ` · Budget: ${rupees(a.budget)}` : ""}
                    </p>
                  )}

                  {a.warnings.map((w) => (
                    <div key={w} className="notice warn">{w}</div>
                  ))}

                  {a.status !== "PROPOSAL_CREATED" && a.options.length > 0 && (
                    <div className="options">
                      {a.options.map((o) => (
                        <OptionCard
                          key={o.rank}
                          option={o}
                          deadline={a.deadline}
                          budget={a.budget}
                          disabled={running || !isLast}
                          onChoose={(opt) => void send(chooseMessage(opt, pnr))}
                        />
                      ))}
                    </div>
                  )}

                  {proposalIdsOf(turn).map((pid) => (
                    <ApprovalCard key={pid} proposalId={pid} />
                  ))}
                  <p className="meta">{turn.steps.filter((s) => s.calls.length).length} tool steps · {turn.tokens ?? 0} tokens</p>
                </div>
              )}
            </div>
          );
        })}
        <div ref={endRef} />
      </main>

      <form
        className="composer"
        onSubmit={(e) => {
          e.preventDefault();
          void send(input);
        }}
      >
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(input);
            }
          }}
          placeholder="Describe the problem, e.g. “My PNR is 4521098763 and my train is cancelled…”"
          maxLength={1000}
          rows={2}
          disabled={running}
          aria-label="Your message"
        />
        {running ? (
          <button type="button" className="stop" onClick={() => abortRef.current?.abort()}>
            ■ Stop
          </button>
        ) : (
          <button type="submit" className="primary" disabled={!input.trim()}>
            Send
          </button>
        )}
      </form>
    </div>
  );
}