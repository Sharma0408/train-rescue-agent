import { useCallback, useEffect, useState } from "react";
import type { Proposal } from "../types";
import { approveProposal, getProposal, rejectProposal } from "../api";
import { asRecord, city, rupees, str } from "../format";

type Props = { proposalId: string };

export default function ApprovalCard({ proposalId }: Props) {
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [loadError, setLoadError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setProposal(await getProposal(proposalId));
      setLoadError("");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Could not load the proposal.");
    }
  }, [proposalId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function act(action: "approve" | "reject") {
    setBusy(true);
    try {
      setProposal(await (action === "approve" ? approveProposal(proposalId) : rejectProposal(proposalId)));
    } catch {
      await load(); // for example "already approved" in another tab: just show the real state
    } finally {
      setBusy(false);
    }
  }

  if (loadError) {
    return (
      <div className="approval error">
        <p>{loadError}</p>
        <button className="secondary" onClick={() => void load()}>Retry</button>
      </div>
    );
  }
  if (!proposal) return <div className="approval">Loading the proposal…</div>;

  const isBooking = proposal.type === "BOOKING";
  const payload = asRecord(proposal.payload);
  const legs = Array.isArray(payload.legs) ? (payload.legs as Record<string, unknown>[]) : [];
  const result = asRecord(proposal.result);

  return (
    <section className={`approval ${proposal.status.toLowerCase()}`} aria-live="polite">
      <header>
        <span className="lock" aria-hidden="true">🔒</span>
        <h3>{isBooking ? "Booking needs your approval" : "Cancellation needs your approval"}</h3>
      </header>

      {isBooking && (
        <ul className="legs">
          {legs.map((l, i) => (
            <li key={i}>
              Train {str(l.trainId)} · {city(str(l.from))} → {city(str(l.to))} · {str(l.class)} · {str(l.date)}
            </li>
          ))}
        </ul>
      )}
      <p className="summary">{proposal.summary}</p>

      {proposal.status === "PENDING" && (
        <>
          <p className="hint">Nothing has been booked or cancelled yet. The agent can only propose; you decide.</p>
          <div className="actions">
            <button className="primary" disabled={busy} onClick={() => void act("approve")}>
              {busy ? "Working…" : "Approve"}
            </button>
            <button className="secondary" disabled={busy} onClick={() => void act("reject")}>
              Reject
            </button>
          </div>
        </>
      )}
      {proposal.status === "EXECUTING" && <p className="hint">Carrying out the action…</p>}
      {proposal.status === "APPROVED" && (
        <div className="done">
          <strong>{isBooking ? "Booking confirmed" : "Cancellation done"}</strong>
          {isBooking ? (
            <p>
              PNR <code>{str(result.pnr)}</code> · status {str(result.status)}
            </p>
          ) : (
            <p>
              PNR <code>{str(result.pnr)}</code> · refund {rupees(Number(result.refundAmount) || 0)}
            </p>
          )}
        </div>
      )}
      {proposal.status === "REJECTED" && <p className="hint">You rejected this proposal. Nothing was changed.</p>}
      {proposal.status === "EXPIRED" && (
        <p className="hint">This proposal expired. Ask the agent to prepare it again.</p>
      )}
      {proposal.status === "FAILED" && (
        <p className="failure">
          The railway refused the action: {proposal.error ?? "unknown reason"}. Nothing was changed. You can ask the agent
          for another option.
        </p>
      )}
    </section>
  );
}
