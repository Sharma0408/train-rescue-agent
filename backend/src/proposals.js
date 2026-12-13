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
    result: null,
    error: null,
    createdAt: Date.now(),
    expiresAt: Date.now() + TTL_MS,
  };
  proposals.set(proposal.id, proposal);
  return proposal;
}

export function getProposal(id) {
  const p = proposals.get(id);
  if (p && p.status === "PENDING" && Date.now() > p.expiresAt) p.status = "EXPIRED";
  return p;
}

export function listProposals() {
  return [...proposals.values()];
}


export function publicProposal(p) {
  const { id, type, status, summary, payload, result, error, expiresAt } = p;
  return { id, type, status, summary, payload, result, error, expiresAt };
}