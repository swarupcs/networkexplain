import { expect, test } from "@playwright/test";

test("inspect demo and diagnose", async ({ page }) => {
	page.on("pageerror", (err) => {
		throw err;
	});
	await page.setViewportSize({ width: 1440, height: 1000 });
	await page.goto("/");
	await expect(page.locator(".tile")).toHaveCount(9);
	await page.waitForSelector(".react-flow__edge");
	await page.screenshot({ path: "docs/demo.png", fullPage: true });
	await page.getByText("Open topology").click();
	await page.getByPlaceholder("Find container").fill("redis");
	await expect(page.locator(".tile")).toHaveCount(4);
	await page.locator(".tile").getByText("redis").click();
	await expect(page.locator("aside")).toContainText("6379");
	await page.getByRole("button", { name: "Diagnostics", exact: true }).click();
	await page.getByLabel("Simulate active probes").check();
	await page.getByText("Run diagnostics").click();
	await expect(page.getByText(/DNS · failed/)).toBeVisible();
	await page.getByText("Name lookup failed").click();
	await expect(
		page.getByText("Verify the network and DNS alias."),
	).toBeVisible();
	await page.getByText("Topology", { exact: true }).first().click();
	await expect(
		page.locator('.react-flow__edge path[style*="stroke"]').first(),
	).toBeAttached();
	await page.getByRole("button", { name: "Toggle theme" }).click();
	await page.setViewportSize({ width: 390, height: 844 });
	for (const name of [
		"Containers",
		"Networks",
		"Issues",
		"Reports",
		"Overview",
	]) {
		await page.locator("nav").getByText(name).click();
		await expect(page.locator("h1").first()).toHaveText(name);
		expect(
			await page.evaluate(() => document.documentElement.scrollWidth),
		).toBe(390);
	}
});
