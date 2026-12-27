export type Town = { code: string; name: string; metro: boolean; count: number; postal: string[] };
export type Line = { code: string; mode: string; color: string; ends: string[] };
export type Stop = {
	id: number; name: string; city: string; district: string | null;
	source: "tcl" | "conflict" | "boundary"; x: number; y: number;
	pmr?: boolean | null; lift?: boolean | null; escalator?: boolean | null;
	services: Record<string, string[]>;
};
export type Catalog = { day: string; cities: Town[]; lines: Line[] };

export function fold(value: string)
{
	return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/œ/g, "oe")
		.replace(/[^a-z0-9]+/g, " ").trim();
}

export function districtFor(query: string)
{
	const postal = query.replace(/\s/gu, "");
	return /^6900[1-9]$/u.test(postal) ? "6938" + postal.at(-1) : undefined;
}

export function searchTowns(cities: Town[], area: string, query: string)
{
	const term = fold(query);
	const postal = query.replace(/\s/gu, "");
	return cities.filter(town => (area !== "metropole" || town.metro)
		&& (fold(town.name).includes(term) || town.code.startsWith(term) || town.postal.includes(postal)))
		.sort((a, b) => Number(b.postal.includes(postal)) - Number(a.postal.includes(postal))
			|| a.name.localeCompare(b.name, "fr"));
}

export function localStops(points: Stop[], place: string)
{
	return points.filter(p => p.city === place || p.district === place);
}

export function services(lines: Line[], points: Stop[], mode: string, query: string)
{
	const term = fold(query);
	const here = new Set<string>();
	const matched = new Set<string>();
	for (const point of points)
	{
		const hit = term && fold(point.name).includes(term);
		for (const code of Object.keys(point.services))
		{
			here.add(code);
			if (hit) matched.add(code);
		}
	}
	return lines.filter(line => here.has(line.code) && (!mode || mode === line.mode)
		&& (matched.has(line.code) || fold([line.code, ...line.ends].join(" ")).includes(term)))
		.sort((a, b) => Number(fold(b.code) === term) - Number(fold(a.code) === term)
			|| a.code.localeCompare(b.code, "fr", { numeric: true }));
}

async function read(path: string)
{
	const response = await fetch("lyon/" + path + ".json", { cache: "no-cache" });
	if (!response.ok) throw new Error("Missing TCL export");
	return response.json();
}

export async function catalog(): Promise<Catalog>
{
	const data = await read("index") as Catalog;
	if (!/^\d{4}-\d{2}-\d{2}$/u.test(data?.day) || !Array.isArray(data.cities) || !Array.isArray(data.lines))
		throw new Error("Invalid TCL directory");
	return data;
}

export async function stops(day: string): Promise<Stop[]>
{
	const data = await read("stops") as { day: string; points: Stop[] };
	if (data.day !== day || !Array.isArray(data.points)) throw new Error("Stale TCL export");
	return data.points;
}

export function availability(value: boolean | null | undefined)
{
	if (value == null) return "non renseigné";
	return value ? "oui" : "non";
}

export function accessible(points: Stop[], filter: string)
{
	if (filter === "pmr") return points.filter(p => p.pmr === true);
	if (filter === "lift") return points.filter(p => p.lift === true);
	if (filter === "escalator") return points.filter(p => p.escalator === true);
	return points;
}
