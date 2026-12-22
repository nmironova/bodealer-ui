import { declarerOptions } from "../app/lib/seats";
import { expect, test } from "./fixtures/browser";
import board from "./fixtures/abc123.bodealer.json";
import { prepareTask } from "../app/lib/prepare-task";
import { parseBoardFile, createBoardFile } from "../app/lib/board-config-file";

test("comparison files preserve scorers and validate sides", () => {
  const values = {
    ...board.values,
    taskType: "COMPETITIVE_GENERIC",
    secondaryLevel: "3",
    secondaryStrain: "NT",
    secondaryDeclarer: "W",
    secondaryDoubled: "yes",
    ourVulnerability: "N",
    theirVulnerability: "V",
  };
  function prepare(changes: Record<string, string>) {
    const data = new FormData();
    const loaded = parseBoardFile(
      JSON.stringify(createBoardFile({ ...values, ...changes })),
    );
    for (const [name, value] of Object.entries(loaded)) data.set(name, value);
    return prepareTask(data);
  }
  expect(prepare({}).configText).toContain(
    "PRIMARY SCORER: N4S BY S\nSECONDARY SCORER: V3NX BY W",
  );
  const invalidCases: Record<string, string>[] = [
    { secondaryDeclarer: "S" },
    { secondaryLevel: "2.5" },
    { secondaryStrain: "Z" },
    {
      taskType: "ONE_SIDED_DENOMINATION",
      secondaryDeclarer: "S",
      secondaryLevel: "4",
      secondaryStrain: "S",
    },
  ];
  for (const invalid of invalidCases) {
    expect(prepare(invalid).errors.calculation).toBeTruthy();
  }
});

test("switch between both comparison modes and single contract", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto("/boards/new");
  await page.locator('input[type="file"]').setInputFiles({
    name: "board.json",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(board)),
  });
  await page
    .getByRole("button", { name: "Edit calculation", exact: true })
    .click();
  const mode = page.locator("#taskType");
  async function preview() {
    await page
      .getByRole("button", { name: "View config", exact: true })
      .click();
    const text = await page.getByLabel("Server config payload").textContent();
    await page.getByRole("button", { name: "Close config preview" }).click();
    return text;
  }
  await mode.selectOption("ONE_SIDED_DENOMINATION");
  await page.locator("#secondaryDeclarer").selectOption("N");
  expect(await preview()).toContain("SECONDARY SCORER: V3N BY N");
  await mode.selectOption("COMPETITIVE_GENERIC");
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const ours = page.getByRole("region", { name: "Our contract" });
  const theirs = page.getByRole("region", { name: "Their contract" });
  await expect(button("Both")).toHaveAttribute("aria-pressed", "true");
  await expect(button("Undoubled")).toHaveAttribute("aria-pressed", "true");
  await button("Doubled").click();
  await button("Us").click();
  const config = await preview();
  expect(config).toContain("TASK_TYPE:FIXED_ONE_HAND");
  expect(config).toContain("SECONDARY SCORER: N3HX BY E");
  await ours.getByRole("button", { name: "5", exact: true }).click();
  await ours.getByRole("button", { name: "♦" }).click();
  await theirs.getByRole("button", { name: "2", exact: true }).click();
  await theirs.getByRole("button", { name: "♠" }).click();
  await button("Me (North)").click();
  await button("RHO (West)").click();
  await expect(ours.locator("strong")).toHaveText("5♦");
  await expect(theirs.locator("strong")).toHaveText("2♠X");
  for (const [label, a, b] of [
    ["None", "N", "N"],
    ["Us", "V", "N"],
    ["Them", "N", "V"],
    ["Both", "V", "V"],
  ]) {
    await button(label).click();
    expect(await preview()).toContain(
      `PRIMARY SCORER: ${a}5D BY N\nSECONDARY SCORER: ${b}2SX BY W`,
    );
  }
  await button("Undoubled").click();
  await expect(theirs.locator("strong")).toHaveText("2♠");
  expect(await preview()).toContain("SECONDARY SCORER: V2S BY W");
  await button("Doubled").click();
  const download = page.waitForEvent("download");
  await button("Save").click();
  const path = await (await download).path();
  for (const [width, theme] of [
    [390, "light"],
    [390, "dark"],
    [1440, "dark"],
    [1440, "light"],
  ] as const) {
    await page.setViewportSize({ width, height: 950 });
    await page.emulateMedia({ colorScheme: theme });
    const left = await ours.boundingBox();
    const right = await theirs.boundingBox();
    expect(left!.y === right!.y).toBe(width === 1440);
    expect(
      await page
        .locator(".calculation-fields")
        .evaluate((el) => el.scrollWidth <= el.clientWidth),
    ).toBeTruthy();
    await page.locator(".calculation-fields").screenshot({
      path: `artifacts/calculation/defend-${width}-${theme}.png`,
    });
  }
  const fields = page.locator(".calculation-fields");
  await fields.evaluate((el) => (el.style.width = "360px"));
  expect((await theirs.boundingBox())!.y).toBeGreaterThan(
    (await ours.boundingBox())!.y,
  );
  await fields.evaluate((el) => el.style.removeProperty("width"));
  await mode.selectOption("ONE_SIDED_BIDDING_LEVEL");
  expect(await preview()).not.toContain("SECONDARY SCORER");
  await page.locator('input[type="file"]').setInputFiles(path!);
  await expect(mode).toHaveValue("COMPETITIVE_GENERIC");
  await expect(button("Doubled")).toHaveAttribute("aria-pressed", "true");
  expect(await preview()).toContain(
    "PRIMARY SCORER: V5D BY N\nSECONDARY SCORER: V2SX BY W",
  );
});

test("relative declarers rotate with the fixed hand", () => {
  for (const [seat, expected] of [
    ["N", "NSEW"],
    ["E", "EWSN"],
    ["S", "SNWE"],
    ["W", "WENS"],
  ] as const) {
    expect(
      [...declarerOptions(seat, false), ...declarerOptions(seat, true)]
        .map(([key]) => key)
        .join(""),
    ).toBe(expected);
  }
});
