import { useState } from "react";
import { useLoad } from "../load";
import { inspect, sources } from "../sources";
import { Frame } from "../ui";

function Source({ item, refresh }: { item: typeof sources[number]; refresh: number })
{
	const result = useLoad(() => inspect(item.check), item.name + refresh);
	return (
		<section className="card idf">
			<h2><a href={item.href}>{item.name}</a></h2>
			<p role="status">{result.state === "ready" ? result.value : result.state === "loading"
				? "Vérification…" : "Données indisponibles. Réessayez dans quelques instants."}</p>
		</section>
	);
}

export function Sources()
{
	const [refresh, reload] = useState(0);
	return (
		<Frame back={{ href: "#", label: "Accueil" }}>
			<div className="idf">
				<h1>État des données</h1>
				<p>Cette page vérifie les fichiers publiés par PassageRéel et le suivi de la collecte ZOU! Express.
					Une date de relevé indique la période couverte, sans garantir le fonctionnement actuel du réseau.</p>
				<button className="quiet" onClick={() => reload(refresh + 1)}>Vérifier à nouveau</button>
				{sources.map(item => <Source key={item.name} item={item} refresh={refresh} />)}
			</div>
		</Frame>
	);
}
