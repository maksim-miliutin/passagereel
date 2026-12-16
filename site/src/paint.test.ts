import { describe, expect, test } from "vitest";

import { PLAIN, badge, contrast } from "./paint";

describe("line badges", () =>
{
	test("a line keeps the colours its network gives it", () =>
	{
		expect(badge({ color: "#e3051b", text_color: "#ffffff" })).toEqual({ background: "#e3051b", text: "#ffffff" });
	});

	test("a line without a colour takes the site's own", () =>
	{
		expect(badge({ color: null, text_color: "#000000" })).toEqual(PLAIN);
	});

	test("without a text colour, the more readable of white and dark is chosen", () =>
	{
		expect(badge({ color: "#f2d300", text_color: null }).text).toBe("#10292b");
		expect(badge({ color: "#0b5c8f", text_color: null }).text).toBe("#ffffff");
	});

	test("a text colour that cannot be read on its background is replaced", () =>
	{
		expect(badge({ color: "#ffffff", text_color: "#fafafa" }).text).toBe("#10292b");
	});

	test("contrast follows WCAG: black on white is 21 to 1, a colour with itself 1 to 1", () =>
	{
		expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
		expect(contrast("#ffffff", "#000000")).toBeCloseTo(21, 5);
		expect(contrast("#0d5c63", "#0d5c63")).toBe(1);
	});
});
