import { z } from "zod";
import { open } from "../../core/db.ts";
import {
  fresh,
  last,
  draft,
  approve,
  execute,
  check,
  advance,
  manual,
  callback,
  scenario,
  viewToken,
  crm,
  inspect,
  risk,
} from "../../core/engine.ts";
import type { State } from "../../core/engine.ts";
import {
  policy,
  profiles,
  effects,
  fields,
  modes,
  faults,
  scenarios,
} from "../../core/model.ts";
const db = open("workflow");
const int = (max: number) => z.number().int().min(0).max(max);
const id = z.string().regex(/^[a-zA-Z0-9_-]{1,90}$/);
const patch = z
  .partialRecord(z.enum(fields), z.string().trim().min(1).max(160))
  .refine((p) => Object.keys(p).length > 0);
const obj = <T extends object, U extends z.ZodType>(model: T, value: U) =>
  z.record(
    z.enum(
      Object.keys(model) as [
        Extract<keyof T, string>,
        ...Extract<keyof T, string>[],
      ],
    ),
    value,
  );
const ruleKeys = Object.keys(policy.rules) as (keyof typeof policy.rules)[];
const settings = z.object({
  weights: obj(policy.weights, int(100)),
  modifiers: obj(policy.modifiers, int(100)),
  rules: obj(policy.rules, z.enum(effects)),
  order: z
    .array(z.enum(ruleKeys))
    .length(ruleKeys.length)
    .refine((a) => new Set(a).size === a.length),
  fallback: z.boolean(),
  mode: z.enum(modes),
  ttl: int(1440).min(15),
  grace: int(300),
  retries: int(5),
  checks: int(10),
  window: int(900),
  backoff: int(120).min(1),
});
const command = z.discriminatedUnion("op", [
  z.object({ op: z.enum(["get", "reset", "check", "reject", "revoke"]) }),
  z.object({
    op: z.literal("draft"),
    patch: z
      .record(
        z.string().regex(/^[A-Za-z][a-zA-Z0-9_]{0,49}$/),
        z.string().trim().min(1).max(160),
      )
      .refine((p) => Object.keys(p).length > 0),
    note: z.string().max(500).optional(),
    newIntent: z.boolean().optional(),
    id: id.optional(),
  }),
  z.object({ op: z.literal("restore"), version: int(100000) }),
  z.object({ op: z.literal("external"), patch }),
  z.object({
    op: z.literal("approve"),
    id: id.optional(),
    version: int(100000).optional(),
    at: int(1e9).optional(),
    reviewed: z.boolean().optional(),
    trusted: z.boolean().optional(),
  }),
  z.object({ op: z.literal("execute"), fault: z.enum(faults).optional() }),
  z.object({
    op: z.literal("callback"),
    id,
    key: id,
    hash: z.string().max(100),
    status: z.enum(["APPLIED", "NOT_APPLIED", "PROCESSING", "UNKNOWN"]),
  }),
  z.object({
    op: z.literal("manual"),
    result: z.enum(["APPLIED", "NOT_APPLIED"]),
  }),
  z.object({ op: z.literal("advance"), seconds: int(604800) }),
  z.object({
    op: z.literal("configure"),
    policy: settings,
    cap: obj(profiles.Modern, z.boolean()),
    flags: obj(fresh().flags, z.boolean()),
    offline: z.boolean(),
  }),
  z.object({
    op: z.literal("run"),
    name: z.enum(scenarios),
    mode: z.enum(modes).optional(),
  }),
  z.object({
    op: z.literal("compare"),
    name: z.enum(scenarios),
    left: z.enum(modes),
    right: z.enum(modes),
  }),
]);
let queue = Promise.resolve();
async function run(input: unknown, workspace: string, expected: string | null) {
  const cmd = command.parse(input);
  let s = db.read<State>(workspace) ?? fresh();
  // Bind a browser decision to the exact run, action and policy it displayed.
  if (expected && expected !== viewToken(s))
    return Response.json(
      { error: "This view is stale. Refresh before deciding." },
      { status: 409 },
    );
  const a = last(s);
  const save = (state: State) => db.write(workspace, state);
  const note = (title: string, detail: string) =>
    s.events.push({
      at: s.time,
      title,
      detail,
      key: a?.key || "",
      revision: s.revision,
    });
  switch (cmd.op) {
    case "compare": {
      const pair = await Promise.all(
        [cmd.left, cmd.right].map((mode) => scenario(cmd.name, mode, s)),
      );
      await Promise.all(pair.map((x) => crm(x, { op: "delete" })));
      return Response.json({ pair });
    }
    case "run":
      s = await scenario(cmd.name, "Hybrid", s);
      break;
    case "reset":
      s = fresh();
      break;
    case "draft": {
      if (cmd.id) {
        const key = "proposal-" + cmd.id,
          body = JSON.stringify([cmd.patch, cmd.note]);
        if (Object.hasOwn(s.seen, key)) {
          note(
            s.seen[key] === body ? "Duplicate ignored" : "Event ID conflict",
            cmd.id,
          );
          break;
        }
        s.seen[key] = body;
      }
      const unknown = Object.keys(cmd.patch).filter(
        (k) => !fields.some((f) => f === k),
      );
      if (unknown.length) {
        s.intakeReviews ??= [];
        s.intakeReviews.push({
          at: s.time,
          fields: unknown,
          id: cmd.id ?? crypto.randomUUID(),
        });
        note(
          "Intake review",
          "Unsupported fields quarantined: " + unknown.join(", "),
        );
        break;
      }
      draft(s, cmd.patch, cmd.note, cmd.newIntent);
      break;
    }
    case "restore": {
      const d = s.drafts.find((x) => x.version === cmd.version);
      if (d) draft(s, d.patch, d.note, true);
      break;
    }
    case "approve":
      if (cmd.version === undefined)
        return Response.json(
          { error: "Approval requires the exact draft version" },
          { status: 400 },
        );
      await approve(s, cmd);
      break;
    case "execute":
      await execute(s, cmd.fault, save);
      break;
    case "check":
      await check(s, save);
      break;
    case "advance":
      await advance(s, cmd.seconds, save);
      break;
    case "manual":
      manual(s, cmd.result);
      break;
    case "callback":
      callback(s, cmd.key, cmd.hash, cmd.status, cmd.id);
      break;
    case "external": {
      const r = await crm(s, {
        op: "external",
        patch: cmd.patch,
        key: "staff-" + crypto.randomUUID(),
      });
      note("External edit", r.status + " " + JSON.stringify(cmd.patch));
      break;
    }
    case "reject":
    case "revoke":
      if (
        a &&
        !a.unknown &&
        a.status !== "APPLIED" &&
        a.status !== "CONFLICT"
      ) {
        a.status = "REJECTED";
        note("REJECTED", cmd.op);
      } else if (a?.unknown) {
        a.review = true;
        a.manual = "REVOKED";
        note("Execution suspended", "Read only");
      }
      break;
    case "configure":
      if (cmd.policy.mode !== "Hybrid")
        return Response.json(
          { error: "Alternative modes are isolated comparisons only" },
          { status: 400 },
        );
      s.policy = cmd.policy;
      s.cap = cmd.cap;
      s.flags = cmd.flags;
      s.offline = cmd.offline;
      s.revision++;
      note(
        "Settings changed",
        JSON.stringify({
          policy: s.policy,
          flags: s.flags,
          cap: s.cap,
          offline: s.offline,
        }),
      );
      break;
  }
  await inspect(s);
  save(s);
  return Response.json({ state: s, risk: risk(s) });
}
export async function POST(req: Request) {
  if (
    !req.headers.get("content-type")?.startsWith("application/json") ||
    Number(req.headers.get("content-length")) > 64000
  )
    return new Response(null, { status: 415 });
  const workspace = id.safeParse(req.headers.get("x-workspace") || "local");
  if (!workspace.success) return new Response(null, { status: 400 });
  const data = await req.json().catch(() => null);
  const work = queue.then(() =>
    run(data, workspace.data, req.headers.get("x-relay-view")),
  );
  queue = work.then(
    () => {},
    () => {},
  );
  return work.catch((e) => {
    if (!(e instanceof z.ZodError)) console.error(e);
    return Response.json(
      {
        error:
          e instanceof z.ZodError
            ? e.issues[0].path.join(".") + " " + e.issues[0].message
            : "Unexpected workflow error",
      },
      { status: e instanceof z.ZodError ? 400 : 500 },
    );
  });
}
