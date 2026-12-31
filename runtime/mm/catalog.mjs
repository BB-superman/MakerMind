import { writeFileSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
export function catalog(home, list, g) {
  mkdirSync(home, { recursive: true });
  const active = list.filter((c) => c.enabled !== false);
  const providers = {};
  for (const c of active)
    providers[c.id] = {
      name: c.name,
      api: "openai-completions",
      baseUrl: g.url + "/" + c.id + "/v1",
      apiKey: g.token,
      models: [{ id: c.model, name: c.name + " · " + c.model, input: ["text"], reasoning: true, thinkingLevelMap: { minimal: null, xhigh: "xhigh" } }],
    };
  const settings = join(home, "settings.json");
  const old = existsSync(settings) ? JSON.parse(readFileSync(settings, "utf8")) : {};
  writeFileSync(join(home, "models.json"), JSON.stringify({ providers }), { mode: 0o600 });
  writeFileSync(
    settings,
    JSON.stringify({
      defaultThinkingLevel: "off",
      ...old,
      defaultProvider: active[0]?.id,
      defaultModel: active[0]?.model,
      enabledModels: active.map((c) => c.id + "/" + c.model),
    }),
  );
}
