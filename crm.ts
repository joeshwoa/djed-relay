import { digest } from "./core/identity.ts";
import { createServer } from "node:http";
import { open } from "./core/db.ts";
import { initial, fields } from "./core/model.ts";
import type { RequestCRM, RecordState, Reply } from "./core/model.ts";
const db = open("crm");
// A single synchronous read/check/replace turn per request; no awaits before commit.
function handle(q: RequestCRM): Reply {
  const { space, op, cap, key = "", hash = "", patch = {}, fault, at } = q;
  if (!space || !cap) throw Error();
  if (op === "delete") {
    db.remove(space);
    return { status: "deleted" };
  }
  let r = db.read<RecordState>(space) ?? initial();
  if (op === "inspect") return { status: "trace", record: r };
  if (fault === "Unavailable") return { status: "UNKNOWN" };
  if (op === "read")
    return cap.read
      ? { status: "OK", record: { ...r, writes: [], pending: [] } }
      : { status: "UNKNOWN" };
  const receipt = r.writes.find((w) => w.key === key);
  if (op === "status")
    return {
      status: !cap.lookup
        ? "UNKNOWN"
        : receipt
          ? receipt.hash === hash
            ? "APPLIED"
            : "CONFLICT"
          : r.pending.includes(key)
            ? "PROCESSING"
            : "NOT_APPLIED",
    };
  if (
    !["external", "write"].includes(op) ||
    !key ||
    !Object.keys(patch).length ||
    !Object.keys(patch).every((k) => fields.includes(k as keyof typeof patch))
  )
    throw Error();
  if (op === "write") {
    if (hash !== digest(patch)) return { status: "CONFLICT" };
    if (receipt && cap.dedup)
      return { status: receipt.hash === hash ? "APPLIED" : "CONFLICT" };
    if (fault === "Timeout before") return { status: "DROP" };
    if (fault === "Processing" || r.pending.includes(key)) {
      if (!r.pending.includes(key)) r.pending.push(key);
      db.write(space, r);
      return { status: "PROCESSING" };
    }
    if (fault === "Concurrent edit") {
      const k = Object.keys(patch)[0] as keyof typeof patch;
      r.data[k] = "External edit";
      r.writes.push({
        key: "staff",
        hash: "",
        patch: { [k]: r.data[k] },
        at,
        version: ++r.version,
      });
      db.write(space, r);
    }
    if (
      cap.conditional &&
      ((q.version !== undefined && q.version !== r.version) ||
        Object.entries(q.expected || {}).some(
          ([k, v]) => r.data[k as keyof typeof patch] !== v,
        ))
    )
      return { status: "STALE" };
  }
  Object.assign(r.data, patch);
  r.writes.push({ key, hash, patch, at, version: ++r.version });
  db.write(space, r);
  return {
    status:
      fault === "Timeout after"
        ? "DROP"
        : fault === "Delayed response"
          ? "DELAY"
          : "APPLIED",
  };
}
createServer(async (req, res) => {
  res.setHeader("Content-Type", "application/json");
  if (req.method === "GET") {
    res.end('{"ok":true}');
    return;
  }
  if (
    req.method !== "POST" ||
    req.headers["content-type"] !== "application/json"
  ) {
    res.writeHead(415).end();
    return;
  }
  try {
    let body = "";
    for await (const chunk of req) {
      body += chunk;
      if (body.length > 64000) throw Error();
    }
    const r = handle(JSON.parse(body));
    if (r.status === "DROP") {
      res.destroy();
      return;
    }
    res.end(JSON.stringify(r));
  } catch {
    res.writeHead(400).end("{}");
  }
}).listen(Number(process.env.CRM_PORT || 4000), "127.0.0.1", () =>
  console.log("CRM ready"),
);
