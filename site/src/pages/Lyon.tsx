import { Pin } from "../FavoriteLines";
import { useState } from "react";

import { formatCount, formatDay } from "../figures";
import { useLoad } from "../load";
import { type Catalog, type Line, type Stop, accessible, availability, catalog, districtFor, localStops, searchTowns, services, stops } from "../lyon";
import { Favorites, SaveTown, useSaved } from "../SaveTown";
import { routeHash } from "../routes";
import { RouteMap } from "../RouteMap";
import { Broken, Frame, Notice, Waiting } from "../ui";

const link = (place: string, line?: string) => routeHash({ page: "lyon", place, line });
const areas = [["69123", "Lyon"], ["69266", "Villeurbanne"], ["metropole", "Métropole de Lyon"], ["reseau", "Réseau TCL"]] as const;

function Scope({ active }: { active?: string })
{
	return (
		<nav className="idf-scope" aria-label="Territoire TCL">
			{areas.map(([code, name]) => (
				<a key={code} href={link(code)} aria-current={active === code ? "page" : undefined}>{name}</a>
			))}
		</nav>
	);
}

function SavedLyon()
{
	const result = useLoad(catalog, "lyon");
	return result.state === "ready" ? <Favorites page="lyon" cities={result.value.cities} /> : null;
}

export function LyonCard()
{
	const { codes } = useSaved();
	return (
		<section className="card idf idf-home">
			<h2>Lyon et sa région</h2>
			<p>Retrouvez les lignes et les arrêts TCL de votre commune.</p>
			<Scope />
			{codes?.some(code => /^(01|38|42|69|71)/u.test(code)) && <SavedLyon />}
			<a href={link("reseau")}>Chercher une commune du réseau TCL →</a>
		</section>
	);
}

export function Lyon({ place, line }: { place: string; line?: string })
{
	const result = useLoad(catalog, "lyon");
	const area = place === "reseau" || place === "metropole";
	const back = line ? { href: link(place), label: "Toutes les lignes" }
		: area ? { href: "#", label: "Accueil" } : { href: link("reseau"), label: "Toutes les communes" };
	return (
		<Frame back={back}>
			<div className="idf">
				<Scope active={place} />
				{result.state === "loading" ? <Waiting /> : result.state !== "ready" ? <Broken /> : (
					<>
						{area && !line ? <Towns key={place} data={result.value} area={place} />
							: <Town key={place} data={result.value} place={place} code={line} />}
						<p className="aside">SYTRAL Mobilités · {formatDay(result.value.day)} · <a href="https://data.grandlyon.com/portail/fr/jeux-de-donnees/points-arret-reseau-transports-commun-lyonnais/info">Data Grand Lyon</a> · <a href="#methode">Méthode</a></p>
					</>
				)}
			</div>
		</Frame>
	);
}

function Towns({ data, area }: { data: Catalog; area: string })
{
	const [query, search] = useState("");
	const [limit, show] = useState(24);
	const towns = searchTowns(data.cities, area, query);
	const district = districtFor(query);
	const postal = query.replace(/\s/gu, "");
	return (
		<>
			<h1>{area === "metropole" ? "Métropole de Lyon" : "Réseau TCL"}</h1>
			<Favorites cities={data.cities} page="lyon" />
			<label htmlFor="lyon-town">Commune, code postal ou code Insee</label>
			<input id="lyon-town" type="search" value={query} placeholder="Bron, 69002…" onChange={e => { search(e.target.value); show(24); }} />
			<p role="status">{towns.length === 0 ? "Aucune commune trouvée." : towns.length + (towns.length === 1 ? " commune" : " communes")}</p>
			{district && <a href={link(district)}>Lyon · {district.at(-1)}{district.endsWith("1") ? "er" : "e"} arrondissement →</a>}
			<ul className="idf-list">
				{towns.slice(0, limit).map(town => (
					<li key={town.code}><a className="card" href={link(town.code)}>
						<span>{town.name} ({town.code.slice(0, 2)})
							{town.postal.includes(postal) ? <small><br />Code postal {postal}</small>
								: town.code === postal && <small><br />Code Insee {town.code}</small>}
						</span>
						<small>{formatCount(town.count)} {town.count === 1 ? "arrêt" : "arrêts"} →</small>
					</a></li>
				))}
			</ul>
			{towns.length > limit && <button onClick={() => show(limit + 24)}>Plus de communes</button>}
		</>
	);
}

