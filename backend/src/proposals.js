import { randomUUID } from "node:crypto";

const TTL_MS = 15 * 60 * 1000; 
const proposals = new Map();   

export function createProposal(type, summary, payload) {
  const proposal = {
    id: `prop_${randomUUID().slice(0, 8)}`,
    type,                 
    status: "PENDING",
    summary,              
    payload,              
    createdAt: Date.now(),
    expiresAt: Date.now() + TTL_MS,
  };
  proposals.set(proposal.id, proposal);
  return proposal;
}

export function getProposal(id) {
  return proposals.get(id);
}

export function listProposals() {
  return [...proposals.values()];
}