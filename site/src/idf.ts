import { FiguresError } from "./figures";

import { postalMatches } from "./postal";

export const areas = {
	"grand-paris": "Métropole du Grand Paris",
	agglomeration: "Agglomération de Paris",
	region: "Île-de-France",
};

export type Area = keyof typeof areas;
export type Commune = { code: string; name: string; metro: boolean; urban: boolean; count: number };
export type Directory = {
	cities: Commune[];
	updated: string;
	month: string;
	routes: number;
	measured: number;
};

export type Service = {
	id: string;
	number: string;
	mode: string;
	operator: string;
	rate: number | null;
	stops: string[];
};

export const modes: Record<string, string> = {
	RapidTransit: "RER", LocalTrain: "Transilien", Metro: "Métro", Tramway: "Tramway",
	Bus: "Bus", regionalRail: "TER", RailShuttle: "Navette", CableWay: "Téléphérique", Funicular: "Funiculaire",
};

function normalize(text: string): string
{
	return text.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe")
		.replace(/[^a-z0-9]+/g, " ").trim();
}

export function findCities(cities: Commune[], area: Area, query: string): Commune[]
{
	const term = normalize(query);
	const postal = postalMatches(query);
	return cities.filter(city =>
		(area === "region" || (area === "grand-paris" ? city.metro : city.urban))
		&& (normalize(city.name).includes(term) || city.code.startsWith(term) || postal.includes(city.code))
	).sort((a, b) => Number(postal.includes(b.code)) - Number(postal.includes(a.code))
		|| Number(b.code === "75056") - Number(a.code === "75056") || a.name.localeCompare(b.name, "fr"));
}

export function findServices(lines: Service[], mode: string, query: string): Service[]
{
	const term = normalize(query);
	return lines.filter(line => (!mode || mode === line.mode) && (
		!term || normalize([modes[line.mode], line.number, line.operator, ...line.stops].join(" ")).includes(term)
	)).sort((a, b) => Number(b.rate !== null) - Number(a.rate !== null)
		|| Object.keys(modes).indexOf(a.mode) - Object.keys(modes).indexOf(b.mode)
		|| a.number.localeCompare(b.number, "fr", { numeric: true }));
}

export async function read(file: string): Promise<unknown>
{
	const path = `ile-de-france/${file}.json`;
	const response = await fetch(path, { cache: "no-cache" });
	if (!response.ok) throw new FiguresError(path, response.status, "Missing directory");
	return response.json();
}

export async function directory(): Promise<Directory>
{
	const data = await read("index") as Directory;
	if (!Array.isArray(data?.cities) || !/^\d{4}-\d{2}$/.test(data.month)
		|| !/^\d{4}-\d{2}-\d{2}$/.test(data.updated)) throw new Error("Invalid directory");
	return data;
}

export async function services(city: Commune, month: string): Promise<Service[]>
{
	if (!/^\d{5}$/.test(city.code)) throw new Error("Invalid commune");
	const data = await read(city.code.slice(0, 2)) as { month: string; cities: Record<string, Service[]> };
	const lines = data?.cities?.[city.code];
	if (data.month !== month || !Array.isArray(lines) || lines.length !== city.count
		|| lines.some(line => !Array.isArray(line.stops) || (line.rate !== null
			&& (!Number.isFinite(line.rate) || line.rate < 0 || line.rate > 100))))
	{
		throw new Error("Inconsistent report");
	}
	return lines;
}
