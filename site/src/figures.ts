// The figures the nightly run writes, as the site reads them, and the few sums
// the site makes from them. Every figure arrives as a count, so a share can
// always be shown with the number of passages it rests on.

export type PeriodKey = "30d" | "all";
export type DayType = "weekday" | "saturday" | "sunday";

export type Counts = {
	planned: number;
	measured: number;
	on_time: number;
	early: number;
	late: number;
	canceled: number;
	skipped: number;
	missing: number;
	median_delay: number | null; // seconds
};

export type LineCounts = Counts & {
	trips: number;
	trips_seen: number;
	trips_canceled: number;
	delays: number[]; // passages per delay class, see Method.delay_edges
};

export type Method = {
	early: number;
	late: number;
	gap: number;
	fresh: number;
	delay_edges: number[];
};

// "#rrggbb" from the schedule, or null when it gives none the site can trust.
export type Paint = {
	color: string | null;
	text_color: string | null;
};

export type LineEntry = Paint & {
	route_id: string;
	route: string;
	key: string;
	periods: Partial<Record<PeriodKey, LineCounts>>;
};

export type Network = {
	id: string;
	name: string;
	licence: string;
	source: string;
	generated_at: string;
	first_day: string;
	last_day: string;
	days: number;
	method: Method;
	periods: Record<PeriodKey, { from: string; to: string }>;
	lines: LineEntry[];
};

export type Stop = {
	stop_id: string;
	name: string;
	cells: Partial<Record<DayType, Record<string, Counts>>>; // by local hour, "0" to "23"
};

export type Direction = {
	direction: number | null;
	stops: Stop[];
};

export type LinePeriod = {
	from: string;
	to: string;
	line: LineCounts;
	directions: Direction[];
};

export type Line = {
	route_id: string;
	route: string;
	periods: Partial<Record<PeriodKey, LinePeriod>>;
};

// One network the site can show, as data/networks.json lists it.
export type NetworkListing = {
	last_day?: string;
	id: string;
	name: string;
	place: string; // the city or region people choose it by
};

// One stop and the lines that stop there, each as [line key, direction].
export type PlacedStop = {
	id: string;
	name: string;
	lat: number;
	lon: number;
	serves: [string, number | null][];
};

export type StopLine = Paint & {
	route: string;
	directions: { direction: number | null; to: string }[]; // "to" is the last stop
};

export type Stops = {
	lines: Record<string, StopLine>; // by line key
	stops: PlacedStop[];
	unplaced: number; // stops the schedule gives no usable position for
};

export type Share = {
	part: number;
	whole: number;
	value: number | null; // part / whole, or null when whole is zero
};

// Below this many measured passages a share says more about chance than about
// the line, and the site says so instead of showing it.
export const MIN_MEASURES = 20;

