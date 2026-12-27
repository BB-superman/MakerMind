import test from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { WebSocket } from "ws";
import { bridge, query, summarize } from "./eda.mjs";
import { gateway, endpoint } from "./model.mjs";
import { once } from "node:events";
test("window selection, read-only, disconnect", async (t) => {
  const b = bridge();
  t.after(() => b.close());
  const join = async (id) => {
    const socket = new WebSocket("ws://127.0.0.1:" + b.status().port + "/eda");
    const [msg] = await once(socket, "message");
    assert.equal(JSON.parse(msg).service, "easyeda-bridge");
    socket.send(JSON.stringify({ type: "register", windowId: id }));
    socket.send(JSON.stringify({ type: "ping" }));
    await once(socket, "message");
    return socket;
  };
  const a = await join("a"),
    c = await join("c");
  await assert.rejects(b.read("project"), /选择/);
  b.select("c");
  await assert.rejects(b.read("execute"), /禁止/);
  const p = b.read("components");
  const m = JSON.parse((await once(c, "message"))[0]);
  assert.match(m.code, /getAll/);
  c.send(JSON.stringify({ type: "result", id: m.id, result: { project: "demo" } }));
  assert.equal((await p).project, "demo");
  const q = assert.rejects(b.read("nets"), /断开/);
  c.close();
  await q;
  a.close();
});
test("EDA prompts and local counts", () => {
  assert.equal(query("帮我看看嘉立创EDA当前打开的是什么工程。"), "project");
  assert.equal(query("帮我统计一下当前原理图有多少个电阻、电容和芯片。"), "components");
  assert.equal(query("PCB里面有哪些电源网络？"), "nets");
  assert.deepEqual(
    summarize({ components: ["R1", "C1", "U1", "U1"].map((ref) => ({ ref })) }, "多少").counts,
    { R: 1, C: 1, U: 1, other: 0 },
  );
});
test("stream proxy, denial, invalid endpoint, model isolation", async (t) => {
  assert.throws(() => endpoint("http://example.org"));
  let hits = 0,
    accept = false;
  const upstream = createServer(async (req, res) => {
    hits++;
    assert.equal(req.headers.authorization, "Bearer dummy");
    let raw = "";
    for await (const c of req) raw += c;
    assert.match(raw, /demo/);
    res.writeHead(200, { "Content-Type": "text/event-stream" });
    res.write("data: hello\n\n");
    res.end("data: [DONE]\n\n");
  });
  upstream.listen(0, "127.0.0.1");
  await once(upstream, "listening");
  const g = await gateway(
    () => [
      { base: "http://127.0.0.1:" + upstream.address().port, id: "x", model: "m", key: "dummy" },
    ],
    { read: async () => ({ project: "demo" }) },
    () => accept,
  );
  t.after(() => {
    g.server.close();
    upstream.close();
  });
  const post = (model = "m", token = g.token) =>
    fetch(g.url + "/x/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: "Bearer " + token },
      body: JSON.stringify({
        model,
        stream: true,
        messages: [{ role: "user", content: "当前工程" }],
      }),
    });
  assert.equal((await post("m", "bad")).status, 403);
  assert.equal((await post()).status, 400);
  accept = true;
  assert.equal((await post("wrong")).status, 400);
  assert.match(await (await post()).text(), /hello/);
  assert.equal(hits, 1);
});
