import { download } from "../csv";
import { Pin } from "../FavoriteLines";
import { Comparison } from "../Comparison";
import { routeHash } from "../routes";
import { lineKey, monthLabel, rateLabel, report } from "../history";
import { useLoad } from "../load";
import { Trend } from "../Trend";
import { Broken, Frame, Notice, Waiting } from "../ui";

export function History({ line, against }: { line: string; against?: string })
{
	const result = useLoad(report, "history");
	const data = result.state === "ready" ? result.value : null;
	const selected = data?.lines.find(item => lineKey(item.service, item.number) === line);

	const other = data?.lines.find(item => lineKey(item.service, item.number) === against);
	const link = (key: string, peer?: string) => routeHash({ page: "history", line: key, against: peer === key ? undefined : peer });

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
						<select aria-label="Ligne" value={link(line, against)} onChange={event => { window.location.hash = event.target.value; }}>
							{data.lines.map(item => (
								<option key={lineKey(item.service, item.number)} value={link(lineKey(item.service, item.number), against)} disabled={item === other}>
									{item.service} {item.number}
								</option>
							))}
						</select>
						<Pin href={link(line)} label={selected.service + " " + selected.number} />
						<a href="#idf/classement">Classement mensuel</a>
						<label htmlFor="compare">Comparer avec</label>
						<select id="compare" value={link(line, other ? against : undefined)}
							onChange={event => { window.location.hash = event.target.value; }}>
							<option value={link(line)}>Une seule ligne</option>
							{data.lines.filter(item => item !== selected).map(item => (
								<option key={item.number + item.service} value={link(line, lineKey(item.service, item.number))}>
									{item.service} {item.number}
								</option>
							))}
						</select>
						{against && !other && <p role="status">La seconde ligne est indisponible.</p>}
						<p>Part des voyageurs arrivés avec moins de 5 minutes de retard sur l’ensemble de la ligne.</p>
						{other ? <Comparison months={data.months} first={selected} second={other} /> : (
							<>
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
							</>
						)}
						<button className="quiet" onClick={() => {
							const lines = other ? [selected, other] : [selected];
							download("sncf-" + line + (other ? "-" + against : ""), [
								["Mois", ...lines.map(item => item.service + " " + item.number + " (%)")],
								...data.months.map((month, i) => [month, ...lines.map(item => item.rates[i] ?? null)]),
							]);
						}}>Télécharger les 12 mois (CSV)</button>
						<p className="aside">Source · <a href="https://ressources.data.sncf.com/explore/dataset/ponctualite-mensuelle-transilien/">SNCF, données mensuelles</a> · <a href="#methode">Méthode</a></p>
					</div>
				)}
		</Frame>
	);
}