function Town({ data, place, code }: { data: Catalog; place: string; code?: string })
{
	const result = useLoad(() => stops(data.day), data.day);
	const [mode, select] = useState("");
	const [query, search] = useState("");
	const [limit, show] = useState(24);
	const district = /^6938[1-9]$/u.test(place);
	const town = data.cities.find(t => t.code === (district ? "69123" : place));
	if (!town) return <Notice title="Commune introuvable" />;
	if (result.state === "loading") return <Waiting />;
	if (result.state !== "ready") return <Broken />;
	const points = localStops(result.value, place);
	const here = services(data.lines, points, "", "");
	const lines = services(here, points, mode, query);
	const line = here.find(item => item.code === code);
	const name = town.name + (district ? " · " + place.at(-1) + (place.endsWith("1") ? "er" : "e") + " arrondissement" : "");
	if (code) return line ? <LineView place={place} day={data.day} key={code} line={line} name={name} points={points.filter(p => p.services[code])} />
		: <Notice title="Ligne introuvable dans cette commune" />;

	return (
		<>
			<h1>{name}</h1>
			{!district && <SaveTown code={town.code} />}
			{town.code === "69123" && (
				<nav className="idf-scope" aria-label="Arrondissements">
					<a href={link("69123")}>Tout Lyon</a>
					{Array.from({ length: 9 }, (_, i) => (
						<a key={i} href={link("6938" + (i + 1))} aria-current={place === "6938" + (i + 1) ? "page" : undefined}>
							{i + 1}{i ? "e" : "er"}
						</a>
					))}
				</nav>
			)}
			<div className="idf-tools">
				<select aria-label="Transport" value={mode} onChange={e => { select(e.target.value); show(24); }}>
					<option value="">Tous les modes</option>
					{[...new Set(here.map(l => l.mode))].sort().map(m => <option key={m}>{m}</option>)}
				</select>
				<input type="search" aria-label="Ligne ou arrêt" placeholder="Ligne ou arrêt" value={query} onChange={e => { search(e.target.value); show(24); }} />
			</div>
			<p role="status">{lines.length ? lines.length + (lines.length === 1 ? " ligne" : " lignes") : "Aucune ligne trouvée."}</p>
			<ul className="idf-list">
				{lines.slice(0, limit).map(item => (
					<li key={item.code}>
						<a className="card" style={{ borderLeft: "5px solid " + item.color }} href={link(place, item.code)}>
							<span><b>{item.mode} {item.code}</b><br /><small>{item.ends.join(" · ")}</small></span> →
						</a>
					</li>
				))}
			</ul>
			{lines.length > limit && <button onClick={() => show(limit + 24)}>Plus de lignes</button>}
		</>
	);
}

function LineView({ day, line, name, points, place }: { place: string; day: string; line: Line; name: string; points: Stop[] })
{
	const [filter, select] = useState("");
	const visible = accessible(points, filter);
	return (
		<>
			<h1>{line.mode} {line.code} · {name}</h1>
			<Pin href={link(place, line.code)} label={line.mode + " " + line.code + " · " + name} />
			{line.ends.length > 0 && <p>Terminus de la ligne · {line.ends.join(" · ")}</p>}
			<label htmlFor="access">Accessibilité et équipements</label>
			<select id="access" value={filter} onChange={event => select(event.target.value)}>
				<option value="">Tous les points d’arrêt</option>
				<option value="pmr">Accessibles aux personnes à mobilité réduite</option>
				<option value="lift">Avec ascenseur</option>
				<option value="escalator">Avec escalier mécanique</option>
			</select>
			<p className="aside">Équipements recensés par TCL. Leur fonctionnement en temps réel n’est pas vérifié.</p>
			<p role="status">{visible.length ? visible.length + " sur " + points.length : "Aucun point ne correspond à ce filtre."}</p>
			<RouteMap key={filter} day={day} line={line} points={points} visible={visible} />
			<p>Points d’arrêt du secteur, par ordre alphabétique. Chaque quai est compté séparément.</p>
			<ul className="idf-list">
				{visible.toSorted((a, b) => a.name.localeCompare(b.name, "fr")).map(p => (
					<li className="card" key={p.id}>
						<b>{p.name}</b> · {p.services[line.code]?.map(d => d === "A" ? "Aller" : "Retour").join(" / ")}
						<small> · n° {p.id}</small>
						<p className="aside">Accès PMR · {availability(p.pmr)}<br />
							Ascenseur · {availability(p.lift)}<br />
							Escalier mécanique · {availability(p.escalator)}</p>
						{p.source === "conflict" && <p className="aside">Commune indiquée par TCL, différente du découpage géographique.</p>}
					</li>
				))}
			</ul>
		</>
	);
}
