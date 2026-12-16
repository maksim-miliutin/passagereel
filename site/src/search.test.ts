import { describe, expect, test } from "vitest";

import type { PlacedStop, Stops } from "./figures";
import { findStops, words } from "./search";

function pole(id: string, name: string, north: number, serves: PlacedStop["serves"]): PlacedStop
{
	return { id, name, lat: 50 + north / 111_195, lon: 3, serves };
}

const UNPAINTED = { color: null, text_color: null };

const STOPS: Stops = {
	lines: {
		C3: { route: "C3", ...UNPAINTED, directions: [] },
		L10: { route: "10", ...UNPAINTED, directions: [] },
		L2: { route: "2", ...UNPAINTED, directions: [] },
	},
	stops: [
		pole("R1", "République", 0, [["C3", 0]]),
		pole("R2", "République", 40, [["L10", 1], ["L2", 1]]),
		pole("R3", "République", 5000, [["L2", 0]]),
		pole("G1", "Gare Lille Flandres", 900, [["L2", 0]]),
		pole("P1", "Pont de la République", 1500, [["C3", 1]]),
		pole("E1", "Église", 2000, [["gone", 0]]),
	],
	unplaced: 0,
};

describe("stops found by name", () =>
{
	test("each typed word starts a word of the name, accents and case aside", () =>
	{
		expect(findStops(STOPS, "gare lil").map((hit) => hit.name)).toEqual(["Gare Lille Flandres"]);
		expect(findStops(STOPS, "EGLI").map((hit) => hit.name)).toEqual(["Église"]);
		expect(findStops(STOPS, "lille gare").map((hit) => hit.name)).toEqual(["Gare Lille Flandres"]);
		expect(findStops(STOPS, "flandre gare x")).toEqual([]);
	});

	test("poles of one stop make one hit with every line, a far namesake makes another", () =>
	{
		const hits = findStops(STOPS, "republ").filter((hit) => hit.name === "République");

		expect(hits.map((hit) => hit.routes)).toEqual([["2", "10", "C3"], ["2"]]);
	});

	test("names that start with the text come first", () =>
	{
		expect(findStops(STOPS, "rep").map((hit) => hit.name)).toEqual(["République", "République", "Pont de la République"]);
	});

	test("too little text finds nothing, and the list stays short", () =>
	{
		expect(findStops(STOPS, " r ")).toEqual([]);
		expect(findStops(STOPS, "re", 2)).toHaveLength(2);
	});

	test("a line missing from the file is left out of a hit", () =>
	{
		expect(findStops(STOPS, "eglise")[0]?.routes).toEqual([]);
	});
});

test("words are cut on anything but letters and digits", () =>
{
	expect(words("Saint-Maurice / Pont, Quai 2")).toEqual(["saint", "maurice", "pont", "quai", "2"]);
});
