import type { Step, ToolCall, ToolResult } from "../types";
import { str } from "../format";


function describe(call: ToolCall): string {
  const i = call.input;
  switch (call.name) {
    case "get_booking":
      return `Looking up booking ${str(i.pnr)}`;
    case "get_train_status":
      return `Checking live status of train ${str(i.trainId)}`;
    case "search_trains":
      return `Searching direct trains ${str(i.from)} → ${str(i.to)} on ${str(i.date)}`;
    case "search_trains_with_connection":
      return `Searching one-change routes ${str(i.from)} → ${str(i.to)} on ${str(i.date)}`;
    case "check_availability":
      return `Checking ${str(i.travelClass)} seats on train ${str(i.trainId)}`;
    case "check_connection_risk":
      return `Checking the gap between trains (${str(i.arrival).slice(11)} → ${str(i.departure).slice(11)})`;
    case "propose_booking":
      return "Preparing a booking proposal for your approval";
    case "propose_cancellation":
      return "Preparing a cancellation proposal for your approval";
    default:
      return call.name;
  }
}

function pairResults(step: Step): (ToolResult | undefined)[] {
  const used = new Set<number>();
  return step.calls.map((call) => {
    const j = step.results.findIndex((r, idx) => !used.has(idx) && r.name === call.name);
    if (j === -1) return undefined;
    used.add(j);
    return step.results[j];
  });
}

function pretty(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value, null, 2);
}

type Props = { steps: Step[]; running: boolean };

export default function StepTimeline({ steps, running }: Props) {
  const visible = steps.filter((s) => s.calls.length > 0 || s.text);
  if (visible.length === 0 && !running) return null;

  return (
    <div className="timeline" aria-label="Agent activity">
      <div className="timeline-title">Agent activity</div>
      {visible.length === 0 && running && (
        <div className="hint">
          Waiting for the agent… the first request after a pause can take up to a minute while the free server wakes up.
        </div>
      )}
      <ol>
        {visible.map((step) => {
          const results = pairResults(step);
          return (
            <li key={step.n}>
              {step.text && <div className="note">{step.text}</div>}
              {step.calls.map((call, idx) => {
                const result = results[idx];
                const state = !result ? "pending" : result.ok ? "ok" : "fail";
                return (
                  <details key={idx} className={`call ${state}`}>
                    <summary>
                      <span className="dot" aria-hidden="true" />
                      <span>{describe(call)}</span>
                      <code>{call.name}</code>
                      {state === "fail" && <span className="tag fail">failed</span>}
                    </summary>
                    <div className="detail">
                      <div className="label">Input</div>
                      <pre>{pretty(call.input)}</pre>
                      {result && (
                        <>
                          <div className="label">Result</div>
                          <pre>{pretty(result.data)}</pre>
                        </>
                      )}
                    </div>
                  </details>
                );
              })}
            </li>
          );
        })}
      </ol>
      {running && visible.length > 0 && (
        <div className="working">
          <span className="spinner" aria-hidden="true" /> Working…
        </div>
      )}
    </div>
  );
}
