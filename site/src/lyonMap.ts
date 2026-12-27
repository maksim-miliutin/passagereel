import type { Stop } from "./lyon";

export type Pair = [number, number];
export type Geometry = { day: string; paths: Pair[][]; borders: Pair[][] };

export async function geometry(code: string, day: string): Promise<Geometry>
{
	if (!/^[a-zA-Z0-9]+$/u.test(code)) throw new Error("Invalid line");
	const response = await fetch("lyon/routes/line-" + code + ".json", { cache: "no-cache" });
	if (!response.ok) throw new Error("Missing geometry");
	const data = await response.json() as Geometry;
	if (data.day !== day || !Array.isArray(data.paths) || !Array.isArray(data.borders))
		throw new Error("Invalid route geometry");
	return data;
}

// Equirectangular projection at Lyon's latitude. Keep north up and one scale on both axes.
export function projection(paths: Pair[][], points: Stop[])
{
	const ratio = Math.cos(45.75 * Math.PI / 180);
	let west = Infinity, east = -Infinity, south = Infinity, north = -Infinity;
	function include(x: number, y: number)
	{
		west = Math.min(west, x);
		east = Math.max(east, x);
		north = Math.max(north, y);
		south = Math.min(south, y);
	}
	for (const part of paths) for (const [x, y] of part) include(x, y);
	for (const point of points) include(point.x, point.y);
	const scale = Math.min(544 / Math.max(0.001, (east - west) * ratio), 324 / Math.max(0.001, north - south));
	return (x: number, y: number): Pair => [
		300 + (x - (west + east) / 2) * scale * ratio,
		190 - (y - (south + north) / 2) * scale,
	];
}

// Reserve a row for each label so neighboring platforms don't print over one another.
export function labels(points: Stop[], xy: (x: number, y: number) => Pair, view: { x: number; y: number; zoom: number })
{
	const result: { id: number; name: string; x: number; y: number; right: boolean }[] = [];
	for (const point of points)
	{
		const [x, y] = xy(point.x, point.y);
		const horizontal = (x - view.x) * view.zoom;
		const vertical = (y - view.y) * view.zoom;
		if (Math.abs(horizontal) > 287 || Math.abs(vertical) > 167) continue;
		if (result.some(label => label.name === point.name || Math.abs(label.y - y) * view.zoom < 48)) continue;
		result.push({ id: point.id, name: point.name, x, y, right: horizontal > 0 });
	}
	return result;
}
