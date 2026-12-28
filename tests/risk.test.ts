import test from "node:test";
import assert from "node:assert/strict";
import { evaluate, limits, budget } from "../core/risk.ts";
import { policy, profiles } from "../core/model.ts";
test("time bounds and monotonicity", () => {
  for (let i = 0; i <= 100; i++) {
    const l = limits(i, policy);
    assert.ok(
      l.ttl <= 86400 && l.ttl >= 900 && l.grace <= 300 && l.retries <= 5,
    );
    if (i) assert.ok(l.ttl <= limits(i - 1, policy).ttl);
  }
  assert.equal(limits(79, policy).grace, 3);
  assert.equal(limits(80, policy).grace, 0);
  assert.equal(limits(80, policy).retries, 0);
  assert.equal(budget(90, policy, profiles.Legacy).checks, 0);
});
test("block dominates review and floors in either order", () => {
  for (const order of [policy.order, [...policy.order].reverse()]) {
    let r = evaluate(
      { bank: "A", identity: "B" },
      {
        fraud: true,
        suspended: true,
        dispute: false,
        unusual: false,
        frequent: false,
      },
      { ...policy, order, rules: { ...policy.rules, fraud: "Review" } },
    );
    assert.ok(r.blocked && r.review);
    assert.equal(r.score, 100);
  }
});
