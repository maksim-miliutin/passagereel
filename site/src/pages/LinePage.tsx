import { type CSSProperties, useState } from "react";

import {
	type Counts,
	type DayType,
	type Direction,
	type Line,
	type LineEntry,
	type Network,
	type PeriodKey,
	type Stop,
	MIN_MEASURES,
	enough,
	formatCount,
	formatDay,
	formatShare,
	loadLine,
	loadNetwork,
	measuredShare,
	onTimeShare,
	share,
} from "../figures";
import { useLoad } from "../load";
import { badge } from "../paint";
import { EARLY, LATE, inMinutes } from "../method";
import { lastAround } from "../places";
import { routeHash } from "../routes";
import { DAY_TYPES, dayTypes, directionTotal, hours, pickDirection, sameStop, stopTotal, tenBuses } from "../tally";
import { Icon } from "../icons";
import { Badge, Bar, Broken, Frame, Head, Notice, Waiting } from "../ui";

type Props = { network: string; line: string; direction: number | null; stop: string | null };

export function LinePage(props: Props)
{
	const figures = useLoad(() => loadNetwork(props.network), `network:${props.network}`);
	const line = useLoad(() => loadLine(props.network, props.line), `line:${props.network}:${props.line}`);
	const back = lastAround() ?? routeHash({ page: "network", network: props.network });
	const frame = { href: back, label: lastAround() === null ? "Chercher une adresse" : "Autour de chez vous" };

	if (figures.state === "loading" || line.state === "loading")
	{
		return <Frame back={frame}><Waiting /></Frame>;
	}

	if (figures.state !== "ready" || line.state !== "ready")
	{
		const absent = figures.state === "absent" || line.state === "absent";

		return (
			<Frame back={frame}>
				{absent ? <Notice title="Pas de chiffres pour cette ligne" icon="line" /> : <Broken />}
			</Frame>
		);
	}

	const entry = figures.value.lines.find((l) => l.key === props.line);

	return (
		<Frame back={frame}>
			<Page {...props} lineKey={props.line} network={figures.value} line={line.value} entry={entry} />
		</Frame>
	);
}

function Page({ network, line, lineKey, entry, direction: wanted, stop: wantedStop }: {
	network: Network;
	lineKey: string;
	line: Line;
	entry: LineEntry | undefined;
	direction: number | null;
	stop: string | null;
})
{
	const key: PeriodKey = line.periods["30d"] !== undefined ? "30d" : "all";
	const period = line.periods[key];
	const days = period === undefined ? [] : dayTypes(period);
	const [day, setDay] = useState<DayType>(days[0] ?? "weekday");
	const direction = period === undefined ? null : pickDirection(period, wanted);
	const paint = { route: line.route, color: entry?.color ?? null, text_color: entry?.text_color ?? null };

	if (period === undefined || direction === null)
	{
		return <Notice title="Pas de chiffres pour cette ligne" icon="line" />;
	}

	const stop = direction.stops.find((s) => s.stop_id === wantedStop) ?? null;
	const other = period.directions.find((d) => d !== direction) ?? null;
	const scope = stop === null ? directionTotal(direction, day) : stopTotal(stop, day);
	const when = DAY_TYPES.find((d) => d.key === day)?.when ?? "";
	const to = direction.stops.at(-1)?.name ?? "";

	function href(next: Direction, at: Stop | null): string
	{
		return routeHash({
			page: "line",
			network: network.id,
			line: lineKey,
			direction: next.direction,
			stop: at?.stop_id ?? null,
		});
	}

	return (
		<>
			<div className="line-head">
				<Badge line={paint} large />
				<h1>{to === "" ? `Ligne ${line.route}` : `vers ${to}`}</h1>
			</div>
			<div className="controls">
				{other !== null && (
					<a className="pill-link" href={href(other, sameStop(other, stop))}>
						<Icon name="swap" />
						Changer de sens
					</a>
				)}
				{days.length > 1 && (
					<>
						<label htmlFor="day" className="hidden">Jours</label>
						<span className="select-icon">
							<Icon name="calendar" />
							<select id="day" value={day} onChange={(event) => setDay(event.target.value as DayType)}>
								{DAY_TYPES.filter((d) => days.includes(d.key)).map((d) => (
									<option key={d.key} value={d.key}>{d.label}</option>
								))}
							</select>
						</span>
					</>
				)}
			</div>

			<Headline stop={stop} counts={scope} when={when} />
			<Buses counts={scope} />
			<Hours stops={stop === null ? direction.stops : [stop]} day={day} />

			<section className="line-rail" style={{ "--line": badge(paint).background } as CSSProperties}>
				<Head icon="line">Sur toute la ligne, {when}</Head>
				<ol className="stops">
					{direction.stops.map((s, index) =>
					{
						const counts = stopTotal(s, day);
						const mine = s === stop;
						const place = index === 0 ? "départ" : index === direction.stops.length - 1 ? "terminus" : "";

						return (
							<li key={`${s.stop_id}:${index}`} className={mine ? "stop stop-mine" : "stop"}>
								<a href={href(direction, mine ? null : s)} aria-current={mine ? "true" : undefined}>
									<span className="stop-name">
										<span>{s.name === "" ? s.stop_id : s.name}</span>
										<span className="stop-note">{mine ? "arrêt choisi" : place}</span>
									</span>
									<span className="stop-figure">
										{enough(counts)
											? <strong>{formatShare(onTimeShare(counts))}</strong>
											: <span className="stop-note">trop peu</span>}
										<Bar value={enough(counts) ? onTimeShare(counts).value : null} />
									</span>
								</a>
							</li>
						);
					})}
				</ol>
				<p className="aside">Touchez un arrêt pour voir ses chiffres.</p>
			</section>

			<Coverage counts={scope} />
			<p className="aside">
				{key === "30d" ? "Ces 30 derniers jours" : "Depuis le début de la collecte"}, du {formatDay(period.from)} au
				{" "}{formatDay(period.to)}. À l'heure&nbsp;: au plus {inMinutes(EARLY)} d'avance et {inMinutes(LATE)} de retard.
				{" "}<a href="#methode">Comment on compte</a>
			</p>
			<p className="aside">Données&nbsp;: {network.name}, {network.licence}.</p>
		</>
	);
}

