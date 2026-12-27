import { parseRoute, routeHash } from "./routes";
import { afterEach, expect, test, vi } from "vitest";

import { type Stop, accessible, availability, districtFor, localStops, searchTowns, services, stops } from "./lyon";

const towns = [{ code: "69081", name: "Écully", metro: true, count: 4, postal: ["69130"] }];
const points: Stop[] = [{
	id: 1, city: "69123", district: "69382", source: "tcl", name: "Bellecour",
	x: 4.83, y: 45.75, services: { A: ["A", "R"] },
}];

afterEach(() => vi.unstubAllGlobals());

test("keep Lyon and its districts in the same directory", () =>
{
	expect(searchTowns(towns, "metropole", "ecully")).toEqual(towns);
	expect(searchTowns([{ ...towns[0]!, metro: false }], "metropole", "")).toEqual([]);
	expect(localStops(points, "69123")).toEqual(points);
	expect(localStops(points, "69382")).toEqual(points);
	expect(localStops(points, "69383")).toEqual([]);
});

test("find local lines by stop without repeating directions", () =>
{
	const lines = ["A", "B"].map(code => ({ code, ends: [], mode: "Métro", color: "#112233" }));
	expect(services(lines, points, "", "bellecour")).toEqual([lines[0]]);
	expect(services(lines, points, "Bus", "")).toEqual([]);
});

test("reject a mixed snapshot", async () =>
{
	vi.stubGlobal("fetch", async () => Response.json({ day: "2026-12-15", points }));
	await expect(stops("2026-12-26")).rejects.toThrow("Stale");
});

test("deep links keep the selected territory", () =>
{
	const route = { page: "lyon", place: "69382", line: "A" } as const;
	expect(parseRoute(routeHash(route))).toEqual(route);
	expect(parseRoute("#lyon/69123/ligne/..")).toEqual({ page: "missing" });
});

test("postcodes keep colliding INSEE results and district shortcuts", () =>
{
	const other = { ...towns[0]!, code: "69130", name: "Autre", postal: ["69999"] };
	expect(searchTowns([other, ...towns], "reseau", "69130")).toEqual([...towns, other]);
	expect(searchTowns(towns, "reseau", "69 130")).toEqual(towns);
	expect(districtFor("69 002")).toBe("69382");
	expect(districtFor("69000")).toBeUndefined();
});

test("only explicit accessibility flags qualify a platform", () =>
{
	const rows = [true, false, null].map(pmr => ({ ...points[0]!, pmr, lift: false }));
	expect(rows.map(row => availability(row.pmr))).toEqual(["oui", "non", "non renseigné"]);
	expect(accessible(rows, "pmr")).toEqual([rows[0]]);
	expect(accessible(rows, "lift")).toEqual([]);
	expect(accessible(points, "escalator")).toEqual([]);
	expect(availability(undefined)).toBe("non renseigné");
});
