import { afterEach, expect, test, vi } from "vitest";

import { geometry, labels, projection } from "./lyonMap";

afterEach(() => vi.unstubAllGlobals());

test("fit both ends of a route and keep north up", () =>
{
	const xy = projection([[[4.8, 45.7], [4.9, 45.8]]], []);
	const [x, y] = xy(4.8, 45.7);
	const [right, top] = xy(4.9, 45.8);
	expect(x).toBeGreaterThan(0);
	expect(right).toBeGreaterThan(x);
	expect(top).toBeLessThan(y);
	expect(y).toBeLessThan(380);
	expect(projection([[[4, 45]]], [])(4, 45)).toEqual([300, 190]);
});

test("do not pair stale geometry with a new set of stops", async () =>
{
	const fetcher = vi.fn(async () => Response.json({ day: "2026-12-25", borders: [], paths: [] }));
	vi.stubGlobal("fetch", fetcher);
	await expect(geometry("../A", "2026-12-26")).rejects.toThrow("Invalid line");
	expect(fetcher).not.toHaveBeenCalled();
	await expect(geometry("A", "2026-12-26")).rejects.toThrow("Invalid route");
});

test("labels stay inside the viewport and skip nearby platforms", () =>
{
	const points = [100, 105, 250, 400].map(y => ({
		id: y, y, x: 100, city: "69123", district: null, source: "tcl" as const, services: {}, name: String(y),
	}));
	expect(labels(points, (x, y) => [x, y], { x: 300, y: 190, zoom: 1 }).map(p => p.id)).toEqual([100, 250]);
});
