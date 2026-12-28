import { chromium } from "playwright";
import assert from "node:assert/strict";
import { invitation } from "./invite.ts";
const browser = await chromium.launch({
  channel: process.env.CHROME ? "chrome" : undefined,
});
try {
  for (const tour of ["recruiter", "team"]) {
    const path = process.env.RELAY_INVITATION_FILE;
    const url = path ? invitation(path) : new URL("http://127.0.0.1:3000");
    url.searchParams.set("tour", tour);
    const p = await browser.newPage({ viewport: { width: 320, height: 640 } });
    p.setDefaultTimeout(9000);
    await p.goto(url.href);
    if (tour === "recruiter") {
      await p.getByText("CRM updates · Hybrid 1 · Blind retry 2").waitFor();
      assert.equal(new URL(p.url()).hash, "");
      await p.getByText("Explore all tools").click();
    }
    for (let i = 1; i <= 5; i++) {
      await p.getByText("Team walkthrough · " + i + " of 5").waitFor();
      if (i === 1) {
        await p.getByText("Run scenario", { exact: true }).click();
        await p.locator(".stats").getByText("APPLIED").first().waitFor();
      }
      for (const width of [320, 390, 667, 768, 841, 1100, 1920]) {
        await p.setViewportSize({ width, height: width === 667 ? 375 : 800 });
        assert.ok(
          await p.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
          tour + " " + i + " " + width,
        );
      }
      await p.getByText(i === 5 ? "Finish walkthrough" : "Next tool").click();
    }
    await p.getByText("Quick demo", { exact: true }).click();
    await p.getByText("CRM updates · Hybrid 1 · Blind retry 2").waitFor();
    await p.locator(".stats").getByText("APPLIED").first().waitFor();
    await p.close();
    console.log(tour, "passed");
  }
} finally {
  await browser.close();
}