// The answer of the page, said first and large: where, when, how often on time.
function Headline({ stop, counts, when }: { stop: Stop | null; counts: Counts; when: string })
{
	const where = stop === null ? "Sur toute la ligne" : `À ${stop.name === "" ? stop.stop_id : stop.name}`;

	return (
		<section className="card verdict">
			<p className="verdict-where">{where}, {when}</p>
			{enough(counts)
				? (
					<p className="verdict-figure">
						<strong>{formatShare(onTimeShare(counts))}</strong>
						des passages sont à l'heure.
					</p>
				)
				: (
					<p className="verdict-figure verdict-thin">
						Trop peu de passages mesurés pour un pourcentage&nbsp;: {formatCount(counts.measured)}, il en faut au
						moins {MIN_MEASURES}.
					</p>
				)}
		</section>
	);
}

function Buses({ counts }: { counts: Counts })
{
	const ten = enough(counts) ? tenBuses(counts) : null;
	if (ten === null)
	{
		return null;
	}

	const fills = [
		...Array<string>(ten.onTime).fill("var(--ok)"),
		...Array<string>(ten.late).fill("var(--late)"),
		...Array<string>(ten.early).fill("var(--other)"),
	];
	const canceled = share(counts.canceled, counts.planned);

	return (
		<section className="card buses">
			<Head icon="bus">Sur 10 passages, {ten.onTime} {ten.onTime > 1 ? "sont" : "est"} à l'heure</Head>
			<div
				className="bus-row"
				role="img"
				aria-label={`${ten.onTime} à l'heure, ${ten.late} en retard, ${ten.early} en avance, sur 10`}
			>
				{fills.map((fill, index) => (
					<svg key={index} viewBox="4 2.2 16 19.4" aria-hidden="true" focusable="false">
						<path d="M8 3h8a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z" fill={fill} />
						<path d="M7.8 18v2.6M16.2 18v2.6" stroke={fill} strokeWidth="2" strokeLinecap="round" />
						<path d="M9 5.3h6" stroke="#ffffff" strokeOpacity="0.7" strokeWidth="1.2" strokeLinecap="round" />
						<rect x="7.2" y="7.4" width="9.6" height="5.7" rx="1.2" fill="#ffffff" fillOpacity="0.9" />
						<circle cx="8.6" cy="15.4" r="1" fill="#ffffff" fillOpacity="0.9" />
						<circle cx="15.4" cy="15.4" r="1" fill="#ffffff" fillOpacity="0.9" />
					</svg>
				))}
			</div>
			<ul className="legend">
				<li><span style={{ background: "var(--ok)" }} />{formatShare(onTimeShare(counts))} à l'heure</li>
				<li>
					<span style={{ background: "var(--late)" }} />
					{formatShare(share(counts.late, counts.measured))} avec plus de {inMinutes(LATE)} de retard
				</li>
				<li>
					<span style={{ background: "var(--other)" }} />
					{formatShare(share(counts.early, counts.measured))} avec plus de {inMinutes(EARLY)} d'avance
				</li>
			</ul>
			{counts.canceled > 0 && (
				<p className="aside">
					En plus, {formatCount(counts.canceled)} passages prévus ont été supprimés ({formatShare(canceled)}).
				</p>
			)}
		</section>
	);
}

function Hours({ stops, day }: { stops: Stop[]; day: DayType })
{
	const list = hours(stops, day);
	const known = list.filter((h) => enough(h.counts));
	if (known.length < 2)
	{
		return null;
	}

	const worst = known.reduce((a, b) => (onTimeShare(b.counts).value ?? 1) < (onTimeShare(a.counts).value ?? 1) ? b : a);

	return (
		<section className="card hours">
			<Head icon="clock">Selon l'heure</Head>
			<p className="aside">
				Le moment le plus difficile est {worst.hour}&nbsp;h&nbsp;: {formatShare(onTimeShare(worst.counts))} des passages à
				l'heure.
			</p>
			<div className="hour-bars" role="img" aria-label="Part des passages à l'heure, heure par heure">
				{list.map(({ hour, counts }) =>
				{
					const value = enough(counts) ? onTimeShare(counts).value : null;

					return (
						<span
							key={hour}
							className={value === null ? "hour-bar hour-bar-empty" : "hour-bar"}
							style={{ height: value === null ? "4px" : `${Math.max(4, Math.round(value * 100))}%` }}
							title={`${hour} h : ${value === null ? "trop peu de données" : formatShare(onTimeShare(counts))}`}
						/>
					);
				})}
			</div>
			<div className="hour-labels" aria-hidden="true">
				<span>{list[0]?.hour} h</span>
				<span>{list.at(-1)?.hour} h</span>
			</div>
		</section>
	);
}

function Coverage({ counts }: { counts: Counts })
{
	const covered = measuredShare(counts);

	return (
		<p className="aside">
			Données reçues pour {formatShare(covered)} des passages prévus, soit {formatCount(covered.part)} sur
			{" "}{formatCount(covered.whole)}. Ce sont les heures que l'exploitant annonce, pas une mesure indépendante.
		</p>
	);
}
