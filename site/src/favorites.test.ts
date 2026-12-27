import { expect, test } from "vitest";
import { favorites } from "./favorites";
import { parseRoute, routeHash } from "./routes";

test("allow only line links and drop duplicate entries", () =>
{
	const item = { label: "RER D", href: "#idf/historique/rer-d" };
	expect(favorites(JSON.stringify([item, item, null, { ...item, href: "javascript:void(0)" },
		{ ...item, href: "#lyon/69123" }]))).toEqual([item]);
	expect(favorites("not json")).toEqual([]);
});

test("line links keep their territory", () =>
{
	const route = { page: "idf", place: "75056", service: "IDFM:C00689" } as const;
	expect(parseRoute(routeHash(route))).toEqual(route);
	const links = ["#lyon/69123/ligne/A", "#lyon/69266/ligne/A", "#zou-express/ligne/C3", routeHash(route)];
	expect(favorites(JSON.stringify(links.map(href => ({ href, label: "Test" }))))).toHaveLength(4);
});
