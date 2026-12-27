import { Pin } from "../FavoriteLines";
import { useState } from "react";

import { formatCount, formatDay } from "../figures";
import { historyLink } from "../history";
import { type Area, type Commune, type Directory, type Service, areas, directory, findCities, findServices, modes, services } from "../idf";
import { useLoad } from "../load";
import { codeLabel } from "../postal";
import { routeHash } from "../routes";
import { Favorites, SaveTown } from "../SaveTown";
import { Broken, Frame, Notice, Waiting } from "../ui";

const monthName = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const percent = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });
const limit = 24;
const link = (place: string) => routeHash({ page: "idf", place });

function Scope({ active }: { active?: string })
{
	return (
		<nav className="idf-scope" aria-label="Territoire">
			{[["75056", "Paris"], ["grand-paris", "Grand Paris"], ["agglomeration", "Agglomération"],
				["region", "Île-de-France"]].map(([key = "", name]) => (
				<a key={key} href={link(key)} aria-current={active === key ? "page" : undefined}>{name}</a>
			))}
		</nav>
	);
}

function RailPreview({ city, month }: { city: Commune; month: string })
{
	const report = useLoad(() => services(city, month), city.code + month);
	if (report.state !== "ready") return null;
	const trains = findServices(report.value, "RapidTransit", "").filter(
		(line): line is Service & { rate: number } => line.rate !== null,
	);
	if (!trains.length) return null;

	return (
		<div>
			<p>Voyageurs à l’heure sur chaque ligne · SNCF · {monthName.format(new Date(month + "-01T00:00:00Z"))}</p>
			<ul className="idf-rates">
				{trains.map(train => (
					<li key={train.id}>
						<a href={historyLink("RER", train.number)}>RER {train.number} <b>{percent.format(train.rate)} %</b></a>
					</li>
				))}
			</ul>
			<p className="aside">Sélectionnez un RER pour voir les 12 derniers mois et les lignes Transilien.</p>
		</div>
	);
}

export function ParisCard()
{
	const report = useLoad(directory, "idf");
	const paris = report.state === "ready" ? report.value.cities.find(city => city.code === "75056") : undefined;
	return (
		<section className="card idf idf-home">
			<h2>Paris et sa région</h2>
			{report.state === "ready" && (
				<p>{formatCount(report.value.routes)} lignes · Ponctualité de {report.value.measured} lignes de RER et Transilien</p>
			)}
			{report.state === "ready" && paris && <RailPreview city={paris} month={report.value.month} />}
			<Scope />
			{report.state === "ready" && <Favorites cities={report.value.cities} />}
			<a href={link("region")}>Chercher une commune →</a>
			<a href="#idf/classement">Classement des RER et Transilien →</a>
		</section>
	);
}

export function Paris({ place, service }: { place: string; service?: string })
{
	const report = useLoad(directory, "idf");
	const area = Object.hasOwn(areas, place) ? place as Area : null;
	const city = report.state === "ready" ? report.value.cities.find(item => item.code === place) : undefined;

	return (
		<Frame back={city ? { href: link("region"), label: "Toutes les communes" } : { href: "#", label: "Accueil" }}>
			<div className="idf">
				<Scope active={place} />
				{report.state === "loading" ? <Waiting /> : report.state !== "ready" ? <Broken /> : (
					<>
						{area ? <Cities key={area} area={area} data={report.value} />
							: city ? <City service={service} key={place + (service ?? "")} city={city} month={report.value.month} />
								: <Notice icon="stop" title="Commune introuvable" />}
						<p className="aside">
							Desserte relevée le {formatDay(report.value.updated)} · <a href="https://prim.iledefrance-mobilites.fr/jeux-de-donnees/arrets-lignes">Île-de-France Mobilités</a>
							{" · "}<a href="https://ressources.data.sncf.com/explore/dataset/ponctualite-mensuelle-transilien/">SNCF</a>
							{" · "}<a href="https://opendatacommons.org/licenses/odbl/1-0/">ODbL</a>
							{" · "}<a href="#methode">Méthode</a>
						</p>
					</>
				)}
			</div>
		</Frame>
	);
}

