import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
const origin = "https://srv2177286.hstgr.cloud";
const invitation = readFileSync(
  process.env.RELAY_INVITATION_FILE ||
    homedir() + "/.config/djed-relay/invitation.txt",
  "utf8",
).trim();
assert.ok(invitation.startsWith(origin + "/#invite="));
const browser = await chromium.launch({
  channel: process.env.CHROME ? "chrome" : undefined,
});
try {
  const guest = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  const response = await guest.goto(origin);
  assert.equal(response?.status(), 200);
  assert.equal(response?.headers()["www-authenticate"], undefined);
  assert.equal(
    await guest.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  assert.equal(
    (
      await guest.request.post(origin + "/api", { data: { op: "get" } })
    ).status(),
    403,
  );
  assert.equal((await guest.request.get(origin + "/_next/test")).status(), 403);
  await guest.goto(origin + "/demo");
  assert.equal(guest.url(), origin + "/");
  await guest.getByText("Open private demo", { exact: false }).click();
  await guest.locator("#link").fill(origin + "/#invite=" + "a".repeat(64));
  await guest.locator("form button").click();
  await guest
    .locator("#error")
    .filter({ hasText: "could not" })
    .waitFor({ timeout: 5000 });
  console.log(
    "Public page, mobile width, invalid invitation and private routes passed.",
  );
  const invited = await browser.newPage();
  invited.setDefaultTimeout(14000);
  invited.on("pageerror", (e) => console.error(e.message.slice(0, 120)));
  await invited.goto(invitation);
  await invited.waitForURL(origin + "/demo");
  await invited.getByRole("button", { name: "Run scenario" }).click();
  await invited
    .locator(".stats .status")
    .filter({ hasText: "APPLIED" })
    .waitFor();
  assert.equal(
    await invited.locator(".stats>div:nth-child(3) b").innerText(),
    "1",
  );
  assert.ok(
    (await invited.context().cookies()).some(
      (c) => c.name === "relay_session" && c.secure && c.httpOnly,
    ),
  );
  await invited.reload();
  await invited.getByText("Run scenario").waitFor();
  assert.equal(
    (
      await guest.request.post(origin + "/api", { data: { op: "get" } })
    ).status(),
    403,
  );
  console.log(
    "Private invitation, clean URL, protected cookie, Lost response, reload and isolation passed.",
  );
} finally {
  await browser.close();
}
