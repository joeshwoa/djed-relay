// Runs only in new workspaces. Never reset the browser's active demo.
import { strict as assert } from "node:assert";
import { randomUUID } from "node:crypto";
import { profiles, scenarios } from "../core/model.ts";
import type { State } from "../core/engine.ts";
const base = process.env.BASE || "http://127.0.0.1:3000";
const password = process.env.RELAY_PASSWORD;
if (password && base !== "https://srv2177286.hstgr.cloud")
  throw Error("Use the private deployment URL");
const workspace = randomUUID();
async function send(op: string, options = {}, expected = 200) {
  const res = await fetch(base + "/api", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Workspace": workspace,
      ...(password
        ? {
            Authorization:
              "Basic " + Buffer.from("joshua:" + password).toString("base64"),
          }
        : {}),
    },
    body: JSON.stringify({ op, ...options }),
  });
  assert.equal(res.status, expected, op);
  return (await res.json()).state as State;
}
const start = await send("get");
await send(
  "configure",
  {
    ...{
      policy: { ...start.policy, retries: 6 },
      flags: start.flags,
      cap: start.cap,
      offline: false,
    },
  },
  400,
);
await send("approve", { id: "missing-version" }, 400);
let count = 0;
for (const [label, cap] of Object.entries(profiles)) {
  await send("configure", {
    policy: start.policy,
    cap,
    flags: start.flags,
    offline: false,
  });
  for (const name of scenarios) {
    const s = await send("run", { name });
    for (const a of s.actions) {
      assert.ok(a.attempts <= 6 && a.checks <= 10);
      assert.ok(
        s.record.writes.filter((w) => w.key === a.key).length <= 1,
        name,
      );
    }
    if (label === "Legacy")
      assert.equal(
        s.record.writes.filter((w) => !w.key.startsWith("staff")).length,
        0,
      );
    if (label === "Modern" && name === "Lost response")
      assert.equal(s.record.writes.length, 1);
    count++;
  }
}
await send("reset");
await send("draft", { id: "proposal", patch: { shipping: "Luxor" } });
await send("approve", { id: "approval", version: 1, at: 0 });
await Promise.all([
  send("execute", { fault: "Timeout after" }),
  send("execute"),
]);
const result = await send("advance", { seconds: 1800 });
assert.equal(result.record.writes.length, 1);
console.log(
  count,
  "scenario/profile combinations checked, invalid settings and unversioned approval rejected, concurrent HTTP attempts committed once.",
);
