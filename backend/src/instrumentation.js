
import "dotenv/config";
import { registerTelemetry } from "ai";

let spanProcessor = null;

if (process.env.LANGFUSE_PUBLIC_KEY && process.env.LANGFUSE_SECRET_KEY) {
  try {
    const { NodeSDK } = await import("@opentelemetry/sdk-node");
    const { LangfuseSpanProcessor } = await import("@langfuse/otel");
    const { LangfuseVercelAiSdkIntegration } = await import("@langfuse/vercel-ai-sdk");

    spanProcessor = new LangfuseSpanProcessor();
    new NodeSDK({ spanProcessors: [spanProcessor] }).start();
    registerTelemetry(new LangfuseVercelAiSdkIntegration());
    console.log("Langfuse tracing ON");
  } catch (e) {
    console.warn("Langfuse setup failed, continuing without tracing:", e.message);
  }
} else {
  console.log("Langfuse tracing OFF (no keys set)");
}

export async function flushTraces() {
  try { await spanProcessor?.forceFlush(); } catch {  }
}