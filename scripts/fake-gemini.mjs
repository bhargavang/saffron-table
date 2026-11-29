/**
 * A stand-in for the Gemini API, for trying the AI host locally without an
 * API key or any quota. It plays a scripted host and checks each request for
 * what the real API needs, and for personal details that must never reach it.
 *
 *   node scripts/fake-gemini.mjs            # listens on http://127.0.0.1:4010
 *   GEMINI_API_KEY=test GOOGLE_GEMINI_BASE_URL=http://127.0.0.1:4010 npm run dev
 *
 * Guest messages it understands: "table for 4 tomorrow (birthday)", a time
 * like "8 pm", "spicy". Test hooks: "trigger 429" (free quota used up),
 * "trigger 503" (overloaded), "trigger slow" (60 s delay), "trigger block".
 */
import http from "node:http";

const PORT = Number(process.env.PORT || 4010);
const EXPECTED_MODEL = process.env.FAKE_EXPECT_MODEL || "gemini-3.5-flash-lite";
let calls = 0;

const read = (req) =>
  new Promise((resolve, reject) => {
    let data = "";
    req.on("data", (chunk) => (data += chunk));
    req.on("end", () => resolve(data));
    req.on("error", reject);
  });

const text = (t) => ({ parts: [{ text: t }] });
const callTools = (...uses) => ({
  parts: uses.map(([name, args], i) => ({ functionCall: { id: `call_${calls}_${i}`, name, args }, thoughtSignature: "fake-signature" })),
});

/** What the real API would refuse, plus anything personal reaching the model. */
function problems(model, body, headers) {
  const found = [];
  if (model !== EXPECTED_MODEL) found.push(`unexpected model ${model}`);
  if (!headers["x-goog-api-key"]) found.push("missing API key header");
  if (!body.systemInstruction?.parts?.[0]?.text?.startsWith("You are the host at")) found.push("missing system instruction");
  const names = (body.tools ?? []).flatMap((t) => (t.functionDeclarations ?? []).map((f) => f.name));
  if (names.join() !== "check_availability,update_booking") found.push(`unexpected tools ${names.join()}`);
  if (body.contents?.[0]?.role !== "user") found.push("first content must be from the user");
  for (const c of body.contents ?? []) {
    // Earlier model turns must come back unchanged, thought signatures included.
    for (const p of c.parts ?? []) {
      if (p.functionCall && p.thoughtSignature !== "fake-signature") found.push("a function call came back without its thought signature");
    }
  }
  const sent = JSON.stringify(body.contents);
  if (/[^\s"@]+@[^\s"@]+\.[a-z]{2,}/i.test(sent)) found.push("an email address reached the model");
  if ((sent.match(/\d[\d\s().-]{8,}\d/g) ?? []).some((m) => m.replace(/\D/g, "").length >= 10 && !/\d{4}-\d{2}-\d{2}/.test(m))) {
    found.push("a phone number reached the model");
  }
  return found;
}

function decide(body) {
  const contents = body.contents;
  const last = contents[contents.length - 1];
  const tomorrow = body.systemInstruction.parts.map((p) => p.text).join("\n").match(/- tomorrow: .*? = (\d{4}-\d{2}-\d{2})/)[1];

  // Results of tools the fake asked for.
  const results = (last.parts ?? []).filter((p) => p.functionResponse).map((p) => p.functionResponse);
  if (results.length > 0) {
    const result = (name) => results.find((r) => r.name === name)?.response;
    const availability = result("check_availability");
    if (availability?.error) return text(availability.error);
    if (availability?.shown_as_buttons) return text("Lovely! These are free around 8 pm. Tap the one that suits you.");
    if (availability) return text("Nothing is free around then. Shall I look at another time?");
    const card = result("update_booking");
    if (card?.error) return text(card.error);
    if (card?.rejected) return text(`Sorry, ${Object.values(card.rejected).join(" ")}`);
    if (card && card.missing.length === 0) {
      return text("Perfect. Please add your name, mobile and email on the booking card, then press Send request.");
    }
    if (card) return text(`Got it. I still need the ${card.missing.join(", ")}.`);
    return text("Done.");
  }

  const said = last.parts.map((p) => p.text ?? "").join(" ").toLowerCase();
  if (said.includes("trigger 429")) return { status: 429, error: "RESOURCE_EXHAUSTED" };
  if (said.includes("trigger 503")) return { status: 503, error: "UNAVAILABLE" };
  if (said.includes("trigger slow")) return { delayMs: 60_000, ...text("Sorry for the wait.") };
  if (said.includes("trigger block")) return { blocked: true };

  if (said.includes("[phone number hidden]") || said.includes("[email hidden]")) {
    return text("Please type your name, mobile and email in the booking card instead of the chat, so they stay private.");
  }

  const party = said.match(/table for (\d+)/);
  if (party) {
    const guests = Number(party[1]);
    return callTools(
      ["update_booking", { date: tomorrow, guests, ...(said.includes("birthday") && { occasion: "Birthday" }) }],
      ["check_availability", { date: tomorrow, guests, around: "20:00" }],
    );
  }

  const time = said.match(/\b(\d{1,2})(?::(\d{2}))?\s*pm\b/);
  if (time) return callTools(["update_booking", { time: `${(Number(time[1]) % 12) + 12}:${time[2] ?? "00"}` }]);

  if (said.includes("spicy")) {
    return text("The laal maas is properly hot. For someone who likes it mild, the dal makhani or murgh makhani would suit better.");
  }
  return text("I can help you book a table or answer questions about the menu. When would you like to come?");
}

const server = http.createServer(async (req, res) => {
  const match = req.method === "POST" && req.url.match(/\/models\/([^/:]+):generateContent/);
  if (!match) {
    res.writeHead(404).end();
    return;
  }
  calls += 1;
  const body = JSON.parse(await read(req));
  const found = problems(decodeURIComponent(match[1]), body, req.headers);
  const send = (status, payload) => {
    res.writeHead(status, { "content-type": "application/json" });
    res.end(JSON.stringify(payload));
  };
  if (found.length > 0) {
    console.log(`[fake-gemini] call ${calls}: 400 ${found.join("; ")}`);
    send(400, { error: { code: 400, message: found.join("; "), status: "INVALID_ARGUMENT" } });
    return;
  }

  const reply = decide(body);
  if (reply.status) {
    console.log(`[fake-gemini] call ${calls}: ${reply.status}`);
    send(reply.status, { error: { code: reply.status, message: "Simulated error", status: reply.error } });
    return;
  }
  if (reply.blocked) {
    console.log(`[fake-gemini] call ${calls}: blocked`);
    send(200, { promptFeedback: { blockReason: "SAFETY" }, candidates: [] });
    return;
  }
  if (reply.delayMs) await new Promise((r) => setTimeout(r, reply.delayMs));

  const used = reply.parts.filter((p) => p.functionCall).map((p) => p.functionCall.name);
  console.log(`[fake-gemini] call ${calls}: ${used.length ? `function calls (${used.join(", ")})` : "text"}`);
  send(200, {
    candidates: [{ content: { role: "model", parts: reply.parts }, finishReason: "STOP", index: 0 }],
    usageMetadata: { promptTokenCount: 900, candidatesTokenCount: 30, totalTokenCount: 930 },
    modelVersion: EXPECTED_MODEL,
  });
});

server.listen(PORT, "127.0.0.1", () => console.log(`[fake-gemini] listening on http://127.0.0.1:${PORT}`));
