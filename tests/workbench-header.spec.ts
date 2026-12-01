import { expect, test } from "./fixtures/browser";
import board from "./fixtures/abc123.bodealer.json";

for (const theme of ["light", "dark"] as const) {
  for (const width of [1536, 1425, 1024, 390]) {
    test(`header and panel alignment stay consistent at ${width}px in ${theme}`, async ({
      page,
    }, info) => {
      await page.setViewportSize({ width, height: 1100 });
      await page.setExtraHTTPHeaders({ "x-forwarded-for": info.testId });
      await page.emulateMedia({ colorScheme: theme });
      await page.goto("/boards/new");
      await page.locator('input[type="file"]').setInputFiles({
        name: "header.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(board)),
      });
      let taskStatus = "running";
      await page.route("**/api/tasks/*", (route) =>
        route.fulfill({
          json: {
            status: taskStatus,
            resultText: Array.from(
              { length: 500 },
              (_, i) => `Walrus line ${i}`,
            ).join("\n"),
          },
        }),
      );
      const header = page.locator("main header").first();
      const primary = header.locator('button[type="submit"]');
      const actions = primary.locator("..");
      const originalBox = (await primary.boundingBox())!;
      const originalBackground = await primary.evaluate(
        (el) => getComputedStyle(el).backgroundColor,
      );
      async function checkToolbar(state: string) {
        await page.mouse.move(0, 0);
        await expect(actions.locator("button:visible")).toHaveText([
          ...(state === "running" ? ["Cancel task"] : []),
          state === "initial" ? "Run analysis▶" : "Run again↻",
          "View config",
          "Load",
          "Save",
          "Clear",
        ]);
        const box = (await primary.boundingBox())!;
        expect(box.width).toBeCloseTo(originalBox.width, 0);
        expect(box.height).toBeCloseTo(originalBox.height, 0);
        expect(
          await primary.evaluate((el) => getComputedStyle(el).backgroundColor),
        ).toBe(originalBackground);
        if (width > 900) {
          expect(box.x).toBeCloseTo(originalBox.x, 0);
          expect(box.y).toBeCloseTo(originalBox.y, 0);
          const bounds = await actions
            .locator("button:visible")
            .evaluateAll((elements) =>
              elements.map((el) => {
                const r = el.getBoundingClientRect();
                return { top: r.top, right: r.right };
              }),
            );
          expect(new Set(bounds.map((b) => Math.round(b.top))).size).toBe(1);
          expect(box.width).toBeLessThan(
            (await actions.boundingBox())!.width / 2,
          );
        }
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        await page.screenshot({
          path: `artifacts/workbench/header-${state}-${theme}-${width}.png`,
          fullPage: true,
        });
      }
      async function checkPanels() {
        if (width <= 760) return;
        const setup = (await page.locator(".analysis-setup").boundingBox())!;
        const results = (await page.locator(".results-panel").boundingBox())!;
        expect(Math.abs(setup.y - results.y)).toBeLessThan(2);
        expect(
          Math.abs(setup.y + setup.height - results.y - results.height),
        ).toBeLessThan(2);
        const bottom = (await page
          .locator(".analysis-setup")
          .getByRole("button", { name: "Run again", exact: true })
          .boundingBox())!;
        expect(setup.y + setup.height - bottom.y - bottom.height).toBeCloseTo(
          17,
          0,
        );
        const console = page.locator(".walrus-console").first();
        expect(
          await console.evaluate((el) => el.scrollHeight > el.clientHeight),
        ).toBe(true);
      }
      await checkToolbar("initial");
      await primary.click();
      await expect(
        page.getByRole("heading", {
          name: "Analysis in progress",
          exact: true,
        }),
      ).toBeVisible();
      await expect(primary).toBeDisabled();
      await expect(
        header.getByRole("button", { name: "Cancel task", exact: true }),
      ).toBeVisible();
      // Reproduce the broad rules from the historical development chunk,
      // loaded after the current stylesheet as can happen during hot updates.
      const legacyCss = await page.evaluate(() => {
        const root = document.querySelector('[data-mode="workbench"]')!;
        const mode = CSS.escape(root.classList[1]);
        const run = CSS.escape(
          root.querySelector('header button[type="submit"]')!.classList[0],
        );
        const form = CSS.escape(
          document.querySelector(".analysis-setup")!.parentElement!
            .classList[0],
        );
        return `.${mode} .${run} { width: 100%; flex-basis: auto; } .${mode} .${form} { align-items: start; }`;
      });
      await page.addStyleTag({ content: legacyCss });
      await checkToolbar("running");
      await checkPanels();
      taskStatus = "completed";
      await expect(
        page.getByRole("heading", { name: "Analysis complete", exact: true }),
      ).toBeVisible();
      await expect(primary).toBeEnabled();
      await checkToolbar("completed");
      await checkPanels();
      if (width === 390)
        await page.getByRole("tab", { name: "Setup", exact: true }).click();
      const bottom = page
        .locator(".analysis-setup")
        .getByRole("button", { name: "Run again", exact: true });
      expect(await bottom.getAttribute("form")).toBe(
        await primary.getAttribute("form"),
      );
      taskStatus = "running";
      await bottom.click();
      await expect(
        page.getByRole("heading", {
          name: "Analysis in progress",
          exact: true,
        }),
      ).toBeVisible();
      await expect(primary).toBeDisabled();
    });
  }
}
