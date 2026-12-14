
export type ToolCall = { name: string; input: Record<string, unknown> };
export type ToolResult = { name: string; ok: boolean; data: unknown };
export type Step = { n: number; text: string; calls: ToolCall[]; results: ToolResult[] };

export type Leg = {
  trainId: string;
  from: string;
  to: string;
  travelClass: string;
  boardingDate: string;
};

export type RouteOption = {
  rank: number;
  title: string;
  legs: Leg[];
  departure: string;
  arrival: string;
  totalFare: number;
  seatStatus: string;
  connectionRisk: "NONE" | "LOW" | "MEDIUM" | "HIGH";
  meetsDeadline: boolean;
  withinBudget: boolean;
  reason: string;
};

export type Answer = {
  status: "NEEDS_INFO" | "OPTIONS" | "PROPOSAL_CREATED" | "INFO_ONLY" | "NO_OPTIONS";
  problemType: string;
  message: string;
  question: string;
  options: RouteOption[];
  proposalId: string;
  deadline: string;
  budget: number;
  warnings: string[];
};

export type ChatError = { code: string; message: string; retryable: boolean };

export type HistoryItem = { role: "user" | "assistant"; content: string };

export type ProposalStatus = "PENDING" | "EXECUTING" | "APPROVED" | "FAILED" | "REJECTED" | "EXPIRED";

export type Proposal = {
  id: string;
  type: "BOOKING" | "CANCELLATION";
  status: ProposalStatus;
  summary: string;
  payload: unknown;
  result: unknown;
  error: string | null;
  expiresAt: number;
};

export type Turn = {
  id: string;
  user: string;
  steps: Step[];
  status: "running" | "done" | "error" | "stopped";
  answer?: Answer;
  tokens?: number;
  error?: ChatError;
};
