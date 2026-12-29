"use client";
import { useEffect, useState, useRef } from "react";
import { Reviewer } from "./reviewer";
import {
  Activity,
  House,
  LogOut,
  FilePenLine,
  Save,
  UserRoundPen,
  X,
  Undo2,
  Database,
  Repeat2,
  SearchCheck,
  CircleCheck,
  ArrowUpRight,
  ArrowUp,
  Check,
  Clock3,
  FlaskConical,
  GitCompareArrows,
  Layers,
  PanelTop,
  Play,
  Plus,
  RefreshCcw,
  SlidersHorizontal,
  Workflow,
  ArrowRight,
  FileClock,
  ShieldCheck,
  Download,
  Pause,
  ChevronRight,
} from "lucide-react";
import type { State } from "../core/engine";
import {
  fields,
  profiles,
  scenarios,
  faults,
  modes,
  effects,
  policy,
  seed,
} from "../core/model";
import type { Patch, Field, Policy } from "../core/model";
import { viewToken } from "../core/model";
import { evaluate } from "../core/risk";
import "./style.css";
const tabs = [
  "Simulation lab",
  "Approvals",
  "Compare policies",
  "Event history",
  "Policy manager",
];
const icons = [
  FlaskConical,
  PanelTop,
  GitCompareArrows,
  FileClock,
  SlidersHorizontal,
];
const clock = (n: number) =>
  [Math.floor(n / 3600), Math.floor(n / 60) % 60, n % 60]
    .map((x) => String(x).padStart(2, "0"))
    .join(":");
const show = (o: object) =>
  Object.entries(o)
    .map(([k, v]) => k + " → " + v)
    .join(" · ");
