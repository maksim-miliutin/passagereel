import { afterEach, expect, test, vi } from "vitest";

import { historyLink, monthLabel, rateLabel, report } from "./history";
import { parseRoute } from "./routes";

const months = Array.from({ length: 12 }, (_, i) => new Date(Date.UTC(2025, 11 + i)).toISOString().slice(0, 7));
const line = { service: "RER", number: "D", rates: [0, null, ...Array(10).fill(85)] };

afterEach(() => vi.unstubAllGlobals());

test("rail links survive a reload and preserve the service", () =>
{
	expect(parseRoute(historyLink("RER", "D"))).toEqual({ page: "history", line: "rer-d" });
	expect(parseRoute(historyLink("Transilien", "D"))).toEqual({ page: "history", line: "transilien-d" });
	expect(parseRoute("#idf/historique/rer-%2F")).toEqual({ page: "missing" });
});

test("December and January stay adjacent and missing rates differ from zero", async () =>
{
	const data = { months, lines: [line] };
	vi.stubGlobal("fetch", async () => Response.json(data));
	expect(await report()).toEqual(data);
	expect(monthLabel("2026-01")).toBe("janvier 2026");
	expect(rateLabel(null)).toBe("Non publié");
	expect(rateLabel(0)).toBe("0,0 %");
});

test.each([
	{ months: months.slice(1), lines: [line] },
	{ months: months.toReversed(), lines: [line] },
	{ months, lines: [line, line] },
	{ months, lines: [{ ...line, rates: [90] }] },
	{ months, lines: [{ ...line, rates: Array(12).fill(101) }] },
])("reject inconsistent reports %#", async data =>
{
	vi.stubGlobal("fetch", async () => Response.json(data));
	await expect(report()).rejects.toThrow();
});

test("links keep the comparison and discard invalid or repeated lines", () =>
{
	const path = historyLink("RER", "A");
	expect(parseRoute(path + "?avec=transilien-h")).toEqual({ page: "history", line: "rer-a", against: "transilien-h" });
	for (const value of ["rer-a", "rer-a/b", "bus-1", ""])
	{
		expect(parseRoute(path + "?avec=" + value)).toEqual(parseRoute(path));
	}
});
