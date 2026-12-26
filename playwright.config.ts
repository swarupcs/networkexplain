import { defineConfig } from "@playwright/test";
export default defineConfig({
	testMatch: "tests/*.spec.ts",
	use: {
		baseURL: "http://127.0.0.1:4789",
		launchOptions: { executablePath: process.env.CHROMIUM },
	},
	webServer: {
		command: "node dist/cli.cjs ui --demo",
		url: "http://127.0.0.1:4789",
	},
});
