// Stops found by name, on the device: the typed text never leaves the browser.

import type { Stops } from "./figures";
import { SAME_STOP, distance } from "./nearby";

export type StopHit = {
	name: string;
	lat: number;
	lon: number;
	routes: string[]; // the lines that stop there, in the order people number them
};

// Below two letters nearly every stop matches and the list says nothing.
export const SHORTEST = 2;
const RESULTS = 5;

const routes = new Intl.Collator("fr", { numeric: true });

// Every typed word must start a word of the name: "rep" finds République,
// "gare lil" finds Gare Lille Flandres, accents and case do not matter.
export function findStops(stops: Stops, text: string, limit: number = RESULTS): StopHit[]
{
	const typed = words(text);
	if (typed.join("").length < SHORTEST)
	{
		return [];
	}

	const found: { hit: StopHit; first: { lat: number; lon: number }; starts: boolean }[] = [];
	for (const stop of stops.stops)
	{
		const name = words(stop.name);
		if (!typed.every((word) => name.some((part) => part.startsWith(word))))
		{
			continue;
		}

		// Poles of one stop share a name a street apart: one hit, not one per pole.
		const same = found.find((f) => sameName(f.hit.name, stop.name) && distance(f.first, stop) <= SAME_STOP);
		const served = stop.serves.flatMap(([key]) => stops.lines[key]?.route ?? []);
		if (same !== undefined)
		{
			same.hit.routes = unique([...same.hit.routes, ...served]);
			continue;
		}

		found.push({
			hit: { name: stop.name, lat: stop.lat, lon: stop.lon, routes: unique(served) },
			first: stop,
			starts: name[0]?.startsWith(typed[0] ?? "") ?? false,
		});
	}

	return found
		.sort((a, b) => Number(b.starts) - Number(a.starts) || a.hit.name.localeCompare(b.hit.name, "fr"))
		.slice(0, limit)
		.map((f) => f.hit);
}

export function words(text: string): string[]
{
	return text
		.normalize("NFD")
		.replace(/\p{M}/gu, "")
		.toLocaleLowerCase("fr")
		.split(/[^\p{L}\p{N}]+/u)
		.filter((word) => word !== "");
}

function sameName(a: string, b: string): boolean
{
	return words(a).join(" ") === words(b).join(" ");
}

function unique(list: string[]): string[]
{
	return [...new Set(list)].sort(routes.compare);
}
