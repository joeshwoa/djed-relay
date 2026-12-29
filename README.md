# Relay — approvals that survive changes and retries

A local, single-reviewer sandbox for customer C-137. Relay separates permission to change a record from evidence that a previous change took effect. All records, staff actions, risk factors and times are synthetic. No API keys or AI service required.

[Open the hosted demo](https://srv2177286.hstgr.cloud/) with your reviewer password, or run it locally without credentials. **Quick demo** compares two retry strategies. **Team walkthrough** introduces all five tools.

![Relay simulation after a lost response](examples/preview.png)

## Run

Use Node.js 24 LTS and npm. From the folder containing package.json:

```sh
npm ci
npm run dev
```

Open http://127.0.0.1:3000. The command starts Next.js and a separate HTTP CRM on 127.0.0.1:4000. Use a current browser. Stop both with Ctrl+C. If needed, set PORT and CRM_PORT to two free ports. Run one application instance per data directory. For a production-mode local demo, stop development first, then run `npm run build` followed by `npm start`.

For a quick, noninteractive evaluation run `npm run demo` after installation. It starts its own temporary CRM on port 14880 and prints 16 scenarios plus three counterfactuals. [Generated traces](examples/traces.json) include the final record, committed CRM writes and workflow events. Regenerate with `node tests/demo.ts --json`. Identifiers change each run.

## Three-minute review

1. Run **Lost response**. The CRM commits the shipping update, then closes the HTTP connection before acknowledging it. Inspect the decision trail and expand CRM evidence. Two write calls share a key and produce one update. The second call returns the stored receipt.
2. Open **Compare policies** and compare Hybrid with Blind retry on that scenario. Each branch starts with its own copy of the same synthetic record. The deliberately unsafe branch retries with a fresh key and no precondition. The address matches, but the version advances twice. This control is confined to isolated comparisons.
3. Select **Unrelated change**, then Hybrid versus Strict. A staff member changes language to Arabic between approval and execution. Hybrid checks the approved shipping field and applies Alexandria. Strict requires the original version and defers for review, leaving Cairo. Both protect the address. Strict also protects dependencies outside the edited fields at the cost of more reviews.
4. Select **Repeated intent**, then Hybrid versus Content only. The requests are Cairo → Alexandria → Cairo → Alexandria. Permanent content deduplication suppresses the third action because its payload matches the first. Hybrid gives the new intent its own key. The two policies leave different addresses.
5. Reset and open **Approvals**. Save a draft, approve it, choose **Timeout after**, then execute. Before advancing time save two edits. The latest draft stays deferred. Advance five seconds to reconcile. Review the refreshed record and approve the latest draft. Restore any revision to create a new revision. Use **Event history → Export trace** before starting another scenario or resetting.
6. In **Policy manager** select Legacy, save, then run **Concurrent change**. The default blocks automatic writes without atomic preconditions. Enable low-risk fallback and replay to observe the risk of overwriting a concurrent edit. Reset restores all default policies.

Scenario runs replace the active run with a fresh synthetic history and reuse configured policy, flags and capabilities. A comparison is isolated and does not replace the active run. Use the clock controls to advance a custom run or press play to tick once per second while the page is open. All times are elapsed seconds in the simulation. Pausing or closing the tab pauses time. Scenarios advance their clock automatically. This is why a complete run can finish immediately.

## Implementation guide

- `app/page.tsx` renders the local dashboard. `app/api/route.ts` validates commands with Zod, serializes requests in a single Next process and persists workflow snapshots. Each browser gets a workspace ID in local storage.
- `core/engine.ts` tracks draft revisions, immutable approval facts, event IDs, actions, deadlines and recovery. `core/risk.ts` holds deterministic policy math. The workflow stores an uncertain attempt before dispatching a manual write. Lookups use the action key. The inspection view reads actual CRM evidence independently and never decides the outcome.
- `crm.ts` runs a separate Node HTTP process. A synchronous check and single SQLite row replacement commit customer data, version and receipt together. Receipt lookup precedes checking the old version, so replay can confirm an already committed update. Conditional writes check expected field values or the entire record version. `core/db.ts` opens separate SQLite files under .data. Set RELAY_DIR to isolate a run.
- A snapshot includes an ordered trace, action and approval facts, simulated clock, customer state and policy changes. Exported traces are for explanation, not an immutable ledger or a production event store.

## Decision rules

**Identity.** A proposal groups revisions. The newest revision is eligible. Restoring old content creates a fresh draft. The action UUID also serves as the CRM idempotency key within its run. A SHA-256 fingerprint covers the customer and sorted field/value pairs, excluding internal notes. Matching payloads alone do not prove duplicate intent. Event IDs suppress redelivery. A changed body with the same event ID is logged as a conflict. A mismatched callback is quarantined. Content changes need approval again. A note-only edit can keep an unattempted semantic approval. Unknown execution defers newer drafts until confirmed.

**Validity.** Time starts at trusted approval time, independent of arrival time. Expiry is exclusive. Effective score s gives round(1440 × 96^(-s/100)) minutes. Grace is max(0, floor(300 × (80 − s)/80)) seconds after expiry for operations started in time. No first write during grace. No rolling extension. The approved and current policies are checked before writes. Stricter timing and retry limits win, increased risk tier or stricter approval requirements require review, and an existing approval cannot gain privileges from relaxed settings.

**Risk.** [Default weights](core/model.ts) are illustrative policy choices, not empirical probabilities. Highest field weight plus context modifiers, capped at 100. Multi-field changes are detected automatically. Other context such as an active dispute or frequent changes is supplied by the simulator. Overrides apply floors or force 100. Blocking outranks review, review outranks permission, and lower-priority rules cannot decrease a floor. The order of explanations is customizable. Scores 0–29 use semantic checks, 30–59 require reconciliation before retry, 60–79 use strict record checks, 80–100 require human approval with zero grace and no automatic write retries. Unrecognized draft field names are quarantined in intakeReviews for manual inspection before they can become executable actions. Missing read capability prevents an approval baseline.

**Recovery.** At most floor((100 − s)/20) additional writes, capped at five, zero for critical. Time and service support may reduce that number. Low-risk uncertain retries require stable deduplication. Otherwise use a status lookup where supported. A confirmed absence permits a fresh check of permission. A matching address alone is insufficient evidence. A manual decision is independent evidence, not authorization for a second write. A matching receipt closes the case. Conflicting evidence is preserved as CONFLICT for human escalation.

**Monitoring.** When permission ends, no more writes. An unresolved action stays under human review. Read-only monitoring is bounded from first uncertainty by min(configured window, 300 + 6s) seconds, at most 900 seconds, and min(configured checks, 4 + floor(s/15)) lookups, at most ten. Earlier checks consume this budget. A processing response never replenishes it. Delay starts at 2 + floor(s/25) seconds, doubles with attempts and checks, doubles again for simulated unavailability and caps at 120 seconds. No lookup capability means no polling. Late receipts can still be recorded after monitoring stops.

## Command API

POST JSON to /api. Optional X-Workspace header selects the run, default local. Use the same header for related commands. The browser uses its own UUID. Responses contain state and risk or a comparison pair. Example with both servers running:

```sh
curl http://127.0.0.1:3000/api -H 'Content-Type: application/json' -d '{"op":"run","name":"Lost response"}'
```

[Command schemas](app/api/route.ts) specify allowed fields. The following are separate request bodies in order, using a fresh API workspace.

```json
[
  {"op":"reset"},
  {"op":"draft","id":"p1","patch":{"shipping":"Alexandria"}},
  {"op":"approve","id":"a1","version":1,"at":0,"reviewed":true},
  {"op":"execute","fault":"Timeout after"},
  {"op":"advance","seconds":5},
  {"op":"get"}
]
```

For an adapter event use op callback, a unique id, the action key and hash from state.actions, and status APPLIED, NOT_APPLIED, PROCESSING or UNKNOWN. Use op compare with name, left and right to compare policies. Use op configure with policy, cap, flags and offline from the current state to edit settings.

## Verification and limits

```sh
npm test
npm run demo
npm run build
```

Tests use a temporary SQLite directory and CRM port 14879. For browser checks with the app running: `npx playwright install chromium` then `npm run e2e`, or `CHROME=1 npm run e2e` with locally installed Chrome. Override BASE for another local port.

This prototype assumes trusted synthetic events and one operator. It has no authentication, signed webhooks, distributed locks or durable background worker. Do not expose it to the Internet or submit real customer data. The CRM fault switch simulates delayed callbacks on virtual time and drops connections for lost receipts. The inspection panel has privileged simulator visibility even if application reads are disabled. The processing fixture deliberately stays unresolved. Manual receipt injection changes workflow evidence only. An escalated conflict remains for external investigation. SQLite run snapshots prioritize reproducibility and simplicity over throughput. Reset starts a fresh workspace state, not a secure erasure of local data.

## Private server deployment

The optional Docker Compose file runs both Node processes inside one container. The CRM stays on container loopback. The web listener is published only on host loopback port 3627. Run `docker compose up -d --build` behind a TLS reverse proxy with access controls. Never expose either raw service as a public endpoint. SQLite files live on the relay-data volume. The container health check probes both services. The included local build does not handle credentials. Keep any proxy secrets outside the source directory.

An approval command requires the displayed revision number in version. The browser additionally sends X-Relay-View to reject a stale tab before it can modify a newer workspace snapshot. This is optimistic concurrency control within one server process, not user authentication.

Run `node tests/matrix.ts` with the local app open to check 48 combinations of scenarios and CRM profiles, hard limits, duplicate writes and simultaneous requests. It uses a separate workspace. The browser test also attempts to approve an obsolete draft from another tab and expects a stale-view warning.

## Public introduction and private demo

The deployment uses a public static page at / and a private lab at /demo. The local Next development server still opens the lab directly. Nginx serves deploy/index.html outside Next, with deploy/relay.conf.template rendered on the server. Use independent random 32-byte hex values for the invitation and cookie. Replace __PASSWORD__ with a random 12-character hexadecimal password. Keep the rendered configuration and invitations out of Git. The URL fragment is exchanged in a same-origin POST, then removed from the browser address. Nginx gates the app, assets and API. The shared access cookie is HttpOnly, Secure and SameSite=Strict. Browser lifetime is 24 hours. This is a reusable bearer invitation, not per-user authentication. Rotate all three values and reload Nginx to invalidate links and sessions. The demo is for trusted reviewers and synthetic data only.

For private deployment tests, set RELAY_INVITATION_FILE to the local path of the private URL text file. Run CHROME=1 node tests/access.ts for the public/private boundary and CHROME=1 npm run e2e for the reviewer journey. No credentials ship with this repository.
