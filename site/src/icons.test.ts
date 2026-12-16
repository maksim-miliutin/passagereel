import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import { Icon, type IconName, SHAPES } from "./icons";

const NAMES = Object.keys(SHAPES) as IconName[];
// Absolute and relative moves, lines, curves and arcs: what the drawings use.
const PATH = /^[MmLlHhVvCcSsAaZz0-9.,\s-]+$/u;

describe("drawings", () =>
{
	test.each(NAMES)("%s is a line on a 24 grid, with nothing a browser would refuse", (name) =>
	{
		const shape: { fill?: string; line: string; solid?: string } = SHAPES[name];

		for (const d of [shape.fill, shape.line, shape.solid])
		{
			if (d !== undefined)
			{
				expect(d).toMatch(PATH);
				expect(d.startsWith("M")).toBe(true);
				expect(d).not.toContain("NaN");
			}
		}
	});

	test("a drawing beside words is hidden from screen readers", () =>
	{
		const html = renderToStaticMarkup(createElement(Icon, { name: "stop" }));

		expect(html).toContain('aria-hidden="true"');
		expect(html).not.toContain("role=");
	});

	test("a drawing with a label speaks for itself", () =>
	{
		const html = renderToStaticMarkup(createElement(Icon, { name: "locate", label: "Me localiser" }));

		expect(html).toContain('role="img"');
		expect(html).toContain('aria-label="Me localiser"');
		expect(html).not.toContain("aria-hidden");
	});

	test("only a tile draws the pale ground under the line", () =>
	{
		expect(renderToStaticMarkup(createElement(Icon, { name: "home", tile: true }))).toContain("icon icon-tile");
		expect(renderToStaticMarkup(createElement(Icon, { name: "home" }))).toContain('class="icon"');
	});
});
