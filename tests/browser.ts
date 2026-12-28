import { invitation, origin } from "./invite.ts";
import { chromium } from "playwright";
import assert from "node:assert/strict";
const browser = await chromium.launch({
  channel: process.env.CHROME ? "chrome" : undefined,
});
try {
  const path = process.env.RELAY_INVITATION_FILE;
  const context = await browser.newContext({
    viewport: { width: 1360, height: 920 },
  });
  const p = await context.newPage();
  p.setDefaultTimeout(18000);
  p.on("pageerror", (e) => console.error(e));
  const click = (name: string) =>
    p.getByRole("button", { name, exact: true }).first().click();
  const wait = (t: string) => p.getByText(t, { exact: true }).first().waitFor();
  if (path) {
    await p.goto(invitation(path).href);
    await p.waitForURL(origin + "/demo");
  } else await p.goto(process.env.BASE || "http://127.0.0.1:3000");
  await click("Run scenario");
  await wait("APPLIED");
  await p.screenshot({ path: "/tmp/relay-ui.png" });
  await click("Compare policies");
  await click("Compare");
  await wait("Final address · Alexandria");
  assert.deepEqual(
    await p.locator(".pair .stats>div:nth-child(3) b").allTextContents(),
    ["1", "2"],
  );
  await click("Policy manager");
  await click("Basic");
  await click("Save new version");
  await wait("Settings saved · v2");
  await click("Approvals");
  await p.getByLabel("shipping", { exact: true }).fill("Luxor");
  await click("Save draft");
  await wait("Action v2");
  await click("Approve");
  await p
    .locator(".tag")
    .filter({ hasText: /^APPROVED$/ })
    .waitFor();
  await click("Execute");
  await p
    .locator(".tag")
    .filter({ hasText: /^APPLIED$/ })
    .waitFor();
  await click("Restore");
  await wait("Action v3");
  await p.reload();
  await click("Approvals");
  await wait("Action v3");
  const second = await p.context().newPage();
  await second.goto(p.url());
  await second.getByRole("button", { name: "Approvals", exact: true }).click();
  await second.getByText("Action v3", { exact: true }).waitFor();
  await p.getByLabel("shipping", { exact: true }).fill("Aswan");
  await click("Save draft");
  await wait("Action v4");
  await second.getByRole("button", { name: "Approve", exact: true }).click();
  await second.getByText(/This view is stale/).waitFor({ timeout: 8000 });
  await second.close();
  await p.setViewportSize({ width: 390, height: 844 });
  for (const t of [
    "Simulation lab",
    "Approvals",
    "Compare policies",
    "Event history",
    "Policy manager",
  ]) {
    await click(t);
    assert.ok(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      t,
    );
  }
  console.log(
    "Scenario, compare, policy, draft, approval, commit, restore, persistence & mobile passed",
  );
} finally {
  await browser.close();
}
