import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

const url = new URL(process.env.MCP_URL || "http://localhost:4000/mcp");
const client = new Client({ name: "try-mcp", version: "1.0.0" });
await client.connect(new StreamableHTTPClientTransport(url));

const { tools } = await client.listTools();
console.log("Tools on the menu:", tools.map((t) => t.name).join(", "));

async function call(name, args) {
  console.log(`\n--- ${name} ${JSON.stringify(args)}`);
  try {
    const res = await client.callTool({ name, arguments: args });
    console.log(res.isError ? "TOOL ERROR:" : "OK:", res.content[0].text.slice(0, 600));
  } catch (err) {
    console.log("REJECTED:", err.message.slice(0, 300)); 
  }
}

await call("get_booking", { pnr: "4521098763" });
await call("get_booking", { pnr: "0000000000" }); 
await call("get_booking", { pnr: "123" }); 
await call("search_trains", { from: "Delhi", to: "Mumbai", date: "2026-12-14", arriveBy: "2026-12-15T09:00" });

await call("propose_booking", {
  passenger: "Aarav Mehta",
  legs: [{ trainId: "12925", from: "NDLS", to: "BCT", travelClass: "2A", boardingDate: "2026-12-14" }],
});

await call("check_availability", { trainId: "12925", travelClass: "2A", runDate: "2026-12-14" });

await call("propose_cancellation", { pnr: "4521098763" });

await client.close();