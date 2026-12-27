import { download } from "../csv";
import { useState } from "react";
import { historyLink, monthLabel, rateLabel, report, type Report } from "../history";
import { useLoad } from "../load";
import { ranking } from "../ranking";
import { Broken, Frame, Waiting } from "../ui";

export function Ranking()
{
	const result = useLoad(report, "history");
	return (
		<Frame back={{ href: "#", label: "Accueil" }}>
			{result.state === "loading" ? <Waiting /> : result.state !== "ready" ? <Broken /> : <Board data={result.value} />}
		</Frame>
	);
}

function Board({ data }: { data: Report })
{
	const [month, select] = useState(data.months.length - 1);
	const [service, filter] = useState("");
	const rows = ranking(data.lines, month, service);
	return (
		<div className="idf">
			<h1>Classement des RER et Transilien</h1>
			<p>Part des voyageurs arrivés avec moins de cinq minutes de retard sur la ligne entière.</p>
			<div className="idf-tools">
				<select aria-label="Mois" value={month} onChange={e => select(Number(e.target.value))}>
					{data.months.map((m, i) => <option key={m} value={i}>{monthLabel(m)}</option>).reverse()}
				</select>
				<select aria-label="Réseau" value={service} onChange={e => filter(e.target.value)}>
					<option value="">Toutes les lignes</option><option>RER</option><option>Transilien</option>
				</select>
			</div>
			<p className="aside">Classement avant arrondi. Les lignes sans taux publié restent hors classement.</p>
			<ul className="idf-list">
				{rows.map(({ line, rank, rate }) => (
					<li key={line.service + line.number}>
						<a className="card" href={historyLink(line.service, line.number)}>
							<span>{rank ?? "—"} · {line.service} {line.number}</span>
							<b>{rateLabel(rate)}</b>
						</a>
					</li>
				))}
			</ul>
			<button className="quiet" onClick={() => download("classement-" + data.months[month], [
				["Mois", "Rang", "Réseau", "Ligne", "Voyageurs à l’heure (%)"],
				...rows.map(row => [data.months[month]!, row.rank, row.line.service, row.line.number, row.rate]),
			])}>Télécharger le classement (CSV)</button>
			<p className="aside">Source · <a href="https://ressources.data.sncf.com/explore/dataset/ponctualite-mensuelle-transilien/">SNCF</a> · <a href="#methode">Méthode</a></p>
		</div>
	);
}
