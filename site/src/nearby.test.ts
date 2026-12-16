import { describe, expect, test } from "vitest";

import type { PlacedStop, Stops } from "./figures";
import { RADIUS, centre, closestRows, distance, formatDistance, nearLines, nearStops, rowsOf } from "./nearby";

// A made-up town: a thousandth of a degree is about 111 m north and 71 m east here.
const HOME = { lat: 50, lon: 3 };

function pole(id: string, name: string, north: number, east: number, serves: PlacedStop["serves"]): PlacedStop
{
	return { id, name, lat: HOME.lat + north / 111_195, lon: HOME.lon + east / 71_474, serves };
}

const UNPAINTED = { color: null, text_color: null };

const STOPS: Stops = {
	lines: {
		C3: {
			route: "C3",
			color: "#e3051b",
			text_color: "#ffffff",
			directions: [{ direction: 0, to: "Gare" }, { direction: 1, to: "Hôpital" }],
		},
		L10: { route: "10", ...UNPAINTED, directions: [{ direction: 0, to: "Port" }] },
		L2: { route: "2", ...UNPAINTED, directions: [{ direction: 0, to: "Stade" }, { direction: 1, to: "Lycée" }] },
	},
	stops: [
		pole("M1", "Mairie", 100, 0, [["C3", 1], ["L2", 0]]),
		pole("M2", "Mairie ", 100, 30, [["C3", 0], ["L2", 1]]),
		pole("E1", "École", 0, -250, [["L10", 0], ["C3", 0]]),
		pole("G1", "Gare", 3000, 0, [["L2", 0]]),
		pole("X1", "Ghost", 50, 0, [["gone", 0]]),
	],
	unplaced: 0,
};

describe("distance", () =>
{
	test("one degree of latitude is about 111 km", () =>
	{
		expect(Math.round(distance({ lat: 0, lon: 0 }, { lat: 1, lon: 0 }))).toBe(111_195);
	});

	test("the same point is no distance", () =>
	{
		expect(distance(HOME, HOME)).toBe(0);
	});
});

describe("stops near a place", () =>
{
	test("only stops within the radius count, the closest first", () =>
	{
		const near = nearStops(STOPS, HOME);

		expect(near.map((stop) => stop.name)).toEqual(["Ghost", "Mairie", "École"]);
		expect(near.every((stop) => stop.distance <= RADIUS)).toBe(true);
		expect(Math.round(near[1]!.distance)).toBe(100);
	});

	test("poles of one name across a street are one stop with both directions", () =>
	{
		const mairie = nearStops(STOPS, HOME).find((stop) => stop.name === "Mairie");

		expect(mairie?.poles.map((p) => p.id)).toEqual(["M1", "M2"]);
		const c3 = { key: "C3", route: "C3", color: "#e3051b", text_color: "#ffffff" };
		expect(mairie?.lines).toEqual([
			{ key: "L2", route: "2", ...UNPAINTED, direction: 0, to: "Stade" },
			{ key: "L2", route: "2", ...UNPAINTED, direction: 1, to: "Lycée" },
			{ ...c3, direction: 0, to: "Gare" },
			{ ...c3, direction: 1, to: "Hôpital" },
		]);
	});

	test("a line served at two poles of one stop is listed once", () =>
	{
		const platforms = { ...STOPS, stops: [pole("P1", "Gare", 0, 0, [["L2", 0]]), pole("P2", "Gare", 0, 20, [["L2", 0]])] };

		expect(nearStops(platforms, HOME)[0]?.lines).toEqual([{ key: "L2", route: "2", ...UNPAINTED, direction: 0, to: "Stade" }]);
	});

	test("lines at a stop come in the order people number them", () =>
	{
		const busy = { ...STOPS, stops: [pole("B", "Gare", 0, 0, [["C3", 0], ["L10", 0], ["L2", 0]])] };

		expect(nearStops(busy, HOME)[0]?.lines.map((line) => line.route)).toEqual(["2", "10", "C3"]);
	});

	test("two stops that share a name far apart stay two stops", () =>
	{
		const far = { ...STOPS, stops: [...STOPS.stops, pole("M3", "Mairie", -800, 0, [["L10", 0]])] };

		const mairies = nearStops(far, HOME, 2000).filter((stop) => stop.name.trim() === "Mairie");

		expect(mairies.map((stop) => stop.poles.map((p) => p.id))).toEqual([["M1", "M2"], ["M3"]]);
	});

	test("a line missing from the file is left out rather than shown without a number", () =>
	{
		const ghost = nearStops(STOPS, HOME).find((stop) => stop.name === "Ghost");

		expect(ghost?.lines).toEqual([]);
	});

	test("nothing near gives nothing, and a wider radius finds the closest", () =>
	{
		const away = { lat: 51, lon: 3 };

		expect(nearStops(STOPS, away)).toEqual([]);
		expect(nearStops(STOPS, away, Infinity)[0]?.name).toBe("Gare");
	});
});

