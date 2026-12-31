const defaults = [
  ["Ollama", 11434], ["LM Studio", 1234], ["本机服务", 8080], ["本机服务", 8000],
];

async function list(base, request) {
  const response = await request(base + "/models", {
    redirect: "error", signal: AbortSignal.timeout(2500),
    headers: { Accept: "application/json" },
  });
  if (!response.ok || !response.body) return [];
  const reader = response.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > 2_000_000) {
      await reader.cancel();
      return [];
    }
    chunks.push(value);
  }
  const { data } = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  if (!Array.isArray(data)) return [];
  return [...new Set(data.map(row => row?.id).filter(id =>
    typeof id === "string" && id.trim() && id.length <= 512 && !/[\x00-\x1f]/.test(id)
  ))].slice(0, 500);
}

// Only query known loopback endpoints. Never forward a stored credential to a discovery request.
export async function scanLocalModels(entries = [], request = fetch) {
  const bases = new Map(defaults.map(([name,port]) => ["http://127.0.0.1:" + port + "/v1", name]));
  for (const {base,name} of entries) {
    if (bases.size >= 20) break;
    try {
      const url = new URL(base);
      if (!["http:", "https:"].includes(url.protocol) ||
          !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
          url.username || url.password || url.search || url.hash) continue;
      bases.set(url.href.replace(/\/+$/, ""), name || "本机服务");
    } catch {}
  }
  const groups = await Promise.all([...bases].map(async ([base,name]) => {
    try {
      const ids = await list(base, request);
      return ids.map(model => ({base,name,model}));
    } catch { return []; }
  }));
  return groups.flat();
}