export class FiguresError extends Error
{
	constructor(readonly path: string, readonly status: number | null, message: string)
	{
		super(message);
		this.name = "FiguresError";
	}
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export async function loadNetwork(id: string, get: Fetch = fetch): Promise<Network>
{
	const network = await load(`data/${id}/network.json`, get);
	if (!isObject(network) || !Array.isArray(network.lines) || !isObject(network.method))
	{
		throw new FiguresError(`data/${id}/network.json`, null, "not a network file");
	}

	return network as Network;
}

export async function loadLine(network: string, key: string, get: Fetch = fetch): Promise<Line>
{
	const path = `data/${network}/lines/${key}.json`;
	const line = await load(path, get);
	if (!isObject(line) || !isObject(line.periods))
	{
		throw new FiguresError(path, null, "not a line file");
	}

	return line as Line;
}

export async function loadNetworks(get: Fetch = fetch): Promise<NetworkListing[]>
{
	const path = "data/networks.json";
	const listing = await load(path, get);
	if (!isObject(listing) || !Array.isArray(listing.networks))
	{
		throw new FiguresError(path, null, "not a network list");
	}

	return listing.networks as NetworkListing[];
}

export async function loadStops(network: string, get: Fetch = fetch): Promise<Stops>
{
	const path = `data/${network}/stops.json`;
	const stops = await load(path, get);
	if (!isObject(stops) || !Array.isArray(stops.stops) || !isObject(stops.lines))
	{
		throw new FiguresError(path, null, "not a stops file");
	}

	return stops as Stops;
}

export function share(part: number, whole: number): Share
{
	return { part, whole, value: whole > 0 ? part / whole : null };
}

// Of the passages that have a time from the feed, how many were on time.
export function onTimeShare(counts: Counts): Share
{
	return share(counts.on_time, counts.measured);
}

// Of the passages that should have run, how many have a time from the feed.
// Cancelled trips and skipped stops are left out: the feed did say something.
export function measuredShare(counts: Counts): Share
{
	return share(counts.measured, counts.planned - counts.canceled - counts.skipped);
}

// Of the trips watched, how many the feed mentioned at all.
export function tripsSeenShare(counts: LineCounts): Share
{
	return share(counts.trips_seen, counts.trips);
}

export function cancelledShare(counts: LineCounts): Share
{
	return share(counts.trips_canceled, counts.trips);
}

export function enough(counts: Counts): boolean
{
	return counts.measured >= MIN_MEASURES;
}

const percent = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 0 });
const whole = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 });
const day = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export function formatShare(value: Share): string
{
	return value.value === null ? "pas de données" : percent.format(value.value);
}

export function formatCount(value: number): string
{
	return whole.format(value);
}

// A delay in whole minutes, the way a passenger says it.
export function formatDelay(seconds: number): string
{
	const minutes = Math.round(Math.abs(seconds) / 60);
	if (minutes === 0)
	{
		return "à l'heure";
	}

	return seconds > 0 ? `${minutes} min de retard` : `${minutes} min d'avance`;
}

export function formatDay(iso: string): string
{
	return day.format(new Date(`${iso}T00:00:00Z`));
}

export function formatPeriod({ from, to }: { from: string; to: string }): string
{
	return from === to ? "le " + formatDay(from) : `du ${formatDay(from)} au ${formatDay(to)}`;
}

// Labels for the delay classes, one more than there are edges.
export function delayLabels(edges: number[]): string[]
{
	const labels: string[] = [];
	for (let n = 0; n <= edges.length; n++)
	{
		labels.push(delayLabel(edges[n - 1], edges[n]));
	}

	return labels;
}

function delayLabel(low: number | undefined, high: number | undefined): string
{
	if (low === undefined && high === undefined)
	{
		return "tous les passages";
	}

	if (low === undefined)
	{
		const top = high ?? 0;

		return top <= 0 ? `plus de ${minutes(-top)} min d'avance` : `moins de ${minutes(top)} min de retard`;
	}

	if (high === undefined)
	{
		return low < 0 ? `moins de ${minutes(-low)} min d'avance` : `plus de ${minutes(low)} min de retard`;
	}

	if (high < 0)
	{
		return `${minutes(-high)} à ${minutes(-low)} min d'avance`;
	}

	if (high === 0)
	{
		return `jusqu'à ${minutes(-low)} min d'avance`;
	}

	if (low < 0)
	{
		return `de ${minutes(-low)} min d'avance à ${minutes(high)} min de retard`;
	}

	return low === 0 ? `jusqu'à ${minutes(high)} min de retard` : `${minutes(low)} à ${minutes(high)} min de retard`;
}

function minutes(seconds: number): string
{
	return whole.format(seconds / 60);
}

async function load(path: string, get: Fetch): Promise<unknown>
{
	// no-cache: GitHub Pages lets a browser keep files for ten minutes, and the
	// figures change overnight; the server answers "not modified" cheaply.
	const response = await get(path, { cache: "no-cache" });
	if (!response.ok)
	{
		throw new FiguresError(path, response.status, `${path}: http ${response.status}`);
	}

	try
	{
		return await response.json();
	}
	catch
	{
		throw new FiguresError(path, response.status, `${path}: not json`);
	}
}

function isObject(value: unknown): value is Record<string, unknown>
{
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
