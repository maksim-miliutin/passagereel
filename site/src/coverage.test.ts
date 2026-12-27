import { expect, test } from "vitest";
import { differences, lyonCoverage, parisCoverage } from "./coverage";

test("Paris counts a shared stop name once", () =>
{
	const line = { number: "1", mode: "Bus", operator: "A", stops: ["Centre"], rate: null };
	const a = parisCoverage(["a", "b"].map(id => ({ ...line, id })));
	expect(differences(a, parisCoverage([]))).toEqual([["Lignes", 2, 0], ["Bus", 2, 0], ["Noms d’arrêts distincts", 1, 0]]);
});

test("TCL separates platforms, services and missing access information", () =>
{
	const data = { day: "", cities: [], lines: [{ code: "A", mode: "Métro", color: "", ends: [] }] };
	const points = [true, null, false].map((pmr, id) => ({
		id, pmr, city: "69123", district: null, x: 4, y: 45, source: "tcl" as const, name: "Quai", services: { A: ["A"] },
	}));
	const rows = differences(lyonCoverage(data, points, "69123"), lyonCoverage(data, points, "69266"));
	expect(rows.map(row => row[1])).toEqual([1, 1, 3, 1, 1]);
});
