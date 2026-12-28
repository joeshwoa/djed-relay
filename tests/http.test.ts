import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import {
  scenario,
  last,
  advance,
  approve,
  draft,
  fresh,
  execute,
  inspect,
  callback,
} from "../core/engine.ts";
import { scenarios, profiles } from "../core/model.ts";
const dir = mkdtempSync(tmpdir() + "/relay-");
process.env.CRM_PORT = "14879";
const srv = spawn(process.execPath, ["crm.ts"], {
  env: { ...process.env, RELAY_DIR: dir },
});
before(async () => {
  await new Promise((resolve) => srv.stdout.once("data", resolve));
});
after(() => {
  srv.kill();
  rmSync(dir, { recursive: true, force: true });
});
const outcomes = [
  "APPLIED",
  "APPLIED",
  "APPLIED",
  "APPLIED",
  "APPLIED",
  "DRAFT",
  "REVIEW",
  "EXPIRED",
  "REVIEW",
  "APPLIED",
  "UNKNOWN",
  "APPLIED",
  "CONFLICT",
  "UNKNOWN",
  "CONFLICT",
  "UNKNOWN",
];
for (const [i, name] of scenarios.entries())
  test(name, async () => {
    const s = await scenario(name);
    assert.equal(last(s).status, outcomes[i]);
    if ([0, 3, 4, 9, 12, 14].includes(i))
      assert.equal(s.record.writes.length, 1);
    if (i === 15) {
      assert.ok(last(s).review);
      assert.equal(last(s).next, 0);
    }
  });
test("independent branches", async () => {
  for (const [i, m, expected] of [
    [0, "Blind retry", 2],
    [1, "Strict", 1],
    [2, "Content only", 2],
  ] as const) {
    const s = await scenario(scenarios[i], m);
    assert.equal(s.record.writes.length, expected);
  }
});
test("latest draft only after matched receipt", async () => {
  const s = fresh();
  draft(s, { shipping: "Alex" });
  await approve(s);
  await execute(s, "Timeout after");
  const a = last(s);
  draft(s, { shipping: "B" });
  draft(s, { shipping: "C" });
  await approve(s);
  assert.equal(last(s), a);
  callback(s, a.key, "wrong", "APPLIED", "bad");
  assert.ok(s.pending);
  callback(s, a.key, a.hash, "APPLIED", "good");
  assert.equal(last(s).patch.shipping, "C");
  assert.equal(last(s).approval, undefined);
});
test("legacy fallback only low risk", async () => {
  const s = fresh();
  s.cap = profiles.Legacy;
  draft(s, { language: "Arabic" });
  await approve(s);
  await execute(s);
  assert.equal(last(s).status, "REVIEW");
  s.policy.fallback = true;
  s.time++;
  await approve(s);
  await execute(s);
  await inspect(s);
  assert.equal(s.record.version, 2);
});
test("delayed approval never refreshed by duplicate", async () => {
  const s = fresh();
  draft(s, { bank: "B" });
  await advance(s, 90000);
  await approve(s, { at: 1, reviewed: true });
  assert.equal(last(s).status, "EXPIRED");
  await execute(s);
  assert.equal(last(s).attempts, 0);
});
test("old policy cannot gain more time and stricter rules stop execution", async () => {
  let s = fresh();
  s.policy.ttl = 15;
  draft(s, { shipping: "Luxor" });
  await approve(s);
  s.policy.ttl = 1440;
  await advance(s, 900);
  await execute(s);
  assert.equal(last(s).status, "EXPIRED");
  s = fresh();
  draft(s, { shipping: "Luxor" });
  await approve(s);
  s.policy.weights.shipping = 90;
  await execute(s);
  assert.equal(last(s).status, "REVIEW");
});
test("medium risk recovery confirms absence before retry", async () => {
  const s = fresh();
  draft(s, { phone: "New" });
  await approve(s);
  await execute(s, "Timeout before");
  await advance(s, 45);
  await inspect(s);
  assert.equal(last(s).checks, 1);
  assert.equal(s.record.writes.length, 1);
});
test("no blind write if acknowledgement is lost without support", async () => {
  const s = fresh();
  s.cap = profiles.Legacy;
  s.policy.fallback = true;
  draft(s, { language: "Arabic" });
  await approve(s);
  await execute(s, "Timeout after");
  await advance(s, 92000);
  await inspect(s);
  assert.equal(last(s).attempts, 1);
  assert.equal(last(s).review, true);
  assert.equal(s.record.writes.length, 1);
});
test("bounded monitoring, no write beyond grace", async () => {
  const s = fresh();
  s.policy.ttl = 15;
  s.policy.grace = 0;
  draft(s, { phone: "new" });
  await approve(s);
  s.time = 899;
  await execute(s, "Processing");
  await advance(s, 2000);
  assert.ok(last(s).review && last(s).checks <= 10);
  assert.equal(last(s).attempts, 1);
  assert.equal(last(s).next, 0);
});
test("approval cannot predate revision and delivery cannot renew it", async () => {
  const s = fresh();
  s.time = 100;
  draft(s, { language: "Arabic" });
  await approve(s, { at: 99 });
  assert.equal(last(s).status, "REVIEW");
  await approve(s, { id: "first", at: 100 });
  const deadline = last(s).approval!.expires;
  await advance(s, 100);
  await approve(s, { id: "first", at: 100 });
  assert.equal(last(s).approval!.expires, deadline);
});
test("semantic notes retain approval, material edit supersedes it", async () => {
  const s = fresh();
  draft(s, { shipping: "Alex" });
  await approve(s);
  const a = last(s);
  draft(s, { shipping: "Alex" }, "spelling fix");
  assert.equal(a, last(s));
  draft(s, { shipping: "Luxor" });
  assert.equal(a.status, "SUPERSEDED");
  assert.equal(last(s).status, "DRAFT");
});
test("review override added after approval needs a new decision", async () => {
  const s = fresh();
  s.flags.fraud = false;
  draft(s, { language: "French" });
  await approve(s, { reviewed: true });
  s.flags.suspended = true;
  s.policy.rules.suspended = "Review";
  await execute(s);
  assert.equal(last(s).attempts, 0);
  assert.equal(last(s).status, "REVIEW");
});
