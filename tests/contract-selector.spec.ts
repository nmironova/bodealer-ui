import { readFile } from "node:fs/promises";
import { expect, test } from "./fixtures/browser";
import board from "./fixtures/abc123.bodealer.json";

for (const theme of ["light", "dark"] as const) {
  for (const width of [1536, 390]) {
    test(`two-row contract selector preserves selection and files in ${theme} at ${width}px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 1100 });
      await page.emulateMedia({ colorScheme: theme });
      await page.goto("/boards/new");
      await page.locator('input[type="file"]').setInputFiles({
        name: "contract.json",
        mimeType: "application/json",
        buffer: Buffer.from(JSON.stringify(board)),
      });
      await page
        .getByRole("button", { name: "Edit calculation", exact: true })
        .click();
      const card = page.locator(".calculation-section");
      const levels = card.getByRole("group", { name: "Level", exact: true });
      const strains = card.getByRole("group", { name: "Strain", exact: true });
      const preview = card.getByLabel("Selected contract", { exact: true });
      async function checkContract(level: string, strain: string) {
        await page.mouse.move(0, 0);
        await expect(preview.locator("strong")).toHaveText(level + strain);
        await expect(levels.locator('[aria-pressed="true"]')).toHaveCount(1);
        await expect(strains.locator('[aria-pressed="true"]')).toHaveCount(1);
        await expect(
          levels.getByRole("button", { name: level, exact: true }),
        ).toHaveAttribute("aria-pressed", "true");
        await expect(
          strains.getByRole("button", { name: strain, exact: true }),
        ).toHaveAttribute("aria-pressed", "true");
        await expect(levels.locator('[aria-pressed="true"]')).toHaveCSS(
          "background-color",
          "rgb(11, 99, 246)",
        );
        await expect(strains.locator('[aria-pressed="true"]')).toHaveCSS(
          "background-color",
          "rgb(11, 99, 246)",
        );
      }
      await expect(levels.getByRole("button")).toHaveText([
        "1",
        "2",
        "3",
        "4",
        "5",
        "6",
        "7",
      ]);
      await expect(strains.getByRole("button")).toHaveText([
        "♣",
        "♦",
        "♥",
        "♠",
        "NT",
      ]);
      await checkContract("4", "♠");
      await card.screenshot({
        path: `artifacts/calculation/contract-${theme}-${width}-4S.png`,
      });
      await levels.getByRole("button", { name: "7", exact: true }).click();
      await checkContract("7", "♠");
      await strains.getByRole("button", { name: "♥", exact: true }).click();
      await checkContract("7", "♥");
      await card.screenshot({
        path: `artifacts/calculation/contract-${theme}-${width}-7H.png`,
      });
      await levels.getByRole("button", { name: "3", exact: true }).click();
      await checkContract("3", "♥");
      await strains.getByRole("button", { name: "NT", exact: true }).click();
      await checkContract("3", "NT");
      await card.screenshot({
        path: `artifacts/calculation/contract-${theme}-${width}-3NT.png`,
      });
      const previewBox = (await preview.boundingBox())!;
      const levelBox = (await levels.boundingBox())!;
      const strainBox = (await strains.boundingBox())!;
      if (width > 760) {
        expect(previewBox.x).toBeGreaterThanOrEqual(
          levelBox.x + levelBox.width,
        );
        expect(Math.abs(previewBox.y - levelBox.y)).toBeLessThan(2);
        expect((await card.boundingBox())!.height).toBeLessThan(420);
      } else {
        expect(previewBox.y).toBeGreaterThanOrEqual(
          strainBox.y + strainBox.height,
        );
        expect(
          (await strains.getByRole("button").first().boundingBox())!.height,
        ).toBeGreaterThanOrEqual(44);
      }
      for (const group of [levels, strains]) {
        const widths = await group
          .getByRole("button")
          .evaluateAll((elements) =>
            elements.map((el) => el.getBoundingClientRect().width),
          );
        expect(Math.max(...widths) - Math.min(...widths)).toBeLessThan(1);
      }
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
      // Selection is independent of the visible keyboard focus indicator.
      await page.keyboard.press("Tab");
      await levels.getByRole("button", { name: "4", exact: true }).focus();
      expect(
        await levels
          .getByRole("button", { name: "4", exact: true })
          .evaluate((el) => getComputedStyle(el).outlineStyle),
      ).toBe("solid");
      await page.keyboard.press("Enter");
      await checkContract("4", "NT");
      await page.keyboard.press("Tab");
      await expect(
        levels.getByRole("button", { name: "5", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Space");
      await checkContract("5", "NT");
      await levels.getByRole("button", { name: "3", exact: true }).click();
      await page
        .getByRole("heading", { name: "Calculation", exact: true })
        .click();
      await expect(levels.locator('[aria-pressed="true"]')).toHaveCSS(
        "box-shadow",
        "none",
      );
      const downloadPromise = page.waitForEvent("download");
      await page.getByRole("button", { name: "Save", exact: true }).click();
      const savedText = await readFile(
        (await (await downloadPromise).path())!,
        "utf8",
      );
      const saved = JSON.parse(savedText);
      expect(saved.format).toBe("bodealer-board");
      expect(saved.version).toBe(1);
      expect(saved.values.contractLevel).toBe("3");
      expect(saved.values.contractStrain).toBe("NT");
      expect(saved.values.contractDeclarer).toBe(board.values.contractDeclarer);
      expect(saved.values.boardsK).toBe(board.values.boardsK);
      expect(saved.values.postmortem).toBe(board.values.postmortem);
      await page.getByRole("button", { name: "Clear", exact: true }).click();
      await checkContract("4", "♠");
      await page.locator('input[type="file"]').setInputFiles({
        name: "saved.json",
        mimeType: "application/json",
        buffer: Buffer.from(savedText),
      });
      await checkContract("3", "NT");
      await page
        .getByRole("button", { name: "View config", exact: true })
        .click();
      await expect(page.getByLabel("Server config payload")).toContainText(
        "PRIMARY SCORER: V3N BY S",
      );
      await page.getByRole("button", { name: "Close config preview" }).click();
      await page
        .getByRole("button", { name: "Hide calculation", exact: true })
        .click();
      await page
        .getByRole("button", { name: "Edit calculation", exact: true })
        .click();
      await checkContract("3", "NT");
    });
  }
}
