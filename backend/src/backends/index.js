import { MockBackend } from "./MockBackend.js";

let instance; 

export function getBackend() {
  if (!instance) {
    const kind = process.env.RAILWAY_BACKEND || "mock";
    if (kind === "mock") instance = new MockBackend();
   
    else throw new Error(`Unknown RAILWAY_BACKEND "${kind}"`);
  }
  return instance;
}