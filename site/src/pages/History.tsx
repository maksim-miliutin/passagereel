import { historyLink, lineKey, monthLabel, rateLabel, report } from "../history";
import { useLoad } from "../load";
import { Trend } from "../Trend";
import { Broken, Frame, Notice, Waiting } from "../ui";

export function History({ line }: { line: string })
{
	const result = useLoad(report, "history");
	const data = result.state === "ready" ? result.value : null;
	const selected = data?.lines.find(item => lineKey(item.service, item.number) === line);

	return (
		<Frame back={{ label: "Accueil", href: "#" }}>
			{result.state === "loading" ? <Waiting /> : !data ? <Broken /> : !selected
				? <Notice title="Historique indisponible pour cette ligne" />
				: (
					<div className="idf rail-history">
						<div className="rail-heading">
							<h1>Ponctualité du {selected.service} {selected.number}</h1>
							<p>{monthLabel(data.months[0]!)} – {monthLabel(data.months[11]!)}</p>
						</div>
						<select aria-label="Ligne" value={historyLink(selected.service, selected.number)} onChange={event => { window.location.hash = event.target.value; }}>
							{data.lines.map(item => (
								<option key={lineKey(item.service, item.number)} value={historyLink(item.service, item.number)}>
									{item.service} {item.number}
								</option>
							))}
						</select>
						<p>Part des voyageurs arrivés avec moins de 5 minutes de retard sur l’ensemble de la ligne.</p>
						<Trend key={line} months={data.months} rates={selected.rates} />
						<details className="card rail-table">
							<summary>Les 12 mois en détail<i aria-hidden="true" /></summary>
							<table>
								<thead><tr><th>Mois</th><th>Voyageurs à l’heure</th></tr></thead>
								<tbody>
									{data.months.map((month, i) => (
										<tr key={month}><th scope="row">{monthLabel(month)}</th><td>{rateLabel(selected.rates[i])}</td></tr>
									)).reverse()}
								</tbody>
							</table>
						</details>
						<p className="aside">Source · <a href="https://ressources.data.sncf.com/explore/dataset/ponctualite-mensuelle-transilien/">SNCF, données mensuelles</a> · <a href="#methode">Méthode</a></p>
					</div>
				)}
		</Frame>
	);
}
