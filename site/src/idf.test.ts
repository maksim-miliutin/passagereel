import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, expect, test, vi } from "vitest";

import { type Service, findCities, findServices, services } from "./idf";
import { Lines } from "./pages/Paris";
import { parseRoute, routeHash } from "./routes";

const paris = { name: "Paris", code: "75056", metro: true, urban: true, count: 2 };
const cities = [
	{ ...paris, name: "Saint-Denis", code: "93066" },
	{ ...paris, name: "Versailles", code: "78646", metro: false },
	{ ...paris, name: "Provins", code: "77379", metro: false, urban: false },
	paris,
];
const train: Service = {
	id: "A", mode: "RapidTransit", number: "A", operator: "SNCF", rate: 86.422, stops: ["Châtelet"],
};
const bus: Service = { ...train, mode: "Bus", id: "B", rate: null, stops: ["Gare du Nord"] };

afterEach(() => vi.unstubAllGlobals());

test("area boundaries overlap, search accepts names or codes", () =>
{
	expect(findCities(cities, "grand-paris", "").map(city => city.code)).toEqual(["75056", "93066"]);
	expect(findCities(cities, "agglomeration", "")).toHaveLength(3);
	expect(findCities(cities, "region", "")).toHaveLength(4);
	expect(findCities(cities, "region", "saint denis")).toEqual([cities[0]]);
	expect(findCities(cities, "region", "78646")).toEqual([cities[1]]);
});

test("filtering stops and modes keeps the SNCF rate on its own line", () =>
{
	expect(findServices([bus, train], "", "chatelet")).toEqual([train]);
	expect(findServices([bus, train], "Bus", "A")).toEqual([bus]);
	const html = renderToStaticMarkup(createElement(Lines, { lines: [bus, train], month: "2026-11" }));
	expect(html).toContain("novembre 2026");
	expect(html.match(/86,4/g)).toHaveLength(1);
	expect(html).toContain("Arrêts seuls");
});

test.each(["grand-paris", "region", "agglomeration", "75056", "93066"])("open %s by URL", place =>
{
	const route = { page: "idf", place } as const;
	expect(parseRoute(routeHash(route))).toEqual(route);
});

test("reject invalid codes and stale department data", async () =>
{
	const get = vi.fn(async () => Response.json({ month: "2026-10", cities: { "75056": [train, bus] } }));
	vi.stubGlobal("fetch", get);
	expect(parseRoute("#idf/../../x")).toEqual({ page: "missing" });
	await expect(services({ ...paris, code: "../75" }, "2026-11")).rejects.toThrow();
	expect(get).not.toHaveBeenCalled();
	await expect(services(paris, "2026-11")).rejects.toThrow("Inconsistent report");
	expect(await services(paris, "2026-10")).toEqual([train, bus]);
});
