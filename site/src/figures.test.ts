import { describe, expect, test } from "vitest";

import {
	type Counts,
	FiguresError,
	type LineCounts,
	cancelledShare,
	delayLabels,
	enough,
	formatDay,
	formatDelay,
	formatShare,
	loadLine,
	loadNetwork,
	loadNetworks,
	loadStops,
	measuredShare,
	onTimeShare,
	share,
	tripsSeenShare,
} from "./figures";

const counts: Counts = {
	planned: 100,
	measured: 80,
	on_time: 60,
	early: 5,
	late: 15,
	canceled: 8,
	skipped: 2,
	missing: 10,
	median_delay: 95,
};

const line: LineCounts = { ...counts, trips: 40, trips_seen: 36, trips_canceled: 4, delays: [0, 1, 2] };

function answer(status: number, body: string): Response
{
	return new Response(body, { status });
}

describe("shares", () =>
{
	test("the on-time share rests on measured passages only", () =>
	{
		expect(onTimeShare(counts)).toEqual({ part: 60, whole: 80, value: 0.75 });
	});

	test("cancelled trips and skipped stops are not counted as missing data", () =>
	{
		expect(measuredShare(counts)).toEqual({ part: 80, whole: 90, value: 80 / 90 });
	});

	test("trip shares rest on the trips watched", () =>
	{
		expect(tripsSeenShare(line).value).toBe(0.9);
		expect(cancelledShare(line).value).toBe(0.1);
	});

	test("nothing measured gives no share rather than zero", () =>
	{
		expect(share(0, 0).value).toBeNull();
		expect(formatShare(share(0, 0))).toBe("pas de données");
	});

	test("a share needs twenty measured passages to be shown", () =>
	{
		expect(enough({ ...counts, measured: 19 })).toBe(false);
		expect(enough({ ...counts, measured: 20 })).toBe(true);
	});
});

describe("words", () =>
{
	test("shares are written the French way, the sign kept on the number's line", () =>
	{
		// Node and browsers differ on which non-breaking space they put there.
		expect(formatShare(share(68, 100))).toMatch(/^68[  ]%$/u);
	});

	test("delays are said in whole minutes", () =>
	{
		expect(formatDelay(95)).toBe("2 min de retard");
		expect(formatDelay(-70)).toBe("1 min d'avance");
		expect(formatDelay(25)).toBe("à l'heure");
	});

	test("days are written in full", () =>
	{
		expect(formatDay("2026-12-11")).toBe("11 décembre 2026");
	});

	test("every delay class gets a label, early ones first", () =>
	{
		expect(delayLabels([-60, 0, 60, 180, 300, 600, 1200])).toEqual([
			"plus de 1 min d'avance",
			"jusqu'à 1 min d'avance",
			"jusqu'à 1 min de retard",
			"1 à 3 min de retard",
			"3 à 5 min de retard",
			"5 à 10 min de retard",
			"10 à 20 min de retard",
			"plus de 20 min de retard",
		]);
	});
});

describe("loading", () =>
{
	test("a network file is fetched beside the page, never from the browser cache", async () =>
	{
		const asked: [string, RequestInit | undefined][] = [];
		const network = await loadNetwork("ilevia", async (path, init) =>
		{
			asked.push([path, init]);

			return answer(200, JSON.stringify({ id: "ilevia", lines: [], method: {} }));
		});

		expect(network.id).toBe("ilevia");
		expect(asked).toEqual([["data/ilevia/network.json", { cache: "no-cache" }]]);
	});

	test("a missing line file says which file and why", async () =>
	{
		const missing = loadLine("ilevia", "C3", async () => answer(404, "Not Found"));

		await expect(missing).rejects.toThrow(FiguresError);
		await expect(missing).rejects.toMatchObject({ path: "data/ilevia/lines/C3.json", status: 404 });
	});

	test("a page that is not json is refused", async () =>
	{
		const html = loadNetwork("ilevia", async () => answer(200, "<!doctype html>"));

		await expect(html).rejects.toThrow("not json");
	});

	test("json of the wrong shape is refused", async () =>
	{
		const wrong = loadNetwork("ilevia", async () => answer(200, "[]"));

		await expect(wrong).rejects.toThrow("not a network file");
	});

	test("the network list and a network's stops come from their own files", async () =>
	{
		const asked: string[] = [];
		const get = async (path: string): Promise<Response> =>
		{
			asked.push(path);

			return answer(200, path.endsWith("networks.json")
				? JSON.stringify({ networks: [{ id: "ilevia", name: "ilévia", place: "Lille" }] })
				: JSON.stringify({ lines: {}, stops: [], unplaced: 0 }));
		};

		expect((await loadNetworks(get))[0]?.place).toBe("Lille");
		expect((await loadStops("ilevia", get)).stops).toEqual([]);
		expect(asked).toEqual(["data/networks.json", "data/ilevia/stops.json"]);
	});

	test("a stops file of the wrong shape is refused", async () =>
	{
		await expect(loadStops("ilevia", async () => answer(200, "{}"))).rejects.toThrow("not a stops file");
		await expect(loadStops("ilevia", async () => answer(200, '{"lines": {}}'))).rejects.toThrow("not a stops file");
		await expect(loadStops("ilevia", async () => answer(200, '{"stops": []}'))).rejects.toThrow("not a stops file");
		await expect(loadNetworks(async () => answer(200, "{}"))).rejects.toThrow("not a network list");
		await expect(loadNetworks(async () => answer(200, "null"))).rejects.toThrow("not a network list");
	});
});
