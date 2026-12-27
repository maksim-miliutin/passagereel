import { modes, type Service } from "./idf";
import { type Catalog, type Stop } from "./lyon";

export type Coverage = { routes: Map<string, string>; stops: number; accessible?: number; unknown?: number };

export function parisCoverage(lines: Service[]): Coverage
{
	return {
		routes: new Map(lines.map(line => [line.id, modes[line.mode] ?? line.mode])),
		stops: new Set(lines.flatMap(line => line.stops)).size,
	};
}

export function lyonCoverage(data: Catalog, points: Stop[], code: string): Coverage
{
	const local = points.filter(point => point.city === code);
	const ids = new Set(local.flatMap(point => Object.keys(point.services)));
	return {
		routes: new Map(data.lines.filter(line => ids.has(line.code)).map(line => [line.code, line.mode])),
		stops: local.length,
		accessible: local.filter(p => p.pmr === true).length,
		unknown: local.filter(p => p.pmr == null).length,
	};
}

export function differences(left: Coverage, right: Coverage)
{
	const a = [...left.routes.values()];
	const b = [...right.routes.values()];
	const rows: [string, number, number][] = [["Lignes", a.length, b.length]];
	for (const mode of [...new Set([...a, ...b])].sort())
	{
		rows.push([mode, a.filter(m => m === mode).length, b.filter(m => m === mode).length]);
	}
	if (left.accessible != null && right.accessible != null)
	{
		rows.push(["Points d’arrêt", left.stops, right.stops], ["Accès PMR confirmé", left.accessible, right.accessible],
			["Accès non renseigné", left.unknown ?? 0, right.unknown ?? 0]);
	}
	else rows.push(["Noms d’arrêts distincts", left.stops, right.stops]);
	return rows;
}
