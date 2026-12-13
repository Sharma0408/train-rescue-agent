const API = process.env.API_URL || "http://localhost:4000";
const [cmd, ...rest] = process.argv.slice(2);


async function chat(message, history = []) {
  const res = await fetch(`${API}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, history }),
  });
  if (!res.ok) {
    console.log("HTTP", res.status, await res.text());
    return;
  }
  const decoder = new TextDecoder();
  let buf = "";
  for await (const chunk of res.body) {
    buf += decoder.decode(chunk, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) !== -1) {
      const block = buf.slice(0, i);
      buf = buf.slice(i + 2);
      if (block.startsWith(":")) continue; 
      const event = block.match(/^event: (.*)$/m)?.[1];
      const data = block.match(/^data: (.*)$/m)?.[1] ?? "";
      console.log(`[${event}]`, data.length > 300 ? data.slice(0, 300) + "..." : data);
    }
  }
}

async function proposal(action, id) {
  const method = action === "get" ? "GET" : "POST";
  const url = action === "get" ? `${API}/api/proposals/${id}` : `${API}/api/proposals/${id}/${action}`;
  const res = await fetch(url, { method });
  console.log("HTTP", res.status, JSON.stringify(await res.json(), null, 2));
}

if (cmd === "chat") await chat(rest.join(" "));
else if (["get", "approve", "reject"].includes(cmd)) await proposal(cmd, rest[0]);
else console.log('Usage:\n  node src/try-api.js chat "your message"\n  node src/try-api.js get|approve|reject <proposalId>');