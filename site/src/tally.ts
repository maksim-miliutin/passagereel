// Sums for the line page: a stop or a whole direction, one type of day, by hour.

import type { Counts, DayType, Direction, LinePeriod, Stop } from "./figures";

export const DAY_TYPES: { key: DayType; label: string; when: string }[] = [
	{ key: "weekday", label: "En semaine", when: "en semaine" },
	{ key: "saturday", label: "Le samedi", when: "le samedi" },
	{ key: "sunday", label: "Dimanches et jours fériés", when: "les dimanches et jours fériés" },
];

// The collector groups holidays with Sundays. A single non-Sunday in this
// bucket is necessarily a holiday, without duplicating the French calendar.
export function dayLabel(day: DayType, { from, to }: Pick<LinePeriod, "from" | "to">): string
{
	if (day === "sunday" && from === to)
	{
		return new Date(from + "T00:00:00Z").getUTCDay() === 0 ? "le dimanche" : "ce jour férié";
	}

	return DAY_TYPES.find(d => d.key === day)?.when ?? "";
}

const EMPTY: Counts = {
	planned: 0,
	measured: 0,
	on_time: 0,
	early: 0,
	late: 0,
	canceled: 0,
	skipped: 0,
	missing: 0,
	median_delay: null,
};

// A median cannot be summed from medians: the sum leaves it out rather than
// show a figure that was never measured.
export function sum(list: Counts[]): Counts
{
	const total = { ...EMPTY };
	for (const counts of list)
	{
		total.planned += counts.planned;
		total.measured += counts.measured;
		total.on_time += counts.on_time;
		total.early += counts.early;
		total.late += counts.late;
		total.canceled += counts.canceled;
		total.skipped += counts.skipped;
		total.missing += counts.missing;
	}

	if (list.length === 1)
	{
		total.median_delay = list[0]?.median_delay ?? null;
	}

	return total;
}

export function stopTotal(stop: Stop, day: DayType): Counts
{
	return sum(Object.values(stop.cells[day] ?? {}));
}

export function directionTotal(direction: Direction, day: DayType): Counts
{
	return sum(direction.stops.map((stop) => stopTotal(stop, day)));
}

// Every hour that has a planned passage, in the order of the day.
export function hours(stops: Stop[], day: DayType): { hour: number; counts: Counts }[]
{
	const byHour = new Map<number, Counts[]>();
	for (const stop of stops)
	{
		for (const [hour, counts] of Object.entries(stop.cells[day] ?? {}))
		{
			const list = byHour.get(Number(hour)) ?? [];
			list.push(counts);
			byHour.set(Number(hour), list);
		}
	}

	return [...byHour.entries()]
		.sort(([a], [b]) => a - b)
		.map(([hour, list]) => ({ hour, counts: sum(list) }));
}

// The days of the week the period has figures for, weekdays first.
export function dayTypes(period: LinePeriod): DayType[]
{
	return DAY_TYPES.map((d) => d.key).filter((day) =>
		period.directions.some((direction) => direction.stops.some((stop) => stop.cells[day] !== undefined))
	);
}

export type TenBuses = {
	onTime: number;
	late: number;
	early: number;
};

// Ten buses drawn from the measured passages, by largest remainder, so that the
// drawing adds up to ten and "6 on 10" never disagrees with a 61 % beside it.
export function tenBuses(counts: Counts): TenBuses | null
{
	if (counts.measured === 0)
	{
		return null;
	}

	const parts = [counts.on_time, counts.late, counts.early].map((n) => (n / counts.measured) * 10);
	const whole = parts.map(Math.floor);
	let left = 10 - whole.reduce((a, b) => a + b, 0);
	const order = parts
		.map((part, index) => ({ index, rest: part - Math.floor(part) }))
		.sort((a, b) => b.rest - a.rest || a.index - b.index);
	for (const { index } of order)
	{
		if (left === 0)
		{
			break;
		}

		whole[index] = (whole[index] ?? 0) + 1;
		left--;
	}

	const [onTime = 0, late = 0, early = 0] = whole;

	return { onTime, late, early };
}

// The direction a page asks for, or the first; a direction id no longer in the
// figures falls back to the first rather than to an empty page.
export function pickDirection(period: LinePeriod, wanted: number | null): Direction | null
{
	return period.directions.find((d) => d.direction === wanted) ?? period.directions[0] ?? null;
}

// The same stop in the other direction usually has another pole id: find it by name.
export function sameStop(direction: Direction, stop: Stop | null): Stop | null
{
	if (stop === null)
	{
		return null;
	}

	return direction.stops.find((s) => s.stop_id === stop.stop_id)
		?? direction.stops.find((s) => s.name !== "" && s.name === stop.name)
		?? null;
}
