import { useState } from "react";

import { type Rate, monthLabel, rateLabel } from "./history";

const decimal = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });
const shortMonth = new Intl.DateTimeFormat("fr-FR", { month: "short", timeZone: "UTC" });

export function change(current: Rate | undefined, previous: Rate | undefined): string
{
	if (current == null || previous == null) return "Comparaison indisponible";
	const points = current - previous;
	if (Math.abs(points) < 0.05 - 1e-10) return "Stable à 0,1 point près";
	return decimal.format(points) + (Math.abs(points) >= 1.95 ? " points" : " point");
}

export function scale(values: number[])
{
	const low = Math.floor(Math.min(...values) / 5) * 5;
	const high = Math.ceil(Math.max(...values) / 5) * 5;
	const step = Math.max(5, Math.ceil((high - low) / 20) * 5);
	const top = Math.min(100, Math.max(high, low + 4 * step));
	return { top, bottom: Math.max(0, top - 4 * step) };
}

export function Trend({ months, rates }: { months: string[]; rates: Rate[] })
{
	const [index, select] = useState(months.length - 1);
	const values = rates.filter(value => value !== null);
	if (!values.length) return <p>Aucune donnée publiée sur cette période.</p>;

	const { top, bottom } = scale(values);
	const y = (v: number) => 100 * (top - v) / (top - bottom);
	const x = (i: number) => 100 * i / (months.length - 1);
	const previous = months[index - 1];
	const best = Math.max(...values);
	const worst = Math.min(...values);

	return (
		<section className="card trend" aria-label="Évolution sur 12 mois">
			<div className="trend-head" aria-live="polite">
				<div>
					<p>{monthLabel(months[index]!)}</p>
					<strong>{rateLabel(rates[index])}</strong>
				</div>
				{previous && rates[index] != null && rates[index - 1] != null && (
					<div>
						<b>{change(rates[index], rates[index - 1])}</b>
						<p>depuis {monthLabel(previous)}</p>
					</div>
				)}
			</div>
			<div className="trend-plot">
				{[0, 25, 50, 75, 100].map(level => (
					<div aria-hidden="true" className="trend-grid" key={level} style={{ top: level + "%" }}>
						<span>{top - level * (top - bottom) / 100} %</span>
					</div>
				))}
				<svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
					{rates.map((rate, i) => {
						const last = rates[i - 1];
						if (rate == null || last == null) return null;
						return <line key={i} x1={x(i - 1)} x2={x(i)} y1={y(last)} y2={y(rate)}
							vectorEffect="non-scaling-stroke" strokeWidth="2.5" stroke="currentColor" />;
					})}
				</svg>
				{months.map((month, i) => {
					const rate = rates[i];
					const label = shortMonth.format(new Date(month + "-01T00:00:00Z"));
					return (
						<button key={month} type="button" aria-pressed={i === index}
							aria-label={monthLabel(month) + ", " + rateLabel(rate)}
							style={{ left: x(i) + "%" }} onClick={() => select(i)}>
							{rate != null && <span style={{ top: y(rate) + "%" }} />}
							{(i % 3 === 0 || i === months.length - 1) && <small>{label}</small>}
						</button>
					);
				})}
			</div>
			<p className="aside">Sélectionnez un mois pour le comparer au précédent.</p>
			{best !== worst && (
				<div className="trend-range">
					{[best, worst].map(value => (
						<div key={value}>
							<p>{value === best ? "Plus haut" : "Plus bas"}</p>
							<b>{rateLabel(value)}</b>
							<p>{monthLabel(months[rates.indexOf(value)]!)}</p>
						</div>
					))}
				</div>
			)}
		</section>
	);
}
