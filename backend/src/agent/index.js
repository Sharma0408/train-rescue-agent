import { ToolLoopAgent, stepCountIs, Output } from "ai";
import { google } from "@ai-sdk/google";
import { createMCPClient } from "@ai-sdk/mcp";
import { SYSTEM_PROMPT } from "./prompt.js";
import { agentAnswerSchema } from "../schemas/output.js";
import { enforceRules } from "./rules.js";

export const MAX_STEPS = 12;
const TIMEOUT_MS = 180_000; 
const mcpUrl = () => process.env.MCP_URL || `http://localhost:${process.env.PORT || 4000}/mcp`;


function critique(answer, calledTools, userMessage) {
  const hasPnr = /\b\d{10}\b/.test(userMessage);
  if (answer.status === "NEEDS_INFO" && hasPnr) {
    return "The passenger already gave a PNR. Do not ask for more information. Call get_booking with that PNR and continue.";
  }
  if (answer.status === "OPTIONS" && answer.warnings.length > 0) {
    const todo = [];
    if (!calledTools.has("search_trains_with_connection")) {
      todo.push("search one-change routes with search_trains_with_connection");
    }
    todo.push("check ALL classes of every candidate train (for example 2A, 3A, SL), not only the preferred class");
    return `Your options do not fully meet the passenger's constraints (${answer.warnings.join(" ")}). Before answering again: ${todo.join("; ")}. Then give the corrected final answer.`;
  }
  return null;
}

export async function runAgent({ history = [], userMessage, onStep, abortSignal }) {
  const signal = abortSignal ?? AbortSignal.timeout(TIMEOUT_MS);
  const mcp = await createMCPClient({ transport: { type: "http", url: mcpUrl() } });
  try {
    const tools = await mcp.tools(); 
    const called = new Set();
    let forceFirstTool = process.env.FORCE_FIRST_TOOL !== "false";

    const agent = new ToolLoopAgent({
      telemetry: { functionId: "train-rescue-agent" },
      model: google(process.env.GEMINI_MODEL || "gemini-flash-lite-latest"),
      instructions: SYSTEM_PROMPT,
      tools,
      stopWhen: stepCountIs(MAX_STEPS), 
      output: Output.object({ schema: agentAnswerSchema }), 
      prepareStep: ({ stepNumber }) => (stepNumber === 0 && forceFirstTool ? { toolChoice: "required" } : {}),
    });

    const onStepFinish = (step) => {
      for (const c of step.toolCalls) called.add(c.toolName);
      onStep?.({
        text: step.text,
        toolCalls: step.toolCalls.map((c) => ({ name: c.toolName, input: c.input })),
        toolResults: step.toolResults.map((r) => ({ name: r.toolName, output: r.output })),
      });
    };
    const run = (messages) => agent.generate({ messages, abortSignal: signal, onStepFinish });

    const base = [...history, { role: "user", content: userMessage }];

    
    let first;
    try {
      first = await run(base);
    } catch (e) {
      
      if (forceFirstTool && /tool choice|function calling|tool_config/i.test(e.message)) {
        forceFirstTool = false;
        first = await run(base);
      } else {
        throw e;
      }
    }
    let answer = enforceRules(first.output);
    let steps = first.steps.length;
    let tokens = first.totalUsage?.totalTokens ?? 0;

    
    const note = critique(answer, called, userMessage);
    if (note) {
      forceFirstTool = false;
      onStep?.({ text: `Reviewer: ${note}`, toolCalls: [], toolResults: [] });
      const second = await run([
        ...base,
        { role: "assistant", content: JSON.stringify(first.output) },
        { role: "user", content: note },
      ]);
      const improved = enforceRules(second.output);
      steps += second.steps.length;
      tokens += second.totalUsage?.totalTokens ?? 0;
      if (!(improved.status === "NEEDS_INFO" && answer.status !== "NEEDS_INFO")) answer = improved;
    }

    return { answer, steps, usage: { totalTokens: tokens } };
  } finally {
    await mcp.close();
  }
}