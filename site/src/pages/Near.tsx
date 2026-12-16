import {
	type LineEntry,
	type Network,
	type Stops,
	enough,
	formatCount,
	formatDay,
	formatShare,
	loadNetwork,
	loadStops,
	onTimeShare,
} from "../figures";
import { useLoad } from "../load";
import { EARLY, LATE, inMinutes } from "../method";
import { type NearRow, type NearStop, type Point, RADIUS, closestRows, formatDistance, nearStops } from "../nearby";
import { Icon } from "../icons";
import { labelOf, rememberAround } from "../places";
import { routeHash } from "../routes";
import { Badge, Bar, Broken, Frame, Notice, Waiting } from "../ui";

// More stops than this is a list to scroll, not an answer.
const SHOWN = 8;

export function Near({ network, at }: { network: string; at: Point })
{
	const stops = useLoad(() => loadStops(network), `stops:${network}`);
	const figures = useLoad(() => loadNetwork(network), `network:${network}`);
	const back = { href: routeHash({ page: "network", network }), label: "Changer d'adresse" };

	if (stops.state === "loading" || figures.state === "loading")
	{
		return <Frame back={back}><Waiting /></Frame>;
	}

	if (stops.state !== "ready" || figures.state !== "ready")
	{
		const absent = stops.state === "absent" || figures.state === "absent";

		return (
			<Frame back={back}>
				{absent
					? (
						<Notice title="Pas encore de chiffres pour ce réseau" icon="clock">
							<p><a href="#">Choisir un autre réseau</a></p>
						</Notice>
					)
					: <Broken />}
			</Frame>
		);
	}

	return (
		<Frame back={back}>
			<Around network={figures.value} stops={stops.value} at={at} />
		</Frame>
	);
}

function Around({ network, stops, at }: { network: Network; stops: Stops; at: Point })
{
	const near = nearStops(stops, at).slice(0, SHOWN);
	const closest = near.length === 0 ? nearStops(stops, at, Infinity).slice(0, 1) : [];
	const period = network.periods["30d"];
	const label = labelOf(at) ?? "Point choisi";
	rememberAround(routeHash({ page: "near", network: network.id, at }));

	return (
		<>
			<div className="lead">
				<h1>Autour de chez vous</h1>
				<p>
					Part des passages à l'heure sur toute la ligne, ces 30 derniers jours
					{period === undefined ? "" : `, du ${formatDay(period.from)} au ${formatDay(period.to)}`}.
				</p>
			</div>
			{closest.length > 0 && (
				<Notice title={`Aucun arrêt suivi à moins de ${RADIUS} m`} icon="stop">
					<p>Voici le plus proche, à {formatDistance(closest[0]?.distance ?? 0)} à vol d'oiseau.</p>
				</Notice>
			)}
			<ol className="rail">
				<li className="rail-start">
					<Icon name="home" tile />
					<span className="rail-start-text">
						<span className="rail-caption">Point de départ</span>
						<strong>{label}</strong>
					</span>
				</li>
				{closestRows([...near, ...closest]).map(({ stop, rows }) => (
					<StopLines key={stop.poles[0]?.id ?? stop.name} stop={stop} rows={rows} network={network} />
				))}
			</ol>
			<p className="aside">
				Une barre montre la part des passages à l'heure, soit au plus {inMinutes(EARLY)} d'avance et
				{" "}{inMinutes(LATE)} de retard. Chaque ligne apparaît à l'arrêt le plus proche où elle passe, à vol
				d'oiseau. <a href="#methode">Comment on compte</a>
			</p>
			<p className="aside">Données&nbsp;: {network.name}, {network.licence}.</p>
		</>
	);
}

function StopLines({ stop, rows, network }: { stop: NearStop; rows: NearRow[]; network: Network })
{
	return (
		<li className="rail-stop">
			<h2>
				{stop.name} <span className="distance">à {formatDistance(stop.distance)}</span>
			</h2>
			<ul className="near-lines">
				{rows.map((row) =>
				{
					// The figures are for the whole line, both directions.
					const entry = network.lines.find((l) => l.key === row.key);
					const href = routeHash({
						page: "line",
						network: network.id,
						line: row.key,
						direction: row.direction,
						stop: row.pole,
					});

					return (
						<li key={row.key}>
							<a className="near-line" href={href}>
								<Badge line={row} />
								<span className="near-text">
									<strong>{row.to.length === 0 ? `Ligne ${row.route}` : row.to.map((to) => `vers ${to}`).join(", ")}</strong>
									<Figure entry={entry} />
								</span>
								<span className="near-value">{value(entry)}</span>
							</a>
						</li>
					);
				})}
			</ul>
		</li>
	);
}

function Figure({ entry }: { entry: LineEntry | undefined })
{
	const counts = entry?.periods["30d"];
	if (counts === undefined)
	{
		return <span className="near-note">pas encore de données</span>;
	}

	if (!enough(counts))
	{
		return <span className="near-note">trop peu de passages mesurés pour un pourcentage</span>;
	}

	return (
		<>
			<Bar value={onTimeShare(counts).value} />
			<span className="near-note">sur {formatCount(counts.measured)} passages mesurés</span>
		</>
	);
}

function value(entry: LineEntry | undefined): string
{
	const counts = entry?.periods["30d"];

	return counts === undefined || !enough(counts) ? "" : formatShare(onTimeShare(counts));
}
