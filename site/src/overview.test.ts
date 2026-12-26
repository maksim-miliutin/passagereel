import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

import type { LineEntry, Network } from "./figures";
import { Report } from "./pages/Overview";

const period = { from: "2026-12-25", to: "2026-12-25" };
const network: Network = {
	id: "zou-express", name: "ZOU!", licence: "", source: "", generated_at: "",
	first_day: period.from, last_day: period.to, days: 1, lines: [],
	method: { early: 60, late: 300, gap: 120, fresh: 120, delay_edges: [] },
	periods: { "30d": period, all: period },
};

function entry(key: string, measured: number, on_time: number): LineEntry
{
	const counts = {
		planned: measured + 1, measured, on_time, early: 0, late: measured - on_time, canceled: 1,
		missing: 0, skipped: 0, median_delay: null, trips: 1, trips_seen: 1, trips_canceled: 0, delays: [],
	};
	return { key, route_id: key, route: "49", color: null, text_color: null, periods: { "30d": counts } };
}

test("weight by passages, keep duplicate route numbers distinct and exclude cancellations from coverage", () =>
{
	const lines = [entry("slow", 10, 0), entry("fast", 90, 90)];
	const html = renderToStaticMarkup(createElement(Report, { network: { ...network, lines } })).replace(/\s/g, " ");
	expect(html).toContain("90 %");
	expect(html).toContain("100 % des passages");
	expect(html).toContain("le 25 décembre 2026");
	expect(html).toContain("Trop peu");
	expect(html).toContain("#zou-express/ligne/slow");
	expect(html.indexOf("#zou-express/ligne/fast")).toBeGreaterThan(0);
	expect(html.indexOf("/fast")).toBeLessThan(html.indexOf("/slow"));
});

test("no rate for a small sample or an empty report", () =>
{
	for (const lines of [[], [entry("rare", 19, 17)]])
	{
		const html = renderToStaticMarkup(createElement(Report, { network: { ...network, lines } }));
		expect(html).not.toContain("89 %");
		expect(html).not.toContain("NaN");
	}
});
