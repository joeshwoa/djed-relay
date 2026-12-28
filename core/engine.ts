import { digest } from "./identity.ts";
import { randomUUID } from "node:crypto";
import { policy, profiles, initial, scenarios } from "./model.ts";
import type {
  Policy,
  Flags,
  Patch,
  Field,
  Cap,
  Fault,
  Reply,
  RequestCRM,
  Mode,
  RecordState,
} from "./model.ts";
import { evaluate, budget } from "./risk.ts";
type Risk = ReturnType<typeof evaluate>;
type Approval = {
  at: number;
  received: number;
  expires: number;
  until: number;
  version: number;
  policy: Policy;
  risk: Risk;
  base: RecordState;
  hash: string;
  note: string;
  reviewed: boolean;
};
type Draft = {
  createdAt: number;
  proposalId: string;
  patch: Patch;
  note: string;
  version: number;
};
type Action = Draft & {
  key: string;
  hash: string;
  approval?: Approval;
  status: string;
  attempts: number;
  checks: number;
  next: number;
  late: number;
  manual: string;
  unknown: boolean;
  review: boolean;
  cap?: Cap;
  deadline: number;
  maxChecks: number;
};
export function fresh(mode: Mode = "Hybrid") {
  return {
    space: randomUUID() as string,
    time: 0,
    policy: { ...structuredClone(policy), mode },
    revision: 1,
    cap: { ...profiles.Modern },
    flags: {
      frequent: false,
      unusual: false,
      dispute: false,
      fraud: false,
      suspended: false,
    } as Flags,
    drafts: [] as Draft[],
    pending: false,
    intakeReviews: [] as { at: number; fields: string[]; id: string }[],
    actions: [] as Action[],
    seen: {} as Record<string, string>,
    events: [] as {
      at: number;
      title: string;
      detail: string;
      key: string;
      revision: number;
    }[],
    scenario: "Custom",
    record: initial(),
    offline: false,
  };
}
export type State = ReturnType<typeof fresh>;
export { viewToken } from "./model.ts";
export const last = (s: State) => s.actions.at(-1)!;
function log(s: State, title: string, detail = "", a = last(s)) {
  s.events.push({
    at: s.time,
    title,
    detail,
    key: a?.key || "",
    revision: s.revision,
  });
}
function mark(s: State, status: string, detail: string, a = last(s)) {
  a.status = status;
  log(s, status, detail, a);
}
export async function crm(s: State, q: Partial<RequestCRM>): Promise<Reply> {
  try {
    const res = await fetch(
      "http://127.0.0.1:" + (process.env.CRM_PORT || 4000),
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ space: s.space, at: s.time, cap: s.cap, ...q }),
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!res.ok) throw Error();
    return (await res.json()) as Reply;
  } catch {
    return { status: "UNKNOWN" };
  }
}
export async function inspect(s: State) {
  const r = await crm(s, { op: "inspect" });
  if (r.record) s.record = r.record;
  return s;
}
export function draft(s: State, patch: Patch, note = "", newIntent = false) {
  const a = last(s),
    d = {
      createdAt: s.time,
      proposalId:
        (!a || newIntent || ["APPLIED", "REJECTED"].includes(a.status)) &&
        !a?.unknown
          ? randomUUID()
          : a.proposalId,
      patch,
      note,
      version: s.drafts.length + 1,
    };
  s.drafts.push(d);
  if (a?.unknown || a?.status === "CONFLICT") {
    s.pending = true;
    log(
      s,
      "Draft deferred",
      "v" + d.version + " · waiting for previous outcome",
    );
    return;
  }
  s.pending = false;
  if (
    !newIntent &&
    a?.approval &&
    a.attempts === 0 &&
    a.status === "APPROVED" &&
    a.hash === digest(patch) &&
    !a.approval.risk.strict
  ) {
    Object.assign(a, d);
    log(s, "Note revised", "Unchanged approved effect");
    return;
  }
  if (
    a &&
    ["DRAFT", "APPROVED", "REVIEW", "EXPIRED", "BLOCKED"].includes(a.status)
  )
    mark(s, "SUPERSEDED", "Replaced by v" + d.version, a);
  const next: Action = {
    ...d,
    key: randomUUID(),
    hash: digest(patch),
    status: "DRAFT",
    attempts: 0,
    checks: 0,
    next: 0,
    late: 0,
    manual: "",
    unknown: false,
    review: false,
    deadline: 0,
    maxChecks: 0,
  };
  s.actions.push(next);
  log(s, "Proposal saved", "v" + d.version + " · " + JSON.stringify(patch));
}
export function risk(s: State, a = last(s)) {
  return evaluate(a?.patch || {}, s.flags, s.policy);
}
function event(s: State, id: string, body: unknown) {
  const fingerprint = JSON.stringify(body);
  if (Object.hasOwn(s.seen, id)) {
    log(
      s,
      s.seen[id] === fingerprint ? "Duplicate ignored" : "Event ID conflict",
      id,
    );
    return false;
  }
  s.seen[id] = fingerprint;
  return true;
}
export async function approve(
  s: State,
  opts: {
    id?: string;
    at?: number;
    version?: number;
    reviewed?: boolean;
    trusted?: boolean;
  } = {},
) {
  const a = last(s),
    at = opts.at ?? s.time,
    v = opts.version ?? a?.version;
  if (!event(s, opts.id ?? randomUUID(), [v, at, opts.reviewed])) return;
  if (
    !a ||
    v !== a.version ||
    s.pending ||
    a.unknown ||
    ["APPLIED", "CONFLICT", "REJECTED", "SUPERSEDED"].includes(a.status)
  ) {
    log(s, "Approval ignored", "Not the active eligible revision");
    return;
  }
  if (
    a.approval &&
    (at <= a.approval.at ||
      (a.status === "APPROVED" && s.time < a.approval.expires))
  ) {
    log(s, "Stale approval ignored");
    return;
  }
  const r = risk(s);
  if (r.blocked) return mark(s, "BLOCKED", r.reasons.join(" · "));
  if (opts.trusted === false || at > s.time || at < a.createdAt)
    return mark(s, "REVIEW", "Untrusted approval timestamp");
  if (r.review && !opts.reviewed)
    return mark(s, "REVIEW", "Explicit human review required");
  const base = (await crm(s, { op: "read" })).record;
  if (!base) return mark(s, "REVIEW", "Cannot verify baseline");
  if (base.version !== s.record.version && s.scenario === "Custom") {
    s.record = base;
    return mark(
      s,
      "REVIEW",
      "Record changed since last view. Review the refreshed customer.",
    );
  }
  const expires = at + r.ttl;
  if (a.approval) log(s, "Prior approval archived", JSON.stringify(a.approval));
  a.approval = {
    at,
    received: s.time,
    expires,
    until: expires + r.grace,
    version: s.revision,
    policy: structuredClone(s.policy),
    risk: r,
    hash: a.hash,
    note: a.note,
    base,
    reviewed: !!opts.reviewed,
  };
  mark(
    s,
    s.time >= expires ? "EXPIRED" : "APPROVED",
    "Risk " +
      r.score +
      " · " +
      r.reasons.join(" · ") +
      " · valid until +" +
      expires +
      "s",
  );
}
function settle(s: State, a: Action, result: string) {
  if (a.status === result) {
    log(s, "Duplicate receipt ignored", result, a);
    return;
  }
  const conflict =
    (a.manual && a.manual !== result) ||
    (a.status === "APPLIED" && result !== "APPLIED") ||
    a.status === "CONFLICT";
  a.unknown = false;
  a.next = 0;
  if (result !== "APPLIED") a.late = 0;
  a.review = !!conflict;
  mark(
    s,
    conflict ? "CONFLICT" : result,
    "CRM confirmed " + result + (a.manual ? " · reviewer " + a.manual : ""),
    a,
  );
  if (!conflict && s.pending && a === last(s)) {
    const d = s.drafts.at(-1)!;
    s.pending = false;
    s.actions.push({
      ...d,
      key: randomUUID(),
      hash: digest(d.patch),
      status: "DRAFT",
      attempts: 0,
      checks: 0,
      next: 0,
      late: 0,
      manual: "",
      unknown: false,
      review: false,
      deadline: 0,
      maxChecks: 0,
    });
    log(
      s,
      "Latest draft released",
      "v" + d.version + " · fresh approval required",
    );
  }
}
function constraints(s: State, a: Action) {
  const ap = a.approval!,
    r = risk(s, a),
    score = Math.max(ap.risk.score, r.score);
  const expires = Math.min(ap.expires, ap.at + r.ttl);
  return {
    r,
    score,
    expires,
    until: Math.min(ap.until, expires + Math.min(r.grace, ap.risk.grace)),
    retries: Math.min(ap.risk.retries, r.retries),
  };
}
function guard(s: State, a: Action, reason: string) {
  if (a.unknown) {
    a.review = true;
    log(s, "Review opened", reason);
  } else mark(s, "REVIEW", reason);
}
function schedule(s: State, a: Action) {
  const { score, until, retries } = constraints(s, a),
    p = s.policy;
  const b = budget(score, p, s.cap);
  if (!a.deadline) {
    a.deadline = Math.min(until + b.window, s.time + b.window);
    a.maxChecks = b.checks;
  }
  a.deadline = Math.min(a.deadline, until + b.window);
  a.maxChecks = Math.min(a.maxChecks, b.checks);
  if (s.time >= until || score >= 60) a.review = true;
  const retry =
    !s.pending &&
    score < 30 &&
    a.attempts <= retries &&
    s.cap.dedup &&
    a.cap?.dedup &&
    s.time < until &&
    !a.review;
  if (
    !retry &&
    (!s.cap.lookup || a.checks >= a.maxChecks || s.time >= a.deadline)
  ) {
    a.next = 0;
    a.review = true;
    log(s, "Manual review", "No further automatic calls");
    return;
  }
  const delay = Math.min(
    p.backoff,
    a.approval!.policy.backoff,
    (2 + Math.floor(score / 25)) *
      (s.offline ? 2 : 1) *
      2 ** Math.min(9, a.checks + a.attempts - 1),
  );
  a.next = Math.min(s.time + delay, s.time < until ? until : a.deadline);
  log(
    s,
    a.review ? "Review + monitoring" : "Recovery scheduled",
    "Next check +" + a.next + "s",
  );
}
export async function execute(
  s: State,
  fault: Fault = "Normal",
  save?: (s: State) => void,
) {
  const a = last(s),
    ap = a?.approval;
  if (!ap || !["APPROVED", "UNKNOWN", "NOT_APPLIED"].includes(a.status)) {
    log(s, "Execution deferred", "No eligible approval");
    return;
  }
  const { r, expires, until, retries } = constraints(s, a);
  const blind = s.policy.mode === "Blind retry" && s.scenario !== "Custom";
  if (
    a.unknown &&
    !blind &&
    (a.review ||
      ap.risk.tier > 0 ||
      r.tier > 0 ||
      !a.cap?.dedup ||
      !s.cap.dedup)
  ) {
    log(s, "Write deferred", "Reconcile previous attempt first");
    return;
  }
  if (a.manual) return guard(s, a, "Manual decision recorded");
  if (s.pending) return guard(s, a, "Edited while pending");
  if (
    r.blocked ||
    r.tier > ap.risk.tier ||
    (r.review && (!ap.risk.review || !ap.reviewed)) ||
    (r.strict && !ap.risk.strict) ||
    a.hash !== ap.hash ||
    (r.strict && a.note !== ap.note)
  )
    return guard(
      s,
      a,
      "Policy or material change · v" + ap.version + " → v" + s.revision,
    );
  if (!a.attempts && s.time >= expires)
    return mark(s, "EXPIRED", "Approval elapsed before first write");
  if (s.time >= (a.attempts ? until : expires) || a.attempts > retries)
    return guard(s, a, "Time or retry limit reached");
  if (
    s.policy.mode === "Content only" &&
    s.actions.some(
      (x) => x !== a && x.hash === a.hash && x.status === "APPLIED",
    )
  )
    return mark(s, "SUPPRESSED", "Content matched prior request");
  const strict = r.strict || ap.risk.strict;
  const expected: Patch = {};
  for (const field of Object.keys(a.patch) as Field[])
    expected[field] = ap.base.data[field];
  const safe = s.cap.conditional && (!strict || s.cap.versions);
  if (
    !safe &&
    !(s.policy.fallback && ap.policy.fallback && !r.tier && !ap.risk.tier)
  )
    return guard(s, a, "No atomic precondition");
  if (!safe) log(s, "Fallback active", "Concurrent write remains possible");
  const current = (await crm(s, { op: "read" })).record;
  if (!current) return guard(s, a, "Read unavailable");
  const replay = a.unknown && a.cap?.dedup && s.cap.dedup && safe;
  if (
    !blind &&
    !replay &&
    ((strict && current.version !== ap.base.version) ||
      Object.entries(expected).some(([k, v]) => current.data[k as Field] !== v))
  )
    return guard(s, a, "Customer changed after approval");
  a.cap ??= { ...s.cap };
  a.attempts++;
  a.unknown = true;
  mark(
    s,
    "UNKNOWN",
    "Write " +
      a.attempts +
      " · " +
      fault +
      " · policy " +
      ap.version +
      " → " +
      s.revision,
  );
  save?.(s);
  const reply = await crm(s, {
    op: "write",
    fault: s.offline ? "Unavailable" : fault,
    key: blind ? randomUUID() : a.key,
    hash: a.hash,
    patch: a.patch,
    expected: blind ? undefined : expected,
    version: strict ? ap.base.version : undefined,
  });
  if (reply.status === "APPLIED") return settle(s, a, "APPLIED");
  if (reply.status === "STALE") {
    a.unknown = false;
    return mark(s, "REVIEW", "Conditional write refused");
  }
  if (reply.status === "CONFLICT") {
    a.review = true;
    return mark(s, "CONFLICT", "Key reused with different content");
  }
  if (reply.status === "PROCESSING") a.review = true;
  if (reply.status === "DELAY") a.late = s.time + 20;
  log(
    s,
    "Result uncertain",
    reply.status === "PROCESSING" ? "Processing" : "No receipt",
  );
  schedule(s, a);
}
export async function check(s: State, save?: (s: State) => void) {
  const a = last(s);
  if (!a?.unknown || !a.approval || a.status === "CONFLICT") return;
  const { score, until, retries } = constraints(s, a);
  a.next = 0;
  if (s.time >= until) a.review = true;
  if (
    !a.review &&
    score < 30 &&
    s.cap.dedup &&
    a.cap?.dedup &&
    a.attempts <= retries &&
    !s.pending
  ) {
    await execute(s, "Normal", save);
    if (a.unknown && !a.next) {
      a.review = true;
      schedule(s, a);
    }
    return;
  }
  if (!a.deadline) schedule(s, a);
  const currentBudget = budget(score, s.policy, s.cap);
  a.maxChecks = Math.min(a.maxChecks, currentBudget.checks);
  a.deadline = Math.min(a.deadline, until + currentBudget.window);
  if (!s.cap.lookup || a.checks >= a.maxChecks || s.time >= a.deadline) {
    a.review = true;
    a.next = 0;
    log(s, "Manual review", "Monitoring ended");
    return;
  }
  a.checks++;
  const { status } = await crm(s, {
    op: "status",
    key: a.key,
    hash: a.hash,
    fault: s.offline ? "Unavailable" : "Normal",
  });
  log(s, "Status lookup", status);
  if (status === "APPLIED" || status === "CONFLICT")
    return settle(s, a, status);
  if (status === "NOT_APPLIED") {
    settle(s, a, status);
    if (
      last(s) === a &&
      !a.manual &&
      a.status === "NOT_APPLIED" &&
      s.time < until &&
      a.attempts <= retries &&
      score < 80
    )
      await execute(s, "Normal", save);
    return;
  }
  schedule(s, a);
}
export async function advance(
  s: State,
  seconds: number,
  save?: (s: State) => void,
) {
  const end = s.time + seconds;
  for (let count = 0; count < 50; count++) {
    const a = last(s);
    if (!a) break;
    const next = Math.min(a.next || Infinity, a.late || Infinity);
    if (next > end) break;
    s.time = Math.max(s.time, next);
    if (a.late === next) {
      a.late = 0;
      settle(s, a, "APPLIED");
    } else await check(s, save);
  }
  s.time = end;
}
export function manual(s: State, result: string) {
  const a = last(s);
  if (!a?.unknown || a.status === "CONFLICT") return;
  a.manual = result;
  a.review = true;
  log(s, "Reviewer recorded", result + " · awaiting evidence");
}
export function callback(
  s: State,
  key: string,
  hash: string,
  status: string,
  id: string,
) {
  if (!event(s, id, [key, hash, status])) return;
  const a = s.actions.find((x) => x.key === key);
  if (!a || !a.attempts || hash !== a.hash) {
    log(s, "Receipt quarantined", "Unmatched action or payload");
    return;
  }
  if (status === "NOT_APPLIED" && a.attempts > 1) {
    log(
      s,
      "Receipt quarantined",
      "Negative callback may describe an earlier attempt",
      a,
    );
    return;
  }
  if (["APPLIED", "NOT_APPLIED"].includes(status)) settle(s, a, status);
  else if (a.unknown) {
    log(s, "Adapter update", status, a);
    if (!a.next && !a.review) schedule(s, a);
  }
}
export async function scenario(
  name: string,
  mode: Mode = "Hybrid",
  template?: State,
) {
  const s = fresh(mode);
  if (template) {
    s.policy = { ...structuredClone(template.policy), mode };
    s.cap = { ...template.cap };
    s.flags = { ...template.flags };
  }
  s.scenario = name;
  if (template) s.revision = template.revision;
  const i = scenarios.indexOf(name);
  if (i === 11) await approve(s, { version: 99 });
  draft(s, { shipping: "Alexandria" }, "", true);
  await approve(s, { id: "approval-1", reviewed: true });
  if (i === 1)
    await crm(s, {
      op: "external",
      key: "staff",
      patch: { language: "Arabic" },
    });
  if (i === 3) await approve(s, { id: "approval-1", reviewed: true });
  if (i === 5) draft(s, { shipping: "Aswan" });
  if (i === 7) s.time = 86401;
  if (i === 8) s.flags.fraud = true;
  if (i === 15 && last(s).approval) s.time = last(s).approval!.expires - 1;
  if (i === 10 || i === 15) s.offline = true;
  const fault: Fault =
    (
      {
        0: "Timeout after",
        4: "Timeout before",
        6: "Concurrent edit",
        9: "Delayed response",
        13: "Processing",
        14: "Delayed response",
      } as Record<number, Fault>
    )[i] || "Normal";
  await execute(s, fault);
  if (i === 0 && mode === "Blind retry" && last(s).unknown) await execute(s);
  if (i === 14) manual(s, "NOT_APPLIED");
  if (i === 2) {
    for (const shipping of ["Cairo", "Alexandria"]) {
      s.time++;
      draft(s, { shipping }, "", true);
      await approve(s, { reviewed: true });
      await execute(s);
    }
  }
  if (i === 12 && last(s).status === "APPLIED" && s.cap.dedup) {
    const a = last(s),
      patch = { shipping: "Aswan" };
    a.attempts++;
    const r = await crm(s, {
      op: "write",
      key: a.key,
      hash: digest(patch),
      patch,
    });
    mark(s, r.status, "Same key, changed payload");
  }
  await advance(s, i === 15 ? 1800 : 120);
  return inspect(s);
}
