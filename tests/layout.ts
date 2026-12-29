import { chromium } from "playwright";
import assert from "node:assert/strict";
import { invitation, origin } from "./invite.ts";
const browser = await chromium.launch({
  channel: process.env.CHROME ? "chrome" : undefined,
});
try {
  const page = await browser.newPage();
  const path = process.env.RELAY_INVITATION_FILE;
  if (path) {
    await page.goto(invitation(path).href);
    await page.waitForURL(origin + "/demo");
  } else await page.goto("http://127.0.0.1:3000");
  await page.locator("nav").waitFor();
  const sizes = [
    320, 344, 360, 375, 390, 412, 430, 480, 568, 750, 768, 840, 841, 850, 900,
    1000, 1001, 1024, 1360, 1920, 2560,
  ];
  for (const tab of [
    "Simulation lab",
    "Approvals",
    "Compare policies",
    "Event history",
    "Policy manager",
  ]) {
    await page.getByRole("button", { name: tab, exact: true }).first().click();
    for (const width of sizes) {
      await page.setViewportSize({ width, height: width === 568 ? 320 : 850 });
      const problems = await page.evaluate(() => {
        const bad: string[] = [];
        if (document.documentElement.scrollWidth > innerWidth)
          bad.push("overflow");
        for (const el of document.querySelectorAll("nav button")) {
          if (el.scrollWidth > el.clientWidth + 1)
            bad.push(el.textContent || "nav");
        }
        for (const el of document.querySelectorAll("select")) {
          const css = getComputedStyle(el);
          if (
            parseFloat(css.paddingRight) < 36 ||
            css.appearance !== "none" ||
            !css.backgroundPosition.includes("12px")
          )
            bad.push("arrow " + css.backgroundPosition);
        }
        return bad;
      });
      assert.deepEqual(problems, [], tab + " " + width + " " + problems.join());
    }
  }
  console.log("All five tabs passed at 21 widths");
} finally {
  await browser.close();
}
