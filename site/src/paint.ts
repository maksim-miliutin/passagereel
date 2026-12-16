// Colours for a line badge. A schedule may give no colour, or a text colour that
// cannot be read on its own background; the badge must stay readable either way.

import type { Paint } from "./figures";

export type Badge = {
	background: string;
	text: string;
};

export const PLAIN: Badge = { background: "#0b3a75", text: "#ffffff" };

const LIGHT = "#ffffff";
const DARK = "#0e1a2b";

// WCAG asks 3:1 for large bold text, which a badge is.
const READABLE = 3;

export function badge(paint: Paint): Badge
{
	if (paint.color === null)
	{
		return PLAIN;
	}

	const given = paint.text_color;
	if (given !== null && contrast(paint.color, given) >= READABLE)
	{
		return { background: paint.color, text: given };
	}

	const text = contrast(paint.color, LIGHT) >= contrast(paint.color, DARK) ? LIGHT : DARK;

	return { background: paint.color, text };
}

export function contrast(a: string, b: string): number
{
	const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];

	return (high + 0.05) / (low + 0.05);
}

function luminance(hex: string): number
{
	const value = Number.parseInt(hex.slice(1), 16);
	const channels = [(value >> 16) & 255, (value >> 8) & 255, value & 255].map((c) =>
	{
		const s = c / 255;

		return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
	}) as [number, number, number];

	return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
}