const description = [
  "CRM saves the change, but the reply never arrives.",
  "A teammate changes the language before the address update.",
  "The same address is requested again after a reversal.",
  "The same approval arrives twice.",
  "Connection drops before the CRM writes.",
  "A material change invalidates approval.",
  "Another writer intervenes during execution.",
  "The first attempt starts too late.",
  "A new fraud alert changes the decision.",
  "Confirmation arrives twenty seconds later.",
  "The service stays offline during recovery.",
  "An approval arrives before its proposal.",
  "A key is reused for a different address.",
  "The CRM keeps reporting processing.",
  "A late receipt contradicts a reviewer.",
  "Time passes beyond the recovery window.",
];
function Timeline({ s }: { s: State }) {
  return (
    <div className="timeline">
      {s.events.length === 0 && (
        <p>Run a scenario or create a proposal to see decisions here.</p>
      )}
      {s.events.map((e, i) => (
        <div className="event" key={i}>
          <time>{clock(e.at)}</time>
          <i
            className={
              /APPLIED|APPROVED/.test(e.title)
                ? "success"
                : /UNKNOWN|uncertain|CONFLICT|REVIEW/.test(e.title)
                  ? "warn"
                  : ""
            }
          />
          <div>
            <strong>{e.title}</strong>
            <small>{e.detail}</small>
            <em>
              Policy v{e.revision} · {e.key.slice(0, 8)}
            </em>
          </div>
        </div>
      ))}
    </div>
  );
}
function Stats({ s }: { s: State }) {
  const a = s.actions.at(-1);
  return (
    <div className="stats">
      {[
        ["Outcome", a?.status || "READY"],
        ["Write attempts", s.actions.reduce((n, x) => n + x.attempts, 0)],
        [
          "CRM updates",
          s.record.writes.filter((w) => !w.key.startsWith("staff")).length,
        ],
        ["Status checks", s.actions.reduce((n, x) => n + x.checks, 0)],
      ].map(([k, v], index) => (
        <div key={k}>
          <small>
            {
              [
                <CircleCheck size={15} />,
                <Repeat2 size={15} />,
                <Database size={15} />,
                <SearchCheck size={15} />,
              ][index]
            }
            {k}
          </small>
          <b className={k === "Outcome" ? "status" : ""}>{v}</b>
        </div>
      ))}
    </div>
  );
}
function Diagram() {
  return (
    <svg
      className="diagram"
      viewBox="0 0 340 150"
      fill="none"
      aria-hidden="true"
    >
      <defs>
        <pattern id="dots" width="12" height="12" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill="#235947" opacity=".22" />
        </pattern>
      </defs>
      <rect width="340" height="150" fill="url(#dots)" />
      <g stroke="#406645" strokeWidth="1.6">
        <path
          d="M0 74H330M30 20H92Q106 20 106 34V115Q106 129 120 129H297M206 74V34Q206 20 221 20H330"
          strokeDasharray="4 4"
        />
        <path d="M16 120H55Q70 120 70 105V88Q70 74 84 74H260Q273 74 273 60V20" />
      </g>
      {[
        [70, 74],
        [106, 20],
        [206, 74],
        [273, 20],
        [273, 129],
      ].map(([x, y]) => (
        <circle
          key={x + "-" + y}
          cx={x}
          cy={y}
          r="6"
          fill="#f8ffdf"
          stroke="#224936"
          strokeWidth="2"
        />
      ))}
      <rect x="127" y="44" width="60" height="60" rx="16" fill="#153e32" />
      <path
        d="M157 57L173 63V74Q173 86 157 93Q141 86 141 74V63Z"
        stroke="#d4f688"
        strokeWidth="2"
      />
      <path d="M149 74L155 80L166 68" stroke="#d4f688" strokeWidth="3" />
    </svg>
  );
}
function Config({ s, save }: { s: State; save: (v: object) => void }) {
  const [p, set] = useState(s.policy),
    [cap, C] = useState(s.cap),
    [flags, F] = useState(s.flags),
    [off, O] = useState(s.offline);
  return (
    <>
      <section>
        <div className="row">
          <h2>Policy v{s.revision}</h2>
          <button
            className="primary"
            onClick={() => save({ policy: p, cap, flags, offline: off })}
          >
            Save new version
          </button>
        </div>
        <p>
          Changes apply to the active workspace and future simulations. Existing
          approvals keep the stricter constraints.
        </p>
        <h3>CRM capabilities</h3>
        <div className="row">
          {Object.entries(profiles).map(([k, v]) => (
            <button key={k} onClick={() => C(v)}>
              {k}
            </button>
          ))}
        </div>
        <div className="row">
          {Object.entries(cap).map(([k, v]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={v}
                onChange={() => C({ ...cap, [k]: !v })}
              />
              {k}
            </label>
          ))}
          <label>
            <input type="checkbox" checked={off} onChange={() => O(!off)} />
            Offline writes & checks
          </label>
        </div>
        <label>
          <input
            type="checkbox"
            checked={p.fallback}
            onChange={() => set({ ...p, fallback: !p.fallback })}
          />
          Allow low-risk fallback without atomic protection
        </label>
        <h3>Customer context</h3>
        <div className="row">
          {Object.entries(flags).map(([k, v]) => (
            <label key={k}>
              <input
                type="checkbox"
                checked={v}
                onChange={() => F({ ...flags, [k]: !v })}
              />
              {k}
            </label>
          ))}
        </div>
      </section>
      <section>
        <h2>Override priority</h2>
        <p>
          Block always wins over review. Reorder score rules to change
          explanation order. The highest floor wins.
        </p>
        {p.order.map((k, i) => (
          <div className="line" key={k}>
            <b>{k}</b>
            <select
              aria-label={k + " rule"}
              value={p.rules[k]}
              onChange={(e) =>
                set({ ...p, rules: { ...p.rules, [k]: e.target.value } })
              }
            >
              {effects.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </select>
            <button
              disabled={!i}
              aria-label={"Move " + k + " up"}
              className="move-rule"
              onClick={() => {
                const order = [...p.order];
                order.splice(i, 1);
                order.splice(i - 1, 0, k);
                set({ ...p, order });
              }}
            >
              <ArrowUp size={16} />
            </button>
          </div>
        ))}
      </section>
      {(["weights", "modifiers"] as const).map((group) => (
        <section key={group}>
          <h2>{group === "weights" ? "Field weights" : "Context modifiers"}</h2>
          <div className="numbers">
            {Object.entries(p[group]).map(([k, v]) => (
              <label key={k}>
                {k}
                <input
                  type="number"
                  min="0"
                  max="100"
                  value={v}
                  onChange={(e) =>
                    set({
                      ...p,
                      [group]: { ...p[group], [k]: Number(e.target.value) },
                    })
                  }
                />
              </label>
            ))}
          </div>
        </section>
      ))}
      <section>
        <h2>Limits</h2>
        <p>
          TTL in minutes. Grace, window and backoff in seconds. Values cannot
          exceed hard limits.
        </p>
        <div className="numbers">
          {(
            ["ttl", "grace", "retries", "checks", "window", "backoff"] as const
          ).map((k) => (
            <label key={k}>
              {k} ≤ {policy[k]}
              <input
                type="number"
                min="0"
                max={policy[k]}
                value={p[k]}
                onChange={(e) => set({ ...p, [k]: Number(e.target.value) })}
              />
            </label>
          ))}
        </div>
        <button
          className="primary"
          onClick={() => save({ policy: p, cap, flags, offline: off })}
        >
          Save settings
        </button>
      </section>
    </>
  );
}
export default function Page() {
  const [s, S] = useState<State>(),
    [tab, T] = useState(0),
    [name, N] = useState(scenarios[0]),
    [left, L] = useState<string>("Hybrid"),
    [right, R] = useState<string>("Blind retry"),
    [pair, P] = useState<State[]>([]),
    [busy, B] = useState(false),
    [msg, M] = useState(""),
    [patch, D] = useState<Patch>({ shipping: "Alexandria" }),
    [note, H] = useState(""),
    [fault, G] = useState<string>("Normal"),
    [auto, A] = useState(false),
    [field, K] = useState<Field>("language");
  const [hosted, setHosted] = useState(false);
  const lock = useRef(false);
  async function send(op: string, options: object = {}) {
    if (lock.current) return;
    lock.current = true;
    B(true);
    M("");
    try {
      const workspace =
        localStorage.relayId ?? (localStorage.relayId = crypto.randomUUID());
      const res = await fetch("/api", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Workspace": workspace,
          ...(s && !["get", "advance", "compare"].includes(op)
            ? { "X-Relay-View": viewToken(s) }
            : {}),
        },
        body: JSON.stringify({ op, ...options }),
      });
      const data = await res.json();
      if (!res.ok) throw Error(data.error);
      if (data.pair) P(data.pair);
      else {
        S(data.state);
        if (op === "configure") P([]);
        if (op === "run") {
          D(data.state.drafts.at(-1)?.patch || { shipping: "Alexandria" });
          H("");
          A(false);
        }
      }
      if (op === "configure") M("Settings saved · v" + data.state.revision);
      if (op === "reset") {
        P([]);
        A(false);
        D({ shipping: "Alexandria" });
        H("");
        G("Normal");
      }
    } catch (e) {
      M(String(e));
    } finally {
      B(false);
      lock.current = false;
    }
  }
  useEffect(() => {
    setHosted(location.pathname === "/demo");
    function restore(e: PageTransitionEvent) {
      if (e.persisted && location.pathname === "/demo") location.reload();
    }
    window.addEventListener("pageshow", restore);
    void send("get");
    return () => window.removeEventListener("pageshow", restore);
  }, []);
  useEffect(() => {
    if (auto) {
      const t = setInterval(() => void send("advance", { seconds: 1 }), 1000);
      return () => clearInterval(t);
    }
  }, [auto]);
  if (!s) return <main>{msg || "Opening Relay…"}</main>;
  const a = s.actions.at(-1),
    r = evaluate(a?.patch || patch, s.flags, s.policy);
  const scenarioSelect = (
    <select
      aria-label="Scenario"
      value={name}
      onChange={(e) => {
        N(e.target.value);
        P([]);
        R(
          e.target.value === "Repeated intent"
            ? "Content only"
            : e.target.value === "Lost response"
              ? "Blind retry"
              : "Strict",
        );
      }}
    >
      {scenarios.map((x, i) => (
        <option key={x} value={x}>
          {String(i + 1).padStart(2, "0")} · {x}
        </option>
      ))}
    </select>
  );
  const timeline = (
    <section>
      <div className="row">
        <Activity />
        <h2>Decision trail</h2>
        <span className="tag">{s.events.length} events</span>
      </div>
      <Timeline s={s} />
    </section>
  );
  const customer = (
    <section>
      <div className="row">
        <div className="avatar">NH</div>
        <div>
          <h2>{s.record.data.name}</h2>
          <small>Customer C-137 · v{s.record.version}</small>
        </div>
      </div>
      {fields.slice(0, 5).map((k) => (
        <div className="line" key={k}>
          <small>{k}</small>
          <strong>{s.record.data[k]}</strong>
        </div>
      ))}
      <details>
        <summary>CRM evidence · {s.record.writes.length} writes</summary>
        <pre>{JSON.stringify(s.record, null, 2)}</pre>
      </details>
    </section>
  );
  const risk = (
    <section>
      <div className="row">
        <ShieldCheck />
        <h2>Risk analysis</h2>
      </div>
      <div className="score">
        {r.score}
        <small>/ 100 · {r.label}</small>
      </div>
      <div className="bar">
        <i
          style={{
            width: r.score + "%",
            background: r.tier >= 2 ? "#de794e" : "",
          }}
        />
      </div>
      {r.reasons.map((x) => (
        <p key={x}>{x}</p>
      ))}
      <small>
        TTL {r.ttl / 60} min · Grace {r.grace}s · ≤ {r.retries} retries
      </small>
    </section>
  );
  return (
    <div className="shell">
      <aside>
        <div className="brandbar">
          <div className="logo">
            <Workflow size={30} />
            Relay
          </div>
          {hosted && (
            <div className="exit-actions">
              <a href="/">
                <House size={15} />
                Home
              </a>
              <form method="post" action="/logout">
                <button type="submit">
                  <LogOut size={15} />
                  Sign out
                </button>
              </form>
            </div>
          )}
        </div>
        <span className="eyebrow">Workspace</span>
        <nav>
          {tabs.map((t, i) => {
            const Icon = icons[i];
            return (
              <button
                key={t}
                aria-label={t}
                aria-current={tab === i ? "page" : undefined}
                className={tab === i ? "active" : ""}
                onClick={() => T(i)}
              >
                <Icon size={18} />
                <span className="full-tab">{t}</span>
                <span className="short-tab">
                  {["Lab", "Approvals", "Compare", "History", "Policy"][i]}
                </span>
              </button>
            );
          })}
        </nav>
        <footer>
          <Layers size={20} />
          <div>
            Practice sandbox<small>Policy version {s.revision}</small>
          </div>
        </footer>
      </aside>
      <main>
        <header>
          <div className="row">
            <span className="dot" />
            Sandbox <ChevronRight size={14} />
            {tabs[tab]}
          </div>
          <div className="row">
            <Clock3 size={16} />
            <time>{clock(s.time)}</time>
            <button
              onClick={() => {
                if (
                  confirm(
                    "Start a clean sandbox? Export your current trace first if needed.",
                  )
                )
                  send("reset");
              }}
            >
              <RefreshCcw size={14} />
              Reset
            </button>
          </div>
        </header>
        <div className="body">
          <div className="row title">
            <h1>{tabs[tab]}</h1>
            {tab !== 1 && (
              <button onClick={() => T(1)}>
                <Plus size={16} />
                New proposal
              </button>
            )}
          </div>
          {msg && <p role="alert">{msg}</p>}
          <Reviewer tab={tab} go={T} />
          {tab === 0 && (
            <>
              <section className="hero">
                <Diagram />
                <div>
                  <span className="eyebrow">Scenario runner</span>
                  <h2>{name}</h2>
                  <p>{description[scenarios.indexOf(name)]}</p>
                  <div className="row">
                    {scenarioSelect}
                    <button
                      className="primary"
                      disabled={busy}
                      onClick={() => send("run", { name })}
                    >
                      <Play size={15} fill="currentColor" />
                      Run scenario
                    </button>
                  </div>
                </div>
              </section>
              <div className="row">
                <h3>
                  {s.scenario} · {a ? "Run results" : "No active run"}
                </h3>
                <button className="link" onClick={() => T(2)}>
                  Compare policies <ArrowUpRight size={15} />
                </button>
              </div>
              <Stats s={s} />
            </>
          )}
          {(tab === 0 || tab === 1) && (
            <section className="row toolbar">
              <Clock3 size={17} />
              <strong>Virtual clock</strong>
              <time>{clock(s.time)}</time>
              <button aria-label="Toggle clock" onClick={() => A(!auto)}>
                {auto ? <Pause size={14} /> : <Play size={14} />}
              </button>
              {[5, 60, 3600, 86400].map((n, i) => (
                <button key={n} onClick={() => send("advance", { seconds: n })}>
                  +{["5s", "1m", "1h", "1d"][i]}
                </button>
              ))}
            </section>
          )}
          {tab === 0 && (
            <div className="columns">
              <div>{timeline}</div>
              <div>
                {customer}
                {risk}
              </div>
            </div>
          )}
          {tab === 1 && (
            <div className="columns">
              <div>
                <section>
                  <div className="row">
                    <h2 className="with-icon">
                      <FilePenLine size={19} />
                      Proposed changes
                    </h2>
                    <span className="tag">C-137</span>
                  </div>
                  <p>
                    Choose fields and enter their new values. Preview risk:{" "}
                    {evaluate(patch, s.flags, s.policy).score}/100.
                  </p>
                  {(Object.keys(patch) as Field[]).map((k) => (
                    <div className="line edit-field" key={k}>
                      <div>
                        <b>{k}</b>
                        <small>{s.record.data[k]}</small>
                      </div>
                      <input
                        aria-label={k}
                        value={patch[k]}
                        onChange={(e) => D({ ...patch, [k]: e.target.value })}
                      />
                      <button
                        aria-label={"Remove " + k}
                        onClick={() => {
                          let d = { ...patch };
                          delete d[k];
                          D(d);
                        }}
                      >
                        <X size={16} />
                      </button>
                    </div>
                  ))}
                  <div className="row">
                    <select
                      value={field}
                      aria-label="Field"
                      onChange={(e) => K(e.target.value as Field)}
                    >
                      {fields.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                    <button
                      onClick={() =>
                        D({ ...patch, [field]: patch[field] ?? seed[field] })
                      }
                    >
                      <Plus size={16} />
                      Add field
                    </button>
                  </div>
                  <input
                    className="wide"
                    placeholder="Internal note"
                    value={note}
                    onChange={(e) => H(e.target.value)}
                  />
                  <div className="row">
                    <button
                      className="primary"
                      onClick={() => send("draft", { patch, note })}
                    >
                      <Save size={16} />
                      Save draft
                    </button>
                    <button onClick={() => send("external", { patch })}>
                      <UserRoundPen size={16} />
                      Simulate staff edit
                    </button>
                  </div>
                  {s.drafts.map((d) => (
                    <div className="line" key={d.version}>
                      <small>
                        v{d.version} · {show(d.patch)} {d.note}
                      </small>
                      <button
                        onClick={() => {
                          D(d.patch);
                          H(d.note);
                          send("restore", { version: d.version });
                        }}
                      >
                        Restore
                      </button>
                    </div>
                  ))}
                </section>
                {a && (
                  <section>
                    <div className="row">
                      <h2>Action v{a.version}</h2>
                      <span className="tag">{a.status}</span>
                    </div>
                    <p>
                      {show(a.patch)} · {a.note}
                    </p>
                    {s.pending && (
                      <p>Latest draft deferred until this action settles.</p>
                    )}
                    <div className="row">
                      <button
                        className="primary"
                        disabled={s.pending || a.unknown}
                        onClick={() =>
                          send("approve", {
                            reviewed: true,
                            version: a.version,
                          })
                        }
                      >
                        <Check size={15} />
                        Approve
                      </button>
                      <button onClick={() => send("reject")}>
                        <Undo2 size={16} />
                        Reject / revoke
                      </button>
                    </div>
                    {a.approval && (
                      <p>
                        Approved {clock(a.approval.at)} · Expires{" "}
                        {clock(a.approval.expires)} · Grace ends{" "}
                        {clock(a.approval.until)}
                      </p>
                    )}
                    <div className="row">
                      <select
                        aria-label="Fault"
                        value={fault}
                        onChange={(e) => G(e.target.value)}
                      >
                        {faults.map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                      <button
                        className="primary"
                        onClick={() => send("execute", { fault })}
                      >
                        Execute <ArrowRight size={15} />
                      </button>
                    </div>
                    {a.unknown && (
                      <>
                        <p>
                          {a.review
                            ? "Manual review open"
                            : "Awaiting confirmation"}{" "}
                          ·{" "}
                          {a.next
                            ? "Next check " + clock(a.next)
                            : "No scheduled checks"}
                        </p>
                        <div className="row">
                          <button onClick={() => send("check")}>
                            Check now
                          </button>
                          {["APPLIED", "NOT_APPLIED"].map((result) => (
                            <button
                              key={result}
                              onClick={() => send("manual", { result })}
                            >
                              Record {result}
                            </button>
                          ))}
                        </div>
                      </>
                    )}
                    {a.unknown && (
                      <details>
                        <summary>Inject a late CRM receipt</summary>
                        <p>
                          Simulated evidence only. This does not write to the
                          CRM.
                        </p>
                        <div className="row">
                          {["APPLIED", "NOT_APPLIED"].map((status) => (
                            <button
                              key={status}
                              onClick={() =>
                                send("callback", {
                                  key: a.key,
                                  hash: a.hash,
                                  id: crypto.randomUUID(),
                                  status,
                                })
                              }
                            >
                              {status}
                            </button>
                          ))}
                        </div>
                      </details>
                    )}
                    <p>
                      {s.events.at(-1)?.title} · {s.events.at(-1)?.detail}
                    </p>
                  </section>
                )}
                {timeline}
              </div>
              <div>
                {risk}
                {customer}
              </div>
            </div>
          )}
          {tab === 2 && (
            <>
              <section>
                <h2>Same events, different decisions</h2>
                <p>
                  Try Unrelated change with Strict, Repeated intent with Content
                  only, or Lost response with Blind retry. Blind retry uses a
                  new key in an isolated simulation.
                </p>
                <div className="row">
                  {scenarioSelect}
                  {[left, right].map((v, i) => (
                    <select
                      key={i}
                      aria-label={i ? "Right policy" : "Left policy"}
                      value={v}
                      onChange={(e) => {
                        (i ? R : L)(e.target.value);
                        P([]);
                      }}
                    >
                      {modes.map((x) => (
                        <option key={x}>{x}</option>
                      ))}
                    </select>
                  ))}
                  <button
                    className="primary"
                    disabled={left === right || busy}
                    onClick={() => send("compare", { name, left, right })}
                  >
                    <GitCompareArrows size={16} />
                    Compare
                  </button>
                </div>
              </section>
              <div className="pair">
                {pair.map((x) => (
                  <div key={x.space}>
                    <section>
                      <h2>{x.policy.mode}</h2>
                      <p>Final address · {x.record.data.shipping}</p>
                      <Stats s={x} />
                      <Timeline s={x} />
                    </section>
                  </div>
                ))}
              </div>
            </>
          )}
          {tab === 3 && (
            <>
              <div className="row">
                <button
                  onClick={() => {
                    const link = document.createElement("a");
                    link.href = URL.createObjectURL(
                      new Blob([JSON.stringify(s, null, 2)], {
                        type: "application/json",
                      }),
                    );
                    link.download = "relay-trace.json";
                    link.click();
                    URL.revokeObjectURL(link.href);
                  }}
                >
                  <Download size={16} />
                  Export trace
                </button>
              </div>
              <div className="columns">
                {timeline}
                <div>
                  {customer}
                  <section>
                    <details>
                      <summary>Raw workflow state</summary>
                      <pre>{JSON.stringify(s, null, 2)}</pre>
                    </details>
                  </section>
                </div>
              </div>
            </>
          )}
          {tab === 4 && (
            <Config
              key={s.space + "-" + s.revision}
              s={s}
              save={(o) => send("configure", o)}
            />
          )}
        </div>
      </main>
    </div>
  );
}
