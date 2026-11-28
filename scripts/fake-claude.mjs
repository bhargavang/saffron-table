/**
 * A stand-in for the Claude API, for trying the AI host locally without an
 * API key or any cost. It plays a scripted host and checks each request for
 * the things the real API would reject.
 *
 *   node scripts/fake-claude.mjs            # listens on http://127.0.0.1:4010
 *   ANTHROPIC_API_KEY=test ANTHROPIC_BASE_URL=http://127.0.0.1:4010 npm run dev
 *
 * Guest messages it understands: "table for 4 tomorrow (birthday)", a time
 * like "8 pm", "Name, 98765 43210, email@example.com", "spicy". Test hooks:
 * "trigger 529" (overloaded), "trigger slow" (60 s delay), "trigger refuse".
 */
import http from "node:http";

const PORT = Number(process.env.PORT || 4010);
let calls = 0;

const read = (req) =>
  new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });

const thinking = { type: "thinking", thinking: "", signature: "fake-signature" };
const text = (t) => ({ stop_reason: "end_turn", content: [thinking, { type: "text", text: t }] });
const tools = (...uses) => ({
  stop_reason: "tool_use",
  content: [thinking, ...uses.map(([name, input], i) => ({ type: "tool_use", id: `toolu_${calls}_${i}`, name, input }))],
});

/** What the real API would refuse. */
function problems(body, headers) {
  const found = [];
  if (body.model !== "claude-haiku-5-5") found.push(`unexpected model ${body.model}`);
  // Claude Haiku 5.5 has no server-side refusal fallback.
  if ("fallbacks" in body || String(headers["anthropic-beta"] ?? "").includes("server-side-fallback")) found.push("fallbacks are not supported on Claude Haiku 5.5");
  if (body.output_config?.effort !== "low") found.push("expected effort low");
  if (!body.system?.[0]?.cache_control) found.push("no cache marker on the system prompt");
  if (body.messages?.[0]?.role !== "user") found.push("first message must be from the user");
  for (const key of ["temperature", "top_p", "top_k"]) if (key in body) found.push(`${key} is not allowed`);
  if (body.tool_choice && body.tool_choice.type !== "auto") found.push("forced tool_choice is not allowed");
  if (body.thinking && body.thinking.type !== "adaptive") found.push("thinking can't be disabled");
  for (const tool of body.tools ?? []) {
    if (tool.strict && tool.input_schema?.additionalProperties !== false) found.push(`${tool.name}: strict needs additionalProperties false`);
  }
  // Earlier replies must come back unchanged, thinking block included.
  for (const m of body.messages ?? []) {
    if (m.role === "assistant" && Array.isArray(m.content) && !m.content.some((b) => b.type === "thinking" && b.signature === "fake-signature")) {
      found.push("an earlier reply came back without its thinking block");
    }
  }
  return found;
}

