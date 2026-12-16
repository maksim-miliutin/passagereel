// The stops and lines near a place, worked out in the browser from stops.json.
// Distances are straight lines on the map, not walking routes: the site says
// "à vol d'oiseau" and does not turn them into walking times it cannot check.

import type { Paint, PlacedStop, Stops } from "./figures";

export type Point = {
	lat: number;
	lon: number;
};

export type NearLine = Paint & {
	key: string;
	route: string;
	direction: number | null;
	to: string;
};

// The poles of one stop: same name, a street apart, often one per direction.
export type NearStop = {
	name: string;
	distance: number; // metres to the closest pole
	poles: PlacedStop[]; // closest first
	lines: NearLine[];
};

export type LineNearby = Paint & {
	key: string;
	route: string;
	stop: string; // the closest stop on this line
	distance: number; // metres to it
	directions: { direction: number | null; to: string }[]; // served at that stop
};

export const RADIUS = 500; // metres, a few minutes on foot
export const SAME_STOP = 300; // poles of one name closer than this are one stop

const EARTH = 6_371_008.8; // mean radius in metres
const RAD = Math.PI / 180;
const routes = new Intl.Collator("fr", { numeric: true });
const metres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const kilometres = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

// Great-circle distance in metres; at a city's scale it is off by well under a metre.
export function distance(a: Point, b: Point): number
{
	const lat = (b.lat - a.lat) * RAD;
	const lon = (b.lon - a.lon) * RAD;
	const h = Math.sin(lat / 2) ** 2 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * Math.sin(lon / 2) ** 2;

	return 2 * EARTH * Math.asin(Math.min(1, Math.sqrt(h)));
}

// The stops within radius of here, closest first. Poles that share a name and
// stand within SAME_STOP of the closest one are shown as one stop, so a street
// with a pole on each side reads as one place to wait, not two.
export function nearStops(stops: Stops, here: Point, radius: number = RADIUS): NearStop[]
{
	const close = stops.stops
		.map((stop) => ({ stop, metres: distance(here, stop) }))
		.filter((found) => found.metres <= radius)
		.sort((a, b) => a.metres - b.metres || a.stop.id.localeCompare(b.stop.id));

	const groups: { first: PlacedStop; poles: PlacedStop[]; away: number }[] = [];
	for (const { stop, metres: away } of close)
	{
		const same = groups.find((group) => sameName(group.first.name, stop.name) && distance(group.first, stop) <= SAME_STOP);
		if (same === undefined)
		{
			groups.push({ first: stop, poles: [stop], away });
		}
		else
		{
			same.poles.push(stop);
		}
	}

	return groups.map((group) => ({
		name: group.first.name,
		distance: group.away,
		poles: group.poles,
		lines: linesAt(stops, group.poles),
	}));
}

// One line at a stop, both directions together, for the list of a stop.
export type NearRow = Paint & {
	key: string;
	route: string;
	to: string[]; // last stops of the directions served here, never empty names
	direction: number | null; // the first direction served here
	pole: string | null; // a pole of the stop where that direction stops
};

export function rowsOf(stop: NearStop): NearRow[]
{
	const rows: NearRow[] = [];
	for (const line of stop.lines)
	{
		const row = rows.find((r) => r.key === line.key);
		if (row !== undefined)
		{
			if (line.to !== "" && !row.to.includes(line.to))
			{
				row.to.push(line.to);
			}

			continue;
		}

		const pole = stop.poles.find((p) => p.serves.some(([key, d]) => key === line.key && d === line.direction));
		rows.push({
			key: line.key,
			route: line.route,
			color: line.color,
			text_color: line.text_color,
			to: line.to === "" ? [] : [line.to],
			direction: line.direction,
			pole: pole?.id ?? null,
		});
	}

	return rows;
}

// Each line once, at the closest stop where it passes; a stop that adds no line
// is left out. Listing the same line under every stop says nothing new.
export function closestRows(near: NearStop[]): { stop: NearStop; rows: NearRow[] }[]
{
	const shown = new Set<string>();
	const blocks: { stop: NearStop; rows: NearRow[] }[] = [];
	for (const stop of near)
	{
		const rows = rowsOf(stop).filter((row) => !shown.has(row.key));
		for (const row of rows)
		{
			shown.add(row.key);
		}

		if (rows.length > 0)
		{
			blocks.push({ stop, rows });
		}
	}

	return blocks;
}

// Every line that stops near here, once, with its closest stop.
export function nearLines(near: NearStop[]): LineNearby[]
{
	// Only the directions served at the closest stop are kept: the other one may
	// leave from a street further away, and pointing there would mislead.
	const found = new Map<string, { line: LineNearby; at: NearStop }>();
	for (const stop of near)
	{
		for (const line of stop.lines)
		{
			const known = found.get(line.key);
			if (known === undefined)
			{
				const entry = {
					key: line.key,
					route: line.route,
					color: line.color,
					text_color: line.text_color,
					stop: stop.name,
					distance: stop.distance,
					directions: [{ direction: line.direction, to: line.to }],
				};
				found.set(line.key, { line: entry, at: stop });
			}
			else if (known.at === stop)
			{
				known.line.directions.push({ direction: line.direction, to: line.to });
			}
		}
	}

	return [...found.values()].map((known) => known.line).sort((a, b) => a.distance - b.distance || routes.compare(a.route, b.route));
}

// The middle of a network's stops, to point the address search at the right town.
export function centre(stops: Stops): Point | null
{
	if (stops.stops.length === 0)
	{
		return null;
	}

	const lat = stops.stops.reduce((sum, stop) => sum + stop.lat, 0) / stops.stops.length;
	const lon = stops.stops.reduce((sum, stop) => sum + stop.lon, 0) / stops.stops.length;

	return { lat, lon };
}

export function formatDistance(away: number): string
{
	// Tens of metres: a position from an address is no finer than that.
	const tens = Math.max(10, Math.round(away / 10) * 10);
	if (tens < 1000)
	{
		return `${metres.format(tens)} m`;
	}

	return `${kilometres.format(away / 1000)} km`;
}

function linesAt(stops: Stops, poles: PlacedStop[]): NearLine[]
{
	const lines: NearLine[] = [];
	const seen = new Set<string>();
	for (const pole of poles)
	{
		for (const [key, direction] of pole.serves)
		{
			const line = stops.lines[key];
			const id = JSON.stringify([key, direction]);
			if (line === undefined || seen.has(id))
			{
				// A key missing from the file would show a line without a number.
				continue;
			}

			seen.add(id);
			const to = line.directions.find((d) => d.direction === direction)?.to ?? "";
			lines.push({ key, route: line.route, color: line.color, text_color: line.text_color, direction, to });
		}
	}

	return lines.sort((a, b) => routes.compare(a.route, b.route) || order(a.direction) - order(b.direction));
}

function order(direction: number | null): number
{
	return direction ?? Number.MAX_SAFE_INTEGER;
}

function sameName(a: string, b: string): boolean
{
	return a.trim().toLocaleLowerCase("fr") === b.trim().toLocaleLowerCase("fr");
}
