import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, test } from "vitest";

import favicon from "../public/favicon.svg?raw";
import { Icon, type IconName, Mark, SHAPES } from "./icons";

const NAMES = Object.keys(SHAPES) as IconName[];
// Absolute and relative moves, lines, curves and arcs: what the drawings use.
const PATH = /^[MmLlHhVvCcSsAaZz0-9.,\s-]+$/u;

describe("drawings", () =>
{
	test.each(NAMES)("%s is a line on a 24 grid, with nothing a browser would refuse", (name) =>
	{
		const shape: { fill?: string; light?: string; accent?: string; line: string; solid?: string } = SHAPES[name];

		for (const d of [shape.fill, shape.light, shape.accent, shape.line, shape.solid])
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

	test("a tile sets its own class, a drawing beside words does not", () =>
	{
		expect(renderToStaticMarkup(createElement(Icon, { name: "home", tile: true }))).toContain("icon icon-tile");
		expect(renderToStaticMarkup(createElement(Icon, { name: "home" }))).toContain('class="icon"');
	});

	test.each(NAMES)("%s keeps the layers in one order: body, glass, light, line, solid parts", (name) =>
	{
		const html = renderToStaticMarkup(createElement(Icon, { name }));
		const order = ["icon-fill", "icon-light", "icon-accent", "icon-line", "icon-solid"]
			.map((layer) => html.indexOf(`"${layer}"`))
			.filter((at) => at >= 0);

		expect(order.length).toBeGreaterThanOrEqual(2);
		expect([...order].sort((a, b) => a - b)).toEqual(order);
	});
});

test("the mark on the page is the favicon, line for line", () =>
{
	// Two copies of one drawing: this keeps them from drifting apart.
	const icon = favicon.replace(/ xmlns="[^"]*"/u, "");
	const mark = renderToStaticMarkup(createElement(Mark, { size: 30 })).replace(/ (width|height)="30"/gu, "");
	const numbers = (svg: string) => (svg.match(/-?\d*\.?\d+/gu) ?? []).map(Number).sort((a, b) => a - b);
	const colours = (svg: string) =>
		[...new Set((svg.match(/#[0-9a-f]{6}|#fff\b/giu) ?? []).map((c) => c.toLowerCase().replace(/^#fff$/u, "#ffffff")))].sort();

	expect(numbers(mark)).toEqual(numbers(icon));
	expect(colours(mark)).toEqual(colours(icon));
});

