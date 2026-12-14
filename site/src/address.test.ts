import { describe, expect, test } from "vitest";

import { AddressError, GEOCODER, findAddresses } from "./address";

// Shaped like the geocoder's answer, with a made-up place.
const FEATURE = {
	type: "Feature",
	geometry: { type: "Point", coordinates: [3.0634, 50.6369] },
	properties: {
		label: "1 Rue de l'Exemple 59000 Ville-Exemple",
		score: 0.97,
		type: "housenumber",
		postcode: "59000",
		citycode: "59999",
		city: "Ville-Exemple",
		context: "59, Nord, Hauts-de-France",
		_type: "address",
	},
};

function answer(status: number, body: unknown): Response
{
	return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
}

describe("address search", () =>
{
	test("too little text asks nothing", async () =>
	{
		const asked: string[] = [];

		const found = await findAddresses("  ru ", null, async (url) =>
		{
			asked.push(url);

			return answer(200, { features: [] });
		});

		expect(found).toEqual([]);
		expect(asked).toEqual([]);
	});

	test("the query asks for addresses near the network's middle", async () =>
	{
		const asked: URL[] = [];
		const get = async (url: string): Promise<Response> =>
		{
			asked.push(new URL(url));

			return answer(200, { type: "FeatureCollection", features: [] });
		};

		await findAddresses(" 1 rue de l'exemple ", { lat: 50.6369214, lon: 3.0634861 }, get);
		await findAddresses("1 rue de l'exemple", null, get);

		expect(`${asked[0]?.origin}${asked[0]?.pathname}`).toBe(GEOCODER);
		expect(Object.fromEntries(asked[0]?.searchParams ?? [])).toEqual({
			q: "1 rue de l'exemple",
			index: "address",
			limit: "5",
			autocomplete: "1",
			lat: "50.63692",
			lon: "3.06349",
		});
		expect(asked[1]?.searchParams.has("lat")).toBe(false);
	});

	test("a found address keeps latitude and longitude the right way round", async () =>
	{
		const found = await findAddresses("1 rue de l'exemple", null, async () => answer(200, { features: [FEATURE] }));

		expect(found).toEqual([{
			lat: 50.6369,
			lon: 3.0634,
			label: "1 Rue de l'Exemple 59000 Ville-Exemple",
			city: "Ville-Exemple",
			postcode: "59000",
			kind: "housenumber",
		}]);
	});

	test("a place without a point or a label is dropped", async () =>
	{
		const broken = [
			{ ...FEATURE, geometry: { type: "Point", coordinates: [3.0634] } },
			{ ...FEATURE, geometry: { type: "Point", coordinates: ["3.0634", 50.6369] } },
			{ ...FEATURE, properties: { ...FEATURE.properties, label: "" } },
			"nonsense",
			null,
			FEATURE,
		];

		const found = await findAddresses("1 rue de l'exemple", null, async () => answer(200, { features: broken }));

		expect(found).toHaveLength(1);
	});

	test("a busy geocoder says to try again rather than finding nothing", async () =>
	{
		const busy = findAddresses("1 rue de l'exemple", null, async () => answer(429, "Too Many Requests"));

		await expect(busy).rejects.toThrow(AddressError);
		await expect(busy).rejects.toMatchObject({ status: 429, message: expect.stringContaining("try again") });
	});

	test("an answer that is not a list of places is refused", async () =>
	{
		await expect(findAddresses("abc", null, async () => answer(200, "<html>"))).rejects.toThrow("not json");
		await expect(findAddresses("abc", null, async () => answer(200, { error: 1 }))).rejects.toThrow("not a list");
	});

	test("a search can be called off when the text changes", async () =>
	{
		const stop = new AbortController();
		let seen: AbortSignal | null | undefined;

		await findAddresses("abc", null, async (_url, init) =>
		{
			seen = init?.signal;

			return answer(200, { features: [] });
		}, stop.signal);

		expect(seen).toBe(stop.signal);
	});
});
