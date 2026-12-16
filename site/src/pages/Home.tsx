import { type FormEvent, useState } from "react";

import { type NetworkListing, loadNetworks } from "../figures";
import { useLoad } from "../load";
import { routeHash } from "../routes";
import { Scene } from "../scene";
import { Broken, Frame, Notice, SOURCE, Waiting } from "../ui";

export function Home()
{
	const networks = useLoad(() => loadNetworks(), "networks");

	return (
		<Frame>
			<div className="scene-card">
				<Scene />
			</div>
			<div className="lead">
				<h1>Votre bus est-il vraiment à l'heure&nbsp;?</h1>
				<p>
					Chaque jour, PassageRéel compare les horaires des bus et des trams aux passages que les réseaux
					annoncent en temps réel, pour dire comment une ligne roule vraiment.
				</p>
			</div>
			{networks.state === "loading" && <Waiting />}
			{networks.state === "failed" && <Broken />}
			{networks.state === "absent" && <Empty />}
			{networks.state === "ready" && (networks.value.length === 0 ? <Empty /> : <Choose networks={networks.value} />)}
		</Frame>
	);
}

function Choose({ networks }: { networks: NetworkListing[] })
{
	const [chosen, setChosen] = useState(networks[0]?.id ?? "");

	function go(event: FormEvent)
	{
		event.preventDefault();
		window.location.hash = routeHash({ page: "network", network: chosen });
	}

	return (
		<>
			<form className="card choose" onSubmit={go}>
				<label htmlFor="network">Votre ville ou votre réseau</label>
				<select id="network" value={chosen} onChange={(event) => setChosen(event.target.value)}>
					{networks.map((network) => (
						<option key={network.id} value={network.id}>
							{network.place === "" ? network.name : `${network.place}, ${network.name}`}
						</option>
					))}
				</select>
				<button type="submit">Continuer</button>
			</form>
			<p className="aside">
				{networks.length === 1 ? "1 réseau suivi" : `${networks.length} réseaux suivis`} pour l'instant.
				Votre réseau manque&nbsp;? <a href={`${SOURCE}/issues`}>Dites-le sur GitHub</a>.
			</p>
		</>
	);
}

function Empty()
{
	return (
		<Notice title="Pas encore de chiffres" icon="clock">
			<p>
				Aucun réseau n'a encore de chiffres publiés. Ils apparaîtront ici après les premières journées de
				collecte.
			</p>
		</Notice>
	);
}
