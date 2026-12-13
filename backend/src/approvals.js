import { getBackend } from "./backends/index.js";
import { BackendError } from "./backends/RailwayBackend.js";
import { getProposal } from "./proposals.js";

function load(id) {
  const p = getProposal(id);
  if (!p) throw new BackendError("PROPOSAL_NOT_FOUND", `No proposal "${id}".`);
  return p;
}

function requirePending(p) {
  if (p.status !== "PENDING") {
    throw new BackendError("PROPOSAL_NOT_PENDING", `This proposal is already ${p.status.toLowerCase()}.`);
  }
}


export async function approveProposal(id) {
  const p = load(id);
  requirePending(p);
  p.status = "EXECUTING"; 
  try {
    const backend = getBackend();
    p.result =
      p.type === "BOOKING" ? await backend.bookTicket(p.payload) : await backend.cancelTicket(p.payload.pnr);
    p.status = "APPROVED";
  } catch (e) {
    p.status = "FAILED";
    if (e instanceof BackendError) {
      p.error = e.message; 
    } else {
      console.error("Approval failed:", e);
      p.error = "Something went wrong while carrying out the action.";
    }
  }
  return p;
}

export function rejectProposal(id) {
  const p = load(id);
  requirePending(p);
  p.status = "REJECTED";
  return p;
}