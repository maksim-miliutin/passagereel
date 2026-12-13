import { describe, expect, test } from "vitest";

import { type Route, parseRoute, routeHash } from "./routes";

describe("addresses", () =>
{
	test.each<[string, Route]>([
		["", { page: "home" }],
		["#", { page: "home" }],
		["#/", { page: "home" }],
		["#methode", { page: "method" }],
		["#ilevia", { page: "network", network: "ilevia" }],
		["#zou-express/", { page: "network", network: "zou-express" }],
		["#ilevia/ligne/C3", { page: "line", network: "ilevia", line: "C3" }],
		["#tbm/ligne/R-2-1a2b3c", { page: "line", network: "tbm", line: "R-2-1a2b3c" }],
	])("%s opens the right page", (hash, route) =>
	{
		expect(parseRoute(hash)).toEqual(route);
	});

	test.each([
		"#Ilevia",
		"#ilevia/ligne",
		"#ilevia/arret/C3",
		"#ilevia/ligne/C3/plus",
		"#ilevia/ligne/..%2F..%2Fsecret",
		"#ilevia/ligne/%E0%A4%A",
	])("%s is a missing page, never a file path", (hash) =>
	{
		expect(parseRoute(hash)).toEqual({ page: "missing" });
	});

	test.each<Route>([
		{ page: "home" },
		{ page: "method" },
		{ page: "network", network: "tbm" },
		{ page: "line", network: "ilevia", line: "C3" },
	])("an address written for %o reads back the same", (route) =>
	{
		expect(parseRoute(routeHash(route))).toEqual(route);
	});
});
