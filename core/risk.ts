import type { Patch, Flags, Policy, Field, Cap } from "./model.ts";
export function limits(score: number, p: Policy) {
  return {
    ttl: Math.min(p.ttl, 1440, Math.round(1440 * 96 ** (-score / 100))) * 60,
    grace: Math.max(
      0,
      Math.min(p.grace, 300, Math.floor((300 * (80 - score)) / 80)),
    ),
    retries:
      score >= 80 ? 0 : Math.min(p.retries, 5, Math.floor((100 - score) / 20)),
  };
}
export function evaluate(patch: Patch, f: Flags, p: Policy) {
  const keys = Object.keys(patch) as Field[];
  const base = Math.max(0, ...keys.map((k) => p.weights[k]));
  const extra = { ...f, multiple: keys.length > 1 };
  let raw = base;
  const reasons = ["Highest field +" + base];
  for (const [k, v] of Object.entries(p.modifiers))
    if (extra[k as keyof typeof extra]) {
      raw += v;
      reasons.push(k + " +" + v);
    }
  raw = Math.min(100, raw);
  const matches = {
    suspended: f.suspended,
    fraud: f.fraud,
    bank: "bank" in patch,
    identity: "identity" in patch,
    credentials: "login" in patch && "recovery" in patch,
  };
  let score = raw,
    blocked = false,
    review = false;
  for (const key of p.order)
    if (matches[key]) {
      const effect = p.rules[key];
      reasons.push(key + " → " + effect);
      if (effect === "Block") blocked = true;
      else if (effect === "Review") review = true;
      else
        score = Math.max(
          score,
          effect === "Maximum" ? 100 : Number(effect.split(" ")[1]),
        );
    }
  let tier = score >= 80 ? 3 : score >= 60 ? 2 : score >= 30 ? 1 : 0;
  return {
    raw,
    score,
    reasons,
    tier,
    label: ["Low", "Medium", "High", "Critical"][tier],
    blocked,
    review: review || tier === 3,
    strict: p.mode === "Strict" || (p.mode !== "Field only" && tier >= 2),
    ...limits(score, p),
  };
}
export function budget(score: number, p: Policy, c: Cap) {
  return {
    checks: c.lookup ? Math.min(10, p.checks, 4 + Math.floor(score / 15)) : 0,
    window: Math.min(900, p.window, 300 + 6 * score),
  };
}
