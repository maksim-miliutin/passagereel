import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { Scene, hands } from "./scene";

test("clock hands point where the time says", () =>
{
	// Noon: both hands straight up. Three o'clock: the short hand to the right.
	expect(hands(0, 0, 12, 0, 10, 5)).toBe("M0 0L0.00 -10.00M0 0L0.00 -5.00");
	expect(hands(0, 0, 3, 0, 10, 5)).toBe("M0 0L0.00 -10.00M0 0L5.00 0.00");
});

test("the picture is decoration: screen readers skip it", () =>
{
	expect(renderToStaticMarkup(createElement(Scene))).toContain('aria-hidden="true"');
});
