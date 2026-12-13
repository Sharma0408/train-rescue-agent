import { ToolLoopAgent, stepCountIs, Output } from "ai";
import { google } from "@ai-sdk/google";
import { createMCPClient } from "@ai-sdk/mcp";
import { SYSTEM_PROMPT } from "./prompt.js";
import { agentAnswerSchema } from "../schemas/output.js";

export const MAX_STEPS = 10;

const mcpUrl = () => process.env.MCP_URL || `http://localhost:${process.env.PORT || 4000}/mcp`;


export async function runAgent({ history = [], userMessage, onStep, abortSignal }) {
  const mcp = await createMCPClient({ transport: { type: "http", url: mcpUrl() } });
  try {
    const tools = await mcp.tools(); 
    const agent = new ToolLoopAgent({
      model: google(process.env.GEMINI_MODEL || "gemini-flash-latest"),
      instructions: SYSTEM_PROMPT,
      tools,
      stopWhen: stepCountIs(MAX_STEPS),               
      output: Output.object({ schema: agentAnswerSchema }),
    });

    const result = await agent.generate({
      messages: [...history, { role: "user", content: userMessage }],
      abortSignal: abortSignal ?? AbortSignal.timeout(90_000), 
      onStepFinish: (step) => {
        onStep?.({
          text: step.text,
          toolCalls: step.toolCalls.map((c) => ({ name: c.toolName, input: c.input })),
          toolResults: step.toolResults.map((r) => ({ name: r.toolName, output: r.output })),
        });
      },
    });

    return {
      answer: result.output,            
      steps: result.steps.length,
      usage: result.totalUsage,
    };
  } finally {
    await mcp.close();
  }
}