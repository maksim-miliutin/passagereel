import { download } from "../csv";
import { useState } from "react";

import {
	type Network, type Stops, enough, formatCount, formatPeriod, formatShare,
	loadNetwork, loadStops, measuredShare, onTimeShare,
} from "../figures";
import { useLoad } from "../load";
import { routeHash } from "../routes";
import { sum } from "../tally";
import { Badge } from "../ui";

const preview = 6;
const precise = new Intl.NumberFormat("fr-FR", { style: "percent", maximumFractionDigits: 1 });

export function Overview({ id }: { id: string })
{
	const report = useLoad(() => loadNetwork(id), id);
	const stops = useLoad(() => loadStops(id), id);

	if (report.state !== "ready")
	{
		return <p className="report" role="status">{report.state === "loading"
			? "Chargement des lignes…" : "Les chiffres du réseau sont momentanément indisponibles."}</p>;
	}

	return <Report network={report.value} stops={stops.state === "ready" ? stops.value : undefined} />;
}

export function Report({ network, stops }: { network: Network; stops?: Stops })
{
	const [query, setQuery] = useState("");
	const [expanded, setExpanded] = useState(false);
	const lines = network.lines.flatMap(line =>
	{
		const counts = line.periods["30d"];
		if (!counts || !counts.planned) return [];

		const names = stops?.lines[line.key]?.directions.map(d => d.to).filter(Boolean);
		const destinations = [...new Set(names)].join(" ↔ ");
		return [{ line, counts, destinations }];
	});
	if (!lines.length) return <p className="report">Aucun passage prévu sur la période.</p>;

	const total = sum(lines.map(row => row.counts));
	const coverage = measuredShare(total);
	const term = query.trim().toLowerCase();
	const matches = lines.filter(({ line, destinations }) =>
		(line.route + " " + destinations).toLowerCase().includes(term)
	).sort((a, b) => b.counts.measured - a.counts.measured);
	const visible = expanded || term ? matches : matches.slice(0, preview);

	return (
		<div className="report">
			<p className="report-date">Ponctualité {formatPeriod(network.periods["30d"])}</p>
			<div className="report-totals">
				<div>
					<strong>{enough(total) ? precise.format(total.on_time / total.measured) : "Trop peu de mesures"}</strong>
					{enough(total) && <span>à l’heure</span>}
				</div>
				<div>
					<b>{formatCount(total.measured)} passages mesurés</b>
					<span>{formatCount(total.on_time)} à l’heure · {formatCount(total.early)} en avance · {formatCount(total.late)} en retard</span>
				</div>
			</div>
			{coverage.whole > 0 && <p>{formatShare(coverage)} des passages prévus ont été mesurés, hors annulations et arrêts non desservis.</p>}
			<div className="report-tools">
				<h3>{lines.length} {lines.length === 1 ? "ligne" : "lignes"}</h3>
				<input type="search" aria-label="Filtrer par ligne ou terminus" placeholder="Ligne ou terminus"
					value={query} onChange={event => setQuery(event.target.value)} />
			</div>
			<p>Tous sens confondus, par nombre de passages mesurés.</p>
			<ul className="report-lines">
				{visible.map(({ line, counts, destinations }) => (
					<li key={line.key}>
						<a href={routeHash({ page: "line", network: network.id, line: line.key, direction: null, stop: null })}>
							<Badge line={line} />
							<span>{destinations || "Ligne " + line.route}
								<small>{formatCount(counts.measured)} {counts.measured === 1 ? "mesure" : "mesures"}</small>
							</span>
							<b>{enough(counts) ? formatShare(onTimeShare(counts)) : <small>Trop peu</small>}</b>
						</a>
					</li>
				))}
			</ul>
			{matches.length > 0 && (
				<button className="quiet" onClick={() => download(network.id + "-" + network.last_day, [
					["Réseau", "Début", "Fin", "Ligne", "Terminus", "Prévus", "Mesurés", "À l’heure", "En avance", "En retard", "Annulés", "Non desservis", "Sans données"],
					...matches.map(({ line, counts, destinations }) => [
						network.name, network.periods["30d"].from, network.periods["30d"].to, line.route, destinations,
						counts.planned, counts.measured, counts.on_time, counts.early, counts.late, counts.canceled, counts.skipped, counts.missing,
					]),
				])}>Télécharger les résultats ({matches.length}, CSV)</button>
			)}
			{!matches.length && <p role="status">Aucune ligne trouvée.</p>}
			{!term && lines.length > preview && (
				<button type="button" className="pill-link" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>
					{expanded ? "Voir moins" : "Voir les " + lines.length + " lignes"}
				</button>
			)}
		</div>
	);
}
