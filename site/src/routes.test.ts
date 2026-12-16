import { describe, expect, test } from "vitest";

import { type Route, parseRoute, routeHash } from "./routes";

const LINE = { page: "line", direction: null, stop: null } as const;

describe("addresses", () =>
{
	test.each<[string, Route]>([
		["", { page: "home" }],
		["#", { page: "home" }],
		["#/", { page: "home" }],
		["#methode", { page: "method" }],
		["#ilevia", { page: "network", network: "ilevia" }],
		["#zou-express/", { page: "network", network: "zou-express" }],
		["#ilevia/ligne/C3", { ...LINE, network: "ilevia", line: "C3" }],
		["#tbm/ligne/R-2-1a2b3c", { ...LINE, network: "tbm", line: "R-2-1a2b3c" }],
		["#ilevia/ligne/C3?sens=1&arret=S%3A12", { ...LINE, network: "ilevia", line: "C3", direction: 1, stop: "S:12" }],
		["#ilevia/ligne/C3?sens=deux&arret=", { ...LINE, network: "ilevia", line: "C3" }],
		["#ilevia/autour/50.63692,3.06349", { page: "near", network: "ilevia", at: { lat: 50.63692, lon: 3.06349 } }],
		["#tbm/autour/-0.5,-120", { page: "near", network: "tbm", at: { lat: -0.5, lon: -120 } }],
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
		"#ilevia/autour/91,3",
		"#ilevia/autour/50,181",
		"#ilevia/autour/50.6",
		"#ilevia/autour/lille",
	])("%s is a missing page, never a file path", (hash) =>
	{
		expect(parseRoute(hash)).toEqual({ page: "missing" });
	});

	test.each<Route>([
		{ page: "home" },
		{ page: "method" },
		{ page: "network", network: "tbm" },
		{ ...LINE, network: "ilevia", line: "C3" },
		{ ...LINE, network: "ilevia", line: "C3", direction: 0, stop: "S:12 & co" },
		{ page: "near", network: "ilevia", at: { lat: 50.63692, lon: -3.06349 } },
	])("an address written for %o reads back the same", (route) =>
	{
		expect(parseRoute(routeHash(route))).toEqual(route);
	});

	test("a position is written to five decimals, about a metre", () =>
	{
		const hash = routeHash({ page: "near", network: "ilevia", at: { lat: 50.636921444, lon: 3.0634861 } });

		expect(hash).toBe("#ilevia/autour/50.63692,3.06349");
	});
});
