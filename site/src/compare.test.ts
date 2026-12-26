import { expect, test } from "vitest";

import { compareMonths, gapLabel } from "./compare";
import type { RailLine } from "./history";

const a: RailLine = { service: "RER", number: "A", rates: [0, 82.255, null] };
const b: RailLine = { service: "Transilien", number: "H", rates: [90, 80.105, 92] };

test("align months before reversing and preserve missing reports", () =>
{
	const rows = compareMonths(["2025-12", "2026-01", "2026-02"], a, b);
	expect(rows.map(row => row.gap)).toEqual([null, 2.15, -90]);
	expect(rows[0]).toEqual({ month: "2026-02", left: null, right: 92, gap: null });
	expect(compareMonths(["2025-12", "2026-01"], b, a)[0]?.gap).toBe(-2.15);
});

test("distinguish missing data, ties and small differences", () =>
{
	expect(gapLabel(null)).toBe("—");
	expect(gapLabel(0)).toBe("0");
	expect(gapLabel(1.05)).toBe("+1,1");
	expect(gapLabel(-0.02)).toBe("> −0,1");
});
