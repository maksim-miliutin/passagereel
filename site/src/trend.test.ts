import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { Trend, change, scale } from "./Trend";

test("changes use original rates in percentage points", () =>
{
	expect(change(79.276, 78.38)).toBe("+0,9 point");
	expect(change(77.29, 83.083)).toBe("-5,8 points");
	expect(change(90, 90)).toContain("Stable");
	expect(change(0, null)).toContain("indisponible");
});

test("plot leaves gaps instead of connecting missing observations", () =>
{
	const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
	const rates = [0, 80, null, 83, ...Array(8).fill(87)];
	const html = renderToStaticMarkup(createElement(Trend, { months, rates }));
	expect(html.match(/<line /g)).toHaveLength(9);
	expect(html.match(/<button/g)).toHaveLength(12);
	expect(html).toContain("mars 2026, Non publié");
	expect(html).toContain("0,0 %");
});

test.each([[0, 0], [100, 100], [78, 89], [0, 100]])("axis includes %d and %d", (a, b) =>
{
	const { top, bottom } = scale([a, b]);
	expect(top).toBeGreaterThan(bottom);
	expect(bottom).toBeLessThanOrEqual(a);
	expect(top).toBeGreaterThanOrEqual(b);
});
