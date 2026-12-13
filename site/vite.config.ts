import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

// Relative paths: the same build works under the project's GitHub Pages address
// and under its own domain, and the figures are fetched next to the page.
export default defineConfig({
	base: "./",
	plugins: [react()],
	test: {
		include: ["src/**/*.test.ts"],
	},
});
