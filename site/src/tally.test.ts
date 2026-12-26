import { describe, expect, test } from "vitest";

import type { Counts, Direction, LinePeriod, Stop } from "./figures";
import { dayLabel, dayTypes, directionTotal, hours, pickDirection, sameStop, stopTotal, sum, tenBuses } from "./tally";

function counts(on_time: number, late: number, early: number, more: Partial<Counts> = {}): Counts
{
	const measured = on_time + late + early;

	return {
		planned: measured,
		measured,
		on_time,
		early,
		late,
		canceled: 0,
		skipped: 0,
		missing: 0,
		median_delay: null,
		...more,
	};
}

function stop(stop_id: string, name: string, cells: Stop["cells"]): Stop
{
	return { stop_id, name, cells };
}

const A = stop("A1", "Mairie", { weekday: { "7": counts(8, 2, 0), "8": counts(5, 5, 0) }, sunday: { "9": counts(1, 0, 0) } });
const B = stop("B1", "Gare", { weekday: { "8": counts(3, 0, 1) } });
const FORTH: Direction = { direction: 0, stops: [A, B] };
const BACK: Direction = { direction: 1, stops: [stop("B2", "Gare", {}), stop("A2", "Mairie", {})] };
const PERIOD: LinePeriod = { from: "2026-11-14", to: "2026-12-13", line: { ...counts(0, 0, 0), trips: 0, trips_seen: 0, trips_canceled: 0, delays: [] }, directions: [FORTH, BACK] };

describe("sums", () =>
{
	test("a stop adds its hours for one type of day, a direction adds its stops", () =>
	{
		expect(stopTotal(A, "weekday")).toMatchObject({ measured: 20, on_time: 13, late: 7 });
		expect(directionTotal(FORTH, "weekday")).toMatchObject({ measured: 24, on_time: 16, late: 7, early: 1 });
		expect(stopTotal(B, "saturday").measured).toBe(0);
	});

	test("a median is kept for one cell and left out of a sum, never made up", () =>
	{
		expect(sum([counts(1, 0, 0, { median_delay: 40 })]).median_delay).toBe(40);
		expect(sum([counts(1, 0, 0, { median_delay: 40 }), counts(1, 0, 0, { median_delay: 80 })]).median_delay).toBeNull();
	});

	test("hours come in the order of the day, each summed over the stops", () =>
	{
		const early = stop("C1", "Dépôt", { weekday: { "6": counts(2, 0, 0), "10": counts(1, 0, 0) } });

		expect(hours([...FORTH.stops, early], "weekday").map(({ hour, counts }) => [hour, counts.measured])).toEqual([
			[6, 2],
			[7, 10],
			[8, 14],
			[10, 1],
		]);
	});

	test("only the days with figures are offered, weekdays first", () =>
	{
		expect(dayTypes(PERIOD)).toEqual(["weekday", "sunday"]);
	});
});

describe("ten buses", () =>
{
	test("always add up to ten, by largest remainder", () =>
	{
		// 61 %, 31 %, 8 %: 6.1, 3.1, 0.8 gives 6, 3, 1.
		expect(tenBuses(counts(61, 31, 8))).toEqual({ onTime: 6, late: 3, early: 1 });
		// A third each: the tie goes to the first, on time.
		expect(tenBuses(counts(1, 1, 1))).toEqual({ onTime: 4, late: 3, early: 3 });
		expect(tenBuses(counts(7, 0, 0))).toEqual({ onTime: 10, late: 0, early: 0 });
	});

	test("cannot be drawn without a measured passage", () =>
	{
		expect(tenBuses(counts(0, 0, 0))).toBeNull();
	});
});

describe("which direction and which stop", () =>
{
	test("the direction asked for, or the first one", () =>
	{
		expect(pickDirection(PERIOD, 1)).toBe(BACK);
		expect(pickDirection(PERIOD, null)).toBe(FORTH);
		expect(pickDirection(PERIOD, 7)).toBe(FORTH);
		expect(pickDirection({ ...PERIOD, directions: [] }, 0)).toBeNull();
	});

	test("the other direction's pole of the same stop is found by its name", () =>
	{
		expect(sameStop(BACK, A)?.stop_id).toBe("A2");
		expect(sameStop(FORTH, A)?.stop_id).toBe("A1");
		expect(sameStop(BACK, stop("X", "Ailleurs", {}))).toBeNull();
		expect(sameStop({ direction: 1, stops: [stop("Q", "", {})] }, stop("X", "", {}))).toBeNull();
		expect(sameStop(BACK, null)).toBeNull();
	});
});

test("do not call Christmas on a Friday a Sunday", () =>
{
	expect(dayLabel("sunday", { from: "2026-12-25", to: "2026-12-25" })).toBe("ce jour férié");
	expect(dayLabel("sunday", { from: "2026-12-27", to: "2026-12-27" })).toBe("le dimanche");
	expect(dayLabel("sunday", { from: "2026-12-25", to: "2026-12-27" })).toBe("les dimanches et jours fériés");
});
