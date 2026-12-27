import { existsSync, readFileSync } from "node:fs";

const read = name => JSON.parse(readFileSync("dist/" + name + ".json", "utf8"));
const modes = {
	RapidTransit: "RER", LocalTrain: "Transilien", Metro: "Métro", regionalRail: "TER",
	RailShuttle: "Navette", CableWay: "Téléphérique", Funicular: "Funiculaire",
};

export function towns()
{
	const result = [];
	const directory = read("ile-de-france/index");
	const departments = new Map();
	for (const { code, name, count } of directory.cities)
	{
		const dep = code.slice(0, 2);
		if (!departments.has(dep)) departments.set(dep, read("ile-de-france/" + dep));
		const file = departments.get(dep);
		const lines = file.cities[code];
		if (file.month !== directory.month || lines.length !== count) throw Error(code);
		if (!count) continue;
		result.push({
			code, name, region: "idf", day: directory.updated, source: "Île-de-France Mobilités",
			lines: lines.map(line => (modes[line.mode] ?? line.mode) + " " + line.number),
			stops: lines.flatMap(line => line.stops),
		});
	}

	// Pages installs the complete TCL snapshot before building. Local builds can omit it.
	if (!existsSync("dist/lyon")) return result;
	const network = read("lyon/index");
	const stops = read("lyon/stops");
	if (stops.day !== network.day) throw Error("Inconsistent TCL dates");
	const groups = Map.groupBy(stops.points, point => point.city);
	for (const { code, name, count } of network.cities)
	{
		const points = groups.get(code) ?? [];
		if (points.length !== count) throw Error(code);
		if (!count) continue;
		const ids = new Set(points.flatMap(point => Object.keys(point.services)));
		result.push({
			code, name, region: "lyon", day: network.day, source: "SYTRAL Mobilités · TCL",
			lines: network.lines.filter(line => ids.has(line.code)).map(line => line.mode + " " + line.code),
			stops: points.map(point => point.name),
		});
	}
	return result;
}
