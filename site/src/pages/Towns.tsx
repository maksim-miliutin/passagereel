import { download } from "../csv";
import { useState } from "react";
import { type Coverage, differences, lyonCoverage, parisCoverage } from "../coverage";
import { formatDay } from "../figures";
import { directory, services } from "../idf";
import { useLoad } from "../load";
import { catalog, stops } from "../lyon";
import { Broken, Frame, Waiting } from "../ui";

type City = { name: string; code: string };
type Region = "lyon" | "idf";
type Source = { cities: City[]; day: string; load: (code: string) => Promise<Coverage> };

async function source(region: Region): Promise<Source>
{
	if (region === "lyon")
	{
		const data = await catalog();
		const points = await stops(data.day);
		return { ...data, load: async code => lyonCoverage(data, points, code) };
	}
	const data = await directory();
	return {
		cities: data.cities, day: data.updated,
		load: async code => parisCoverage(await services(data.cities.find(c => c.code === code)!, data.month)),
	};
}

export function Towns()
{
	const [region, choose] = useState<Region>("idf");
	const data = useLoad(() => source(region), region);
	return (
		<Frame back={{ href: "#", label: "Accueil" }}>
			<div className="idf">
				<h1>Comparer deux communes</h1>
				<p>Comparez la desserte dans un même réseau. Le nombre de lignes ne mesure ni leur fréquence ni leur ponctualité.</p>
				<select aria-label="Territoire" value={region} onChange={e => choose(e.target.value === "lyon" ? "lyon" : "idf")}>
					<option value="idf">Île-de-France</option><option value="lyon">Réseau TCL</option>
				</select>
				{data.state === "loading" ? <Waiting /> : data.state !== "ready" || data.value.cities.length < 2
					? <Broken /> : <Pair key={region} data={data.value} region={region} />}
			</div>
		</Frame>
	);
}

function Pair({ data, region }: { data: Source; region: Region })
{
	const cities = data.cities.toSorted((a, b) => a.name.localeCompare(b.name, "fr"));
	const start = region === "idf" ? ["75056", "78646"] : ["69123", "69266"];
	const [first, setFirst] = useState(cities.find(c => c.code === start[0]) ?? cities[0]!);
	const [second, setSecond] = useState(cities.find(c => c.code === start[1] && c !== first) ?? cities.find(c => c !== first)!);
	const result = useLoad(() => Promise.all([data.load(first.code), data.load(second.code)]), first.code + second.code);
	function picker(selected: City, other: City, change: (town: City) => void, label: string)
	{
		return (
			<select aria-label={label} value={selected.code} onChange={e => change(cities.find(c => c.code === e.target.value)!)}>
				{cities.map(c => <option key={c.code} value={c.code} disabled={c === other}>{c.name} ({c.code.slice(0, 2)})</option>)}
			</select>
		);
	}
	return (
		<>
			<div className="idf-tools">
				{picker(first, second, setFirst, "Première commune")}
				{picker(second, first, setSecond, "Deuxième commune")}
			</div>
			{result.state === "loading" ? <Waiting /> : result.state !== "ready" ? <Broken /> : (
				<div className="card rail-table">
					<table className="town-table">
						<thead><tr><th>Offre</th>{[first, second].map(city => (
							<th key={city.code}><a href={"#" + region + "/" + city.code}>{city.name}</a></th>
						))}</tr></thead>
						<tbody>{differences(result.value[0], result.value[1]).map(([label, a, b]) => (
							<tr key={label}><th scope="row">{label}</th><td>{a}</td><td>{b}</td></tr>
						))}</tbody>
					</table>
					<button className="quiet" onClick={() => download("desserte-" + first.code + "-" + second.code, [
						["Indicateur au " + data.day, first.name + " (" + first.code + ")", second.name + " (" + second.code + ")"],
						...differences(result.value[0], result.value[1]),
					])}>Télécharger la comparaison (CSV)</button>
				</div>
			)}
			<p className="aside">{region === "idf" ? "Île-de-France Mobilités · Un nom partagé par plusieurs quais compte une fois."
				: "SYTRAL Mobilités · Chaque point de montée compte séparément, lignes scolaires incluses."} Relevé du {formatDay(data.day)}.</p>
		</>
	);
}
