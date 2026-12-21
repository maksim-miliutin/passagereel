import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import { label, readCollection } from "./collection";
import { NetworkCards } from "./pages/Home";

const current = { checked: 6000, latest: 5700, received: 38, attempts: 40 };

test("only a recent successful snapshot means collection is running", () =>
{
	expect(label(readCollection(current))).toBe("Collecte en cours");
	expect(label({ ...current, latest: 5699 })).toBe("Collecte interrompue");
	expect(label({ ...current, latest: null, received: 0 })).toBe("Aucun relevé récent");
	expect(label(null)).toBe("État indisponible");
});

test("reject impossible counts and timestamps", () =>
{
	for (const change of [{ received: 41 }, { attempts: 61 }, { latest: null }, { latest: 6001 }, { received: -1 }])
	{
		expect(() => readCollection({ ...current, ...change })).toThrow();
	}
});

test("collection alone is not a published punctuality report", () =>
{
	const html = renderToStaticMarkup(createElement(NetworkCards, { networks: [], status: current }));
	expect(html).toContain("38 relevés reçus sur 40 tentatives");
	expect(html).not.toContain('href="#zou-express"');
	expect(html).not.toContain("%");
});

test("published networks stay reachable even when D1 is unavailable", () =>
{
	const networks = ["zou-express", "ilevia"].map(id => ({ id, name: id, place: "" }));
	const html = renderToStaticMarkup(createElement(NetworkCards, { networks, status: null }));
	expect(html.match(/href="#zou-express"/g)).toHaveLength(1);
	expect(html).toContain('href="#ilevia"');
});

test("the last service day stays distinct from the live collection time", () =>
{
	const networks = [{ id: "zou-express", name: "ZOU!", place: "", last_day: "2026-12-20" }];
	const html = renderToStaticMarkup(createElement(NetworkCards, { networks, status: current }));
	expect(html).toContain("20/12/2026");
	expect(html).toContain("Dernier relevé");
});