function Cities({ area, data }: { area: Area; data: Directory })
{
	const [query, setQuery] = useState(() => {
		if (typeof window === "undefined") return "";
		return new URLSearchParams(window.location.hash.split("?")[1]).get("q") ?? "";
	});
	const [shown, setShown] = useState(limit);
	const cities = findCities(data.cities, area, query);

	return (
		<>
			<h1>{areas[area]}</h1>
			<Favorites cities={data.cities} />
			<p>{area === "grand-paris" ? "Les communes de la métropole, Paris compris."
				: area === "agglomeration" ? "L’unité urbaine de Paris définie par l’Insee."
					: "Paris et les sept autres départements de la région."}</p>
			<label htmlFor="town">Commune, code postal ou code Insee</label>
			<input id="town" type="search" placeholder="Saint-Denis, 78000…" value={query}
				onChange={event => { setQuery(event.target.value); setShown(limit); }} />
			<p role="status">{cities.length === 0 ? "Aucune commune trouvée." :
				`${formatCount(cities.length)} commune${cities.length > 1 ? "s" : ""}`}</p>
			{!cities.length && area !== "region" && findCities(data.cities, "region", query).length > 0 && (
				<p>Hors de ce territoire · <a href={link("region") + "?q=" + encodeURIComponent(query)}>Chercher en Île-de-France →</a></p>
			)}
			<ul className="idf-list">
				{cities.slice(0, shown).map(city => (
					<li key={city.code}>
						<a className="card" href={link(city.code)}>
							<span>{city.name} ({city.code.slice(0, 2)})
								{codeLabel(city.code, query) && <small><br />{codeLabel(city.code, query)}</small>}
							</span>
							<small>{city.count ? `${city.count} ligne${city.count > 1 ? "s" : ""}` : "Non renseigné"} →</small>
						</a>
					</li>
				))}
			</ul>
			{cities.length > shown && <button onClick={() => setShown(shown + limit)}>Plus de communes</button>}
		</>
	);
}

function City({ city, month, service }: { service?: string; city: Commune; month: string })
{
	const rows = useLoad(() => services(city, month), city.code + month);
	return (
		<>
			<h1>{city.name} ({city.code.slice(0, 2)})</h1>
			<SaveTown code={city.code} />
			<p>{city.metro ? "Métropole du Grand Paris · " : ""}{city.urban ? "Agglomération de Paris" : "Île-de-France"}</p>
			{rows.state === "loading" ? <Waiting /> : rows.state !== "ready" ? <Broken /> : rows.value.length
				? <Lines town={city} service={service} lines={rows.value} month={month} />
				: <Notice icon="stop" title="Aucun arrêt recensé dans cette commune" />}
		</>
	);
}

export function Lines({ lines, month, town, service }: { town?: Commune; service?: string; lines: Service[]; month: string })
{
	const [query, setQuery] = useState("");
	const [mode, setMode] = useState("");
	const [shown, setShown] = useState(limit);
	const options = [...new Set(lines.map(line => line.mode))];
	const results = findServices(lines, mode, query);
	const index = results.findIndex(item => item.id === service);
	if (index > 0) results.unshift(...results.splice(index, 1));

	return (
		<>
			{lines.some(line => line.rate !== null) && (
				<div className="card idf-info">
					<strong>Ponctualité voyageurs · {monthName.format(new Date(month + "-01T00:00:00Z"))}</strong>
					<p>Part des voyageurs arrivés avec moins de 5 minutes de retard sur la ligne entière.
						La SNCF ne détaille pas ce taux par commune.</p>
				</div>
			)}
			<div className="idf-tools">
				<select value={mode} aria-label="Transport" onChange={event => { setMode(event.target.value); setShown(limit); }}>
					<option value="">Tous les modes</option>
					{options.map(value => <option key={value} value={value}>{modes[value] ?? value}</option>)}
				</select>
				<input type="search" value={query} aria-label="Ligne ou arrêt" placeholder="Ligne ou arrêt"
					onChange={event => { setQuery(event.target.value); setShown(limit); }} />
			</div>
			<p role="status">{results.length === 0 ? "Aucune ligne trouvée." :
				`${results.length} ligne${results.length > 1 ? "s" : ""} · Ouvrez une ligne pour voir ses arrêts.`}</p>
			<div className="idf-list">
				{results.slice(0, shown).map(line => (
					<details key={line.id} className="card" open={line.id === service || undefined}>
						<summary>
							<span><b>{modes[line.mode] ?? line.mode} {line.number}</b><small>{line.operator}</small></span>
							<em>{line.rate === null ? "Arrêts seuls" : percent.format(line.rate) + " %"}</em>
							<i aria-hidden="true" />
						</summary>
						{line.rate !== null && (
							<p><a href={historyLink(modes[line.mode] ?? "", line.number)}>Voir les 12 derniers mois →</a></p>
						)}
						{town && <p><Pin href={routeHash({ page: "idf", place: town.code, service: line.id })}
							label={(modes[line.mode] ?? line.mode) + " " + line.number + " · " + town.name} /></p>}
						<p>{line.stops.join(" · ")}</p>
					</details>
				))}
			</div>
			{results.length > shown && <button onClick={() => setShown(shown + limit)}>Plus de lignes</button>}
		</>
	);
}
