import { describe, expect, test } from "vitest";

import { FiguresError } from "./figures";
import { settle } from "./load";

describe("a file that does not load", () =>
{
	test("is absent when the server says it does not exist: no figures yet", () =>
	{
		expect(settle(new FiguresError("data/networks.json", 404, "http 404"))).toEqual({ state: "absent" });
	});

	test("is a fault for any other answer or error", () =>
	{
		expect(settle(new FiguresError("data/networks.json", 500, "http 500"))).toEqual({ state: "failed" });
		expect(settle(new FiguresError("data/networks.json", 200, "not json"))).toEqual({ state: "failed" });
		expect(settle(new TypeError("Failed to fetch"))).toEqual({ state: "failed" });
	});
});
