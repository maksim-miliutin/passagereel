import { expect, test } from "vitest";
import type { RailLine } from "./history";
import { ranking } from "./ranking";

const lines: RailLine[] = [
	{ service: "RER", number: "B", rates: [90, null] },
	{ service: "Transilien", number: "H", rates: [0, 92] },
	{ service: "RER", number: "A", rates: [90, 94] },
	{ service: "RER", number: "E", rates: [null, 93] },
];

test("ties share a rank, missing observations stay below zero", () =>
{
	expect(ranking(lines, 0).map(row => row.rank)).toEqual([1, 1, 3, null]);
	expect(ranking(lines, 0)[0]?.line.number).toBe("A");
	expect(ranking(lines, 1, "RER").map(row => row.line.number)).toEqual(["A", "E", "B"]);
	expect(lines[0]?.number).toBe("B");
});
