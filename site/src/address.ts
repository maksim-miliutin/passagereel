// Typed addresses turned into a place on the map by the Géoplateforme geocoder
// (IGN, addresses from the Base Adresse Nationale). It is the only request the
// site sends anywhere but its own files, and it carries only what was typed.

import type { Point } from "./nearby";

export const GEOCODER = "https://data.geopf.fr/geocodage/search";
export const CREDIT = "Adresses\u00a0: Base Adresse Nationale, via la Géoplateforme de l'IGN";

// The geocoder answers nothing useful below three letters.
export const SHORTEST = 3;
const LONGEST = 200;
const RESULTS = 5;

export type Address = Point & {
	label: string; // "12 Rue Nationale 59000 Lille"
	city: string;
	postcode: string;
	kind: string; // housenumber, street, locality or municipality
};

export class AddressError extends Error
{
	constructor(readonly status: number | null, message: string)
	{
		super(message);
		this.name = "AddressError";
	}
}

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

// Addresses that match what was typed, the closest to near first when it is
// given. Too little text asks nothing and finds nothing.
export async function findAddresses(
	text: string,
	near: Point | null,
	get: Fetch = fetch,
	signal?: AbortSignal,
): Promise<Address[]>
{
	const typed = text.trim().slice(0, LONGEST);
	if (typed.length < SHORTEST)
	{
		return [];
	}

	const query = new URLSearchParams({ q: typed, index: "address", limit: String(RESULTS), autocomplete: "1" });
	if (near !== null)
	{
		query.set("lat", near.lat.toFixed(5));
		query.set("lon", near.lon.toFixed(5));
	}

	const response = await get(`${GEOCODER}?${query}`, signal === undefined ? {} : { signal });
	if (!response.ok)
	{
		const why = response.status === 429 ? "too many searches, try again in a moment" : `http ${response.status}`;
		throw new AddressError(response.status, `address search: ${why}`);
	}

	let body: unknown;
	try
	{
		body = await response.json();
	}
	catch
	{
		throw new AddressError(response.status, "address search: not json");
	}

	if (!isObject(body) || !Array.isArray(body.features))
	{
		throw new AddressError(response.status, "address search: not a list of places");
	}

	return body.features.flatMap(toAddress);
}

// A feature without a point or a label is dropped: it could not be shown or used.
function toAddress(feature: unknown): Address[]
{
	if (!isObject(feature) || !isObject(feature.geometry) || !isObject(feature.properties))
	{
		return [];
	}

	const [lon, lat] = Array.isArray(feature.geometry.coordinates) ? feature.geometry.coordinates : [];
	const { label, city, postcode, type } = feature.properties;
	if (typeof lat !== "number" || typeof lon !== "number" || typeof label !== "string" || label === "")
	{
		return [];
	}

	return [{
		lat,
		lon,
		label,
		city: typeof city === "string" ? city : "",
		postcode: typeof postcode === "string" ? postcode : "",
		kind: typeof type === "string" ? type : "",
	}];
}

function isObject(value: unknown): value is Record<string, unknown>
{
	return typeof value === "object" && value !== null && !Array.isArray(value);
}
