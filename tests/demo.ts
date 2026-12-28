import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { scenarios } from "../core/model.ts";
import { scenario, last } from "../core/engine.ts";
const dir = mkdtempSync(tmpdir() + "/relay-demo-");
process.env.CRM_PORT = "14880";
const srv = spawn(process.execPath, ["crm.ts"], {
  env: { ...process.env, RELAY_DIR: dir },
});
try {
  await new Promise<void>((ok, fail) => {
    srv.stdout.once("data", () => ok());
    srv.once("exit", () => fail(new Error("CRM did not start on 14880")));
  });
  const traces = [];
  for (const [i, name] of scenarios.entries()) {
    const alt = ({ 0: "Blind retry", 1: "Strict", 2: "Content only" } as const)[
      i as 0 | 1 | 2
    ];
    for (const mode of alt ? ["Hybrid" as const, alt] : ["Hybrid" as const]) {
      const s = await scenario(name, mode);
      traces.push({
        scenario: name,
        mode,
        status: last(s).status,
        customer: s.record.data,
        attempts: s.actions.reduce((n, a) => n + a.attempts, 0),
        writes: s.record.writes,
        events: s.events,
      });
    }
  }
  if (process.argv.includes("--json"))
    console.log(JSON.stringify(traces, null, 2));
  else
    console.table(
      traces.map((t) => ({
        scenario: t.scenario,
        mode: t.mode,
        status: t.status,
        address: t.customer.shipping,
        attempts: t.attempts,
        updates: t.writes.filter((w) => !w.key.startsWith("staff")).length,
      })),
    );
} finally {
  srv.kill();
  rmSync(dir, { recursive: true, force: true });
}
