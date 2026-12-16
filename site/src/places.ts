// The name of a chosen place, kept in memory for the visit only: the address is
// never written into the page address, nor stored on the device.

import type { Point } from "./nearby";

const labels = new Map<string, string>();

export function remember(at: Point, label: string): void
{
	labels.set(key(at), label);
}

export function labelOf(at: Point): string | null
{
	return labels.get(key(at)) ?? null;
}

// The last "around" page seen, so that a line page can lead back to it.
let around: string | null = null;

export function rememberAround(hash: string): void
{
	around = hash;
}

export function lastAround(): string | null
{
	return around;
}

// The page address keeps five decimals, so the name is found again after a
// round trip through it.
function key(at: Point): string
{
	return `${at.lat.toFixed(5)},${at.lon.toFixed(5)}`;
}