describe("lines near a place", () =>
{
	test("each line comes once, with its closest stop and the directions served there", () =>
	{
		const lines = nearLines(nearStops(STOPS, HOME));

		expect(lines.map((line) => [line.route, line.stop])).toEqual([
			["2", "Mairie"],
			["C3", "Mairie"],
			["10", "École"],
		]);
		expect(lines[1]?.directions).toEqual([{ direction: 0, to: "Gare" }, { direction: 1, to: "Hôpital" }]);
	});

	test("a direction found only at a further stop is not added to the closest one", () =>
	{
		const oneWay = {
			...STOPS,
			stops: [pole("A", "Ouest", 0, -100, [["C3", 0]]), pole("B", "Est", 0, 200, [["C3", 1]])],
		};

		const [c3] = nearLines(nearStops(oneWay, HOME));

		expect(c3?.stop).toBe("Ouest");
		expect(c3?.directions).toEqual([{ direction: 0, to: "Gare" }]);
	});
});

describe("middle of a network", () =>
{
	test("is the average of its stops, and there is none without stops", () =>
	{
		const two = { ...STOPS, stops: [pole("A", "A", 0, 0, []), pole("B", "B", 200, 100, [])] };

		const middle = centre(two);

		expect(Math.round(distance(middle!, pole("C", "C", 100, 50, [])))).toBe(0);
		expect(centre({ ...STOPS, stops: [] })).toBeNull();
	});
});

describe("words", () =>
{
	test("distances are rounded to tens of metres, then kilometres", () =>
	{
		expect(formatDistance(0)).toBe("10 m");
		expect(formatDistance(347)).toBe("350 m");
		expect(formatDistance(996)).toBe("1 km");
		expect(formatDistance(1240)).toBe("1,2 km");
	});
});

describe("one row per line at a stop", () =>
{
	test("both directions share a row that opens on the first one, at a pole where it stops", () =>
	{
		const mairie = nearStops(STOPS, HOME).find((stop) => stop.name === "Mairie");

		expect(rowsOf(mairie!)).toEqual([
			{ key: "L2", route: "2", ...UNPAINTED, to: ["Stade", "Lycée"], direction: 0, pole: "M1" },
			{ key: "C3", route: "C3", color: "#e3051b", text_color: "#ffffff", to: ["Gare", "Hôpital"], direction: 0, pole: "M2" },
		]);
	});

	test("a direction without a last stop name adds nothing to say", () =>
	{
		const loop = {
			...STOPS,
			lines: { L10: { route: "10", ...UNPAINTED, directions: [] } },
			stops: [pole("A", "Boucle", 0, 0, [["L10", 0], ["L10", 1]])],
		};

		expect(rowsOf(nearStops(loop, HOME)[0]!)).toEqual([
			{ key: "L10", route: "10", ...UNPAINTED, to: [], direction: 0, pole: "A" },
		]);
	});
});

test("each line is listed once, at the closest stop where it passes", () =>
{
	const blocks = closestRows(nearStops(STOPS, HOME));

	expect(blocks.map(({ stop, rows }) => [stop.name, rows.map((row) => row.route)])).toEqual([
		["Mairie", ["2", "C3"]],
		["École", ["10"]],
	]);
});