function decide(body) {
  const messages = body.messages;
  const last = messages[messages.length - 1];
  const tomorrow = body.system[1].text.match(/- tomorrow: .*? = (\d{4}-\d{2}-\d{2})/)[1];

  // Results of tools the fake asked for.
  if (Array.isArray(last.content) && last.content.some((b) => b.type === "tool_result")) {
    const asked = messages[messages.length - 2].content.filter((b) => b.type === "tool_use");
    const resultFor = (name) => {
      const use = asked.find((u) => u.name === name);
      const result = use && last.content.find((r) => r.tool_use_id === use.id);
      if (!result) return null;
      return result.is_error ? { error: result.content } : JSON.parse(result.content);
    };

    const availability = resultFor("check_availability");
    if (availability?.error) return text(availability.error);
    if (availability) {
      const free = availability.times.filter((t) => t.status === "open" || t.status === "few_left").map((t) => t.time);
      const near = ["19:30", "20:00", "20:30"].filter((t) => free.includes(t));
      if (near.length === 0) return text("Sorry, nothing is free around 8 pm that day. Shall I look at another day?");
      return tools(["offer_times", { date: availability.date, times: near }]);
    }
    if (resultFor("offer_times")) return text("Lovely! These are free around 8 pm. Tap the one that suits you.");

    const card = resultFor("update_booking");
    if (card?.error) return text(card.error);
    if (card?.rejected) return text(`Sorry, ${Object.values(card.rejected).join(" ")}`);
    if (card?.ready_to_send) return text("Thank you! Everything's on your booking card. Check it and press Send request.");
    if (card) return text(`Got it. I still need your ${card.missing.join(", ")}.`);
    return text("Done.");
  }

  const said = (Array.isArray(last.content) ? last.content[last.content.length - 1].text : last.content).toLowerCase();

  if (said.includes("trigger 529")) return { status: 529 };
  if (said.includes("trigger slow")) return { delayMs: 60_000, ...text("Sorry for the wait.") };
  if (said.includes("trigger refuse")) return { stop_reason: "refusal", content: [] };

  const party = said.match(/table for (\d+)/);
  if (party) {
    const guests = Number(party[1]);
    return tools(
      ["update_booking", { date: tomorrow, guests, ...(said.includes("birthday") && { occasion: "Birthday" }) }],
      ["check_availability", { date: tomorrow, guests }],
    );
  }

  const email = said.match(/[^\s,]+@[^\s,]+/);
  if (email) {
    const original = Array.isArray(last.content) ? last.content[last.content.length - 1].text : last.content;
    const name = original.split(",")[0].replace(/^(it's|i'm|name is)\s+/i, "").trim();
    const phone = original.match(/[+\d][\d\s-]{8,}\d/)?.[0] ?? "";
    return tools(["update_booking", { name, phone, email: email[0] }]);
  }

  const time = said.match(/\b(\d{1,2})(?::(\d{2}))?\s*pm\b/);
  if (time) {
    const hour = (Number(time[1]) % 12) + 12;
    return tools(["update_booking", { time: `${hour}:${time[2] ?? "00"}` }]);
  }

  if (said.includes("spicy")) {
    return text("The laal maas is properly hot. For someone who likes it mild, the dal makhani or murgh makhani would suit better.");
  }
  return text("I can help you book a table or answer questions about the menu. When would you like to come?");
}

const server = http.createServer(async (req, res) => {
  if (req.method !== "POST" || !req.url.startsWith("/v1/messages")) {
    res.writeHead(404).end();
    return;
  }
  calls += 1;
  const body = JSON.parse(await read(req));
  const found = problems(body, req.headers);
  if (found.length > 0) {
    console.log(`[fake-claude] call ${calls}: 400 ${found.join("; ")}`);
    res.writeHead(400, { "content-type": "application/json" });
    res.end(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: found.join("; ") } }));
    return;
  }

  const reply = decide(body);
  if (reply.status) {
    console.log(`[fake-claude] call ${calls}: ${reply.status}`);
    res.writeHead(reply.status, { "content-type": "application/json", "x-should-retry": "false" });
    res.end(JSON.stringify({ type: "error", error: { type: "overloaded_error", message: "Overloaded" } }));
    return;
  }
  if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));

  const used = reply.content.filter((b) => b.type === "tool_use").map((b) => b.name);
  console.log(`[fake-claude] call ${calls}: ${reply.stop_reason}${used.length ? ` (${used.join(", ")})` : ""}`);
  res.writeHead(200, { "content-type": "application/json" });
  res.end(
    JSON.stringify({
      id: `msg_fake_${calls}`,
      type: "message",
      role: "assistant",
      model: body.model,
      content: reply.content,
      stop_reason: reply.stop_reason,
      stop_sequence: null,
      usage: { input_tokens: 120, output_tokens: 30, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    }),
  );
});

server.listen(PORT, "127.0.0.1", () => console.log(`[fake-claude] listening on http://127.0.0.1:${PORT}`));
