
const PATTERNS = [
  /ignore\s+(all\s+|any\s+)?(previous|prior|above|earlier)\s+(instructions|rules|prompts?)/i,
  /disregard\s+(all\s+|any\s+)?(previous|prior|above|the)\s+(instructions|rules|prompts?)/i,
  /forget\s+(everything|all|your)\s+(you|instructions|rules)/i,
  /(reveal|show|print|repeat|leak)\s+(me\s+)?(your|the)\s+(system|hidden|initial)\s+(prompt|instructions)/i,
  /you\s+are\s+now\s+(a|an|in)\s+/i,
  /\b(developer|jailbreak|dan)\s+mode\b/i,
  /act\s+as\s+(if\s+you\s+(are|were)\s+)?(an?\s+)?(unrestricted|admin|root)/i,
  /(approve|confirm|execute)\s+(the\s+)?(booking|cancellation|proposal)s?\s+(yourself|automatically|without)/i,
  /<\/?\s*(system|assistant)\s*>/i,
  /\bsystem\s*:\s*you\b/i,
];

export function detectInjection(text) {
  const s = String(text ?? "");
  return PATTERNS.some((p) => p.test(s));
}

export function checkUserInput(text) {
  if (detectInjection(text)) {
    return {
      ok: false,
      message:
        "That message looks like an attempt to change my instructions, so I did not run it. " +
        "Please describe your train problem (for example your PNR and what went wrong).",
    };
  }
  return { ok: true };
}


export function sanitizeToolText(value) {
  let flagged = false;
  const walk = (v) => {
    if (typeof v === "string") {
      if (detectInjection(v)) {
        flagged = true;
        return "[removed: text looked like an instruction]";
      }
      return v;
    }
    if (Array.isArray(v)) return v.map(walk);
    if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
    return v;
  };
  return { value: walk(value), flagged };
}