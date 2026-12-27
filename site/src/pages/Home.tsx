import { FavoriteLines } from "../FavoriteLines";
import { useEffect, useState } from "react";

import { type Collection, label, loadCollection } from "../collection";
import { type NetworkListing, loadNetworks } from "../figures";
import { Icon } from "../icons";
import { useLoad } from "../load";
import { routeHash } from "../routes";
import { Scene } from "../scene";
import { Frame, SOURCE } from "../ui";
import { ParisCard } from "./Paris";
import { LyonCard } from "./Lyon";
import { Overview } from "./Overview";

const zou = "zou-express";
const source = "https://transport.data.gouv.fr/datasets/lignes-des-reseaux-transport-zou-provence-alpes-cote-d-azur-express-3-3";
const paris = new Intl.DateTimeFormat("fr-FR", {
	timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit",
});

function useCollection()
{
	const [value, setValue] = useState<Collection | null>();
	useEffect(() =>
	{
		const controller = new AbortController();
		const { signal } = controller;
		let pending = false;

		async function refresh()
		{
			if (document.hidden || pending)
			{
				return;
			}
			pending = true;
			try
			{
				const result = await loadCollection(AbortSignal.any([signal, AbortSignal.timeout(8000)]));
				if (!signal.aborted) setValue(result);
			}
			catch
			{
				if (!signal.aborted) setValue(null);
			}
			finally
			{
				pending = false;
			}
		}

		void refresh();
		const timer = window.setInterval(refresh, 60000);
		document.addEventListener("visibilitychange", refresh);
		return () =>
		{
			controller.abort();
			window.clearInterval(timer);
			document.removeEventListener("visibilitychange", refresh);
		};
	}, []);
	return value;
}

export function NetworkCards({ networks, status }: {
	networks: NetworkListing[];
	status: Collection | null | undefined;
})
{
	const available = networks.find(network => network.id === zou);

	return (
		<>
			<div className="card">
				<details>
					<summary>
						<Icon name="bus" tile />
						<span><b>ZOU! Express</b><small>Provence-Alpes-Côte d’Azur</small></span>
						<em aria-live="polite">{label(status)}</em><i aria-hidden="true" />
					</summary>
					{available?.last_day && (
						<p>Dernière journée analysée le {available.last_day.split("-").reverse().join("/")}.</p>
					)}
					{status && (
						<p>
							{status.latest !== null && <>Dernier relevé à {paris.format(status.latest * 1000)} (heure de Paris). </>}
							Sur la dernière heure, {status.received} relevé{status.received === 1 ? "" : "s"} reçu{status.received === 1 ? "" : "s"} sur {status.attempts} tentative{status.attempts === 1 ? "" : "s"}.
						</p>
					)}
					<p><a href={source}>Voir la source</a></p>
				</details>
				{available ? (
					<>
						<Overview id={zou} />
						<a className="find-stop" href={routeHash({ page: "network", network: zou })}>Chercher un arrêt ou une adresse →</a>
					</>
				) : <p className="report">Les statistiques de ponctualité ne sont pas encore disponibles.</p>}
			</div>
			{networks.filter(network => network.id !== zou).map(network => (
				<a key={network.id} className="card routes" href={routeHash({ page: "network", network: network.id })}>
					{network.place && network.place + " · "}{network.name} →
				</a>
			))}
		</>
	);
}

export function Home()
{
	const networks = useLoad(() => loadNetworks(), "networks");
	const status = useCollection();

	return (
		<Frame>
			<div className="intro">
				<div className="lead">
					<h1>Votre transport est-il vraiment à l’heure&nbsp;?</h1>
					<p>Consultez les lignes de votre commune et les chiffres de ponctualité disponibles.</p>
				</div>
				<div className="scene-card"><Scene /></div>
			</div>
			<FavoriteLines />
			<ParisCard />
			<LyonCard />
			<a className="card" href="#communes/comparer">Comparer la desserte de deux communes →</a>
			<section className="net">
				<h2>Autres réseaux</h2>
				<NetworkCards networks={networks.state === "ready" ? networks.value : []} status={status} />
				{networks.state === "failed" && <p role="status">Impossible de charger la liste des réseaux.</p>}
				<p className="aside">Votre réseau manque&nbsp;? <a href={SOURCE + "/issues"}>Signalez-le sur GitHub</a></p>
			</section>
			<section className="example">
				<h2>Quand un bus est-il à l’heure&nbsp;?</h2>
				<div className="card">
					<div className="times">
						<div><Icon name="stop" tile /><span>Horaire prévu<b>10 h 10</b></span></div>
						<div><Icon name="clock" tile /><span>Passage annoncé<b>10 h 14</b></span></div>
					</div>
					<p>Dans cet exemple, le bus passe 4 minutes après l’horaire prévu. Il compte comme <strong>à l’heure</strong>, car l’écart ne dépasse pas 5 minutes de retard.</p>
					<a href="#methode">Comment on compte <span aria-hidden="true">→</span></a>
				</div>
			</section>
		</Frame>
	);
}
