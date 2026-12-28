import { useEffect, useState } from "react";

const hints = [
  "Select Lost response and press Run scenario. Check CRM updates, then open Event history. Running a scenario replaces the current run.",
  "Create a proposal, review the proposed change and follow the available actions. Use the clock to test expiry.",
  "Choose two policies and press Compare. Both simulations run separately from your active proposal.",
  "Read the sequence of decisions and CRM calls. Export the trace before resetting the sandbox.",
  "Adjust the risk rules or CRM capabilities, save the policy and rerun a scenario to see what changed.",
];

export function Reviewer({
  tab,
  go,
}: {
  tab: number;
  go: (i: number) => void;
}) {
  const [mode, setMode] = useState("");
  const [counts, setCounts] = useState<number[]>();
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    const tour = new URLSearchParams(location.search).get("tour");
    if (tour === "team" || tour === "recruiter") setMode(tour);
  }, []);
  useEffect(() => {
    if (mode !== "recruiter") return;
    const controller = new AbortController();
    setCounts(undefined);
    setFailed(false);
    async function compare() {
      const res = await fetch("/api", {
        method: "POST",
        signal: controller.signal,
        headers: {
          "Content-Type": "application/json",
          "X-Workspace": crypto.randomUUID(),
        },
        body: JSON.stringify({
          op: "compare",
          name: "Lost response",
          left: "Hybrid",
          right: "Blind retry",
        }),
      });
      if (!res.ok) throw Error();
      const { pair } = await res.json();
      if (!controller.signal.aborted)
        setCounts(
          pair.map(
            (run: { record: { writes: unknown[] } }) =>
              run.record.writes.length,
          ),
        );
    }
    compare().catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [mode, retry]);
  if (!mode || (mode === "recruiter" && tab !== 0))
    return tab === 0 ? (
      <div className="paths">
        <button onClick={() => setMode("recruiter")}>Quick demo</button>
        <button onClick={() => setMode("team")}>Team walkthrough</button>
      </div>
    ) : null;
  return (
    <section className="review">
      <span className="eyebrow">
        {mode === "team"
          ? "Team walkthrough · " + (tab + 1) + " of 5"
          : "Quick demo · Lost response"}
      </span>
      {mode === "team" ? (
        <p>{hints[tab]}</p>
      ) : (
        <>
          <h2>Did the address change twice?</h2>
          <p>
            The CRM saved a new address, but its reply never arrived. Relay
            checks what happened before trying again. A blind retry sends the
            change a second time.
          </p>
          <p role="status">
            {failed ? (
              "Could not run the comparison."
            ) : counts ? (
              <strong>
                CRM updates · Hybrid {counts[0]} · Blind retry {counts[1]}
              </strong>
            ) : (
              "Running both simulations…"
            )}
          </p>
        </>
      )}
      <div className="paths">
        {failed && mode === "recruiter" && (
          <button onClick={() => setRetry(retry + 1)}>Retry</button>
        )}
        <button
          className="primary"
          onClick={() => {
            if (mode === "recruiter") setMode("team");
            else {
              go((tab + 1) % 5);
              if (tab === 4) setMode("");
            }
            window.scrollTo(0, 0);
          }}
        >
          {mode === "recruiter"
            ? "Explore all tools"
            : tab === 4
              ? "Finish walkthrough"
              : "Next tool"}
        </button>
        <button onClick={() => setMode("")}>Hide guide</button>
      </div>
    </section>
  );
}
