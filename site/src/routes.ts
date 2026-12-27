// Page addresses live after the # so that the site stays a set of static files:
// #ilevia, #ilevia/autour/50.63692,3.06349, #ilevia/ligne/C3?sens=1&arret=S1, #methode.
// Nothing after the # is sent to any server, the position included.

import type { Point } from "./nearby";

export type Route =
	| { page: "home" }
	| { page: "method" }
	| { page: "install" }
	| { page: "sources" }
	| { page: "towns" }
	| { page: "ranking" }
	| { page: "history"; line: string; against?: string }
	| { page: "lyon"; place: string; line?: string }
	| { page: "idf"; place: string; service?: string }
	| { page: "network"; network: string }
	| { page: "near"; network: string; at: Point }
	| { page: "line"; network: string; line: string; direction: number | null; stop: string | null }
	| { page: "missing" };

// The same shapes the nightly run gives network ids and line file names.
const NETWORK = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const LINE = /^[A-Za-z0-9_-]+$/u;
const POINT = /^(-?\d{1,2}(?:\.\d{1,7})?),(-?\d{1,3}(?:\.\d{1,7})?)$/u;
const DIRECTION = /^\d$/u;

// Five decimals keep a door (about a metre) and no false precision.
const DECIMALS = 5;

export function parseRoute(hash: string): Route
{
	const [rawPath = "", rawQuery = ""] = hash.replace(/^#\/?/u, "").split("?", 2);
	const path = rawPath.replace(/\/$/u, "");
	if (path === "")
	{
		return { page: "home" };
	}

	if (path === "idf/classement") return { page: "ranking" };
	if (path === "communes/comparer") return { page: "towns" };
	if (path === "donnees/etat") return { page: "sources" };
	if (path === "installation") return { page: "install" };
	const parts = path.split("/").map(decode);
	const [first, second, third] = parts;
	if (first === "lyon")
	{
		if (parts.length === 1) return { page: "lyon", place: "reseau" };
		if (!second || !/^(metropole|reseau|[0-9]{5})$/u.test(second)) return { page: "missing" };
		if (parts.length === 2) return { page: "lyon", place: second };
		if (parts.length === 4 && third === "ligne" && parts[3] && /^[a-zA-Z0-9]+$/u.test(parts[3]))
			return { page: "lyon", place: second, line: parts[3] };
		return { page: "missing" };
	}
	if (first === "idf" && second === "historique" && parts.length === 3 && third && /^(rer|transilien)-[a-z]$/u.test(third))
	{
		const against = new URLSearchParams(rawQuery).get("avec");
		if (against && against !== third && /^(rer|transilien)-[a-z]$/u.test(against))
		{
			return { page: "history", line: third, against };
		}
		return { page: "history", line: third };
	}

	if (first === "idf" && parts.length === 2 && second && /^(grand-paris|agglomeration|region|[0-9]{5})$/u.test(second))
	{
		const service = new URLSearchParams(rawQuery).get("ligne");
		if (service && /^\d{5}$/u.test(second)) return { page: "idf", place: second, service };
		return { page: "idf", place: second };
	}

	if (parts.length === 1 && first === "methode")
	{
		return { page: "method" };
	}

	if (first === undefined || !NETWORK.test(first))
	{
		return { page: "missing" };
	}

	if (parts.length === 1)
	{
		return { page: "network", network: first };
	}

	if (parts.length === 3 && second === "autour" && third !== undefined)
	{
		const at = point(third);

		return at === null ? { page: "missing" } : { page: "near", network: first, at };
	}

	if (parts.length === 3 && second === "ligne" && third !== undefined && LINE.test(third))
	{
		const query = new URLSearchParams(rawQuery);
		const sens = query.get("sens");
		const arret = query.get("arret");

		return {
			page: "line",
			network: first,
			line: third,
			direction: sens !== null && DIRECTION.test(sens) ? Number(sens) : null,
			stop: arret !== null && arret !== "" ? arret : null,
		};
	}

	return { page: "missing" };
}

export function routeHash(route: Route): string
{
	switch (route.page)
	{
		case "home":
		case "missing":
			return "#";
		case "ranking":
			return "#idf/classement";
		case "towns":
			return "#communes/comparer";
		case "sources":
			return "#donnees/etat";
		case "install":
			return "#installation";
		case "method":
			return "#methode";
		case "history":
			return `#idf/historique/${route.line}` + (route.against ? "?avec=" + route.against : "");
		case "lyon":
			return "#lyon/" + route.place + (route.line ? "/ligne/" + route.line : "");
		case "idf":
			return `#idf/${route.place}` + (route.service ? "?ligne=" + encodeURIComponent(route.service) : "");
		case "network":
			return `#${route.network}`;
		case "near":
			return `#${route.network}/autour/${route.at.lat.toFixed(DECIMALS)},${route.at.lon.toFixed(DECIMALS)}`;
		case "line":
		{
			const query = new URLSearchParams();
			if (route.direction !== null)
			{
				query.set("sens", String(route.direction));
			}

			if (route.stop !== null)
			{
				query.set("arret", route.stop);
			}

			const tail = query.size > 0 ? `?${query}` : "";

			return `#${route.network}/ligne/${route.line}${tail}`;
		}
	}
}

function point(text: string): Point | null
{
	const found = POINT.exec(text);
	if (found === null)
	{
		return null;
	}

	const lat = Number(found[1]);
	const lon = Number(found[2]);
	if (Math.abs(lat) > 90 || Math.abs(lon) > 180)
	{
		return null;
	}

	return { lat, lon };
}

function decode(part: string): string
{
	try
	{
		return decodeURIComponent(part);
	}
	catch
	{
		// A broken escape matches no pattern below and ends on the missing page.
		return "%";
	}
}
