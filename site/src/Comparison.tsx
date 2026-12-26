import { compareMonths, gapLabel } from "./compare";
import { type RailLine, monthLabel, rateLabel } from "./history";

export function Comparison({ months, first, second }: { months: string[]; first: RailLine; second: RailLine })
{
	const rows = compareMonths(months, first, second);
	const count = rows.filter(row => row.gap !== null).length;
	const left = first.service + " " + first.number;
	const right = second.service + " " + second.number;

	return (
		<section className="card comparison" aria-label="Comparaison mensuelle">
			<h2>{left} et {right}</h2>
			<p role="status">{count ? `${count} mois en commun sur 12` : "Aucun mois en commun"}</p>
			<p className="aside">Écart en points de pourcentage ({left} moins {right}), calculé avant arrondi.</p>
			<ol>
				{rows.map(({ month, left: a, right: b, gap }) => (
					<li key={month}>
						<div><strong>{monthLabel(month)}</strong><b>{gapLabel(gap)}{gap !== null && " pt"}</b></div>
						{[a, b].map((rate, index) => (
							<div key={index}>
								<span>{index ? right : left}</span>
								{rate !== null && <span className="meter" aria-hidden="true"><i style={{ width: rate + "%" }} /></span>}
								<span>{rateLabel(rate)}</span>
							</div>
						))}
					</li>
				))}
			</ol>
		</section>
	);
}
