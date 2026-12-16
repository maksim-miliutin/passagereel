import { useEffect, useMemo, useState } from "react";

import { type Address, AddressError, CREDIT, SHORTEST, findAddresses } from "../address";
import { type NetworkListing, type Stops, loadNetworks, loadStops } from "../figures";
import { useLoad } from "../load";
import { type Point, centre } from "../nearby";
import { remember } from "../places";
import { Icon } from "../icons";
import { routeHash } from "../routes";
import { findStops } from "../search";
import { Broken, Frame, Notice, Waiting } from "../ui";

// Wait for a pause in typing before asking the geocoder.
const PAUSE = 250;

export function Where({ network }: { network: string })
{
	const networks = useLoad(() => loadNetworks(), "networks");
	const stops = useLoad(() => loadStops(network), `stops:${network}`);
	const listed = networks.state === "ready" ? networks.value.find((n) => n.id === network) : undefined;

	return (
		<Frame back={{ href: "#", label: listed === undefined ? "Accueil" : place(listed) }}>
			<div className="lead">
				<h1>Où habitez-vous&nbsp;?</h1>
				<p>On cherche les arrêts autour de chez vous et les lignes qui y passent.</p>
			</div>
			{(stops.state === "loading" || networks.state === "loading") && <Waiting />}
			{stops.state === "failed" && <Broken />}
			{stops.state === "absent" && (
				<Notice title="Pas encore d'arrêts pour ce réseau" icon="stop">
					<p>
						Ses arrêts apparaîtront ici avec ses premiers chiffres. <a href="#">Choisir un autre réseau</a>
					</p>
				</Notice>
			)}
			{stops.state === "ready" && networks.state !== "loading" && <Search network={network} stops={stops.value} />}
		</Frame>
	);
}

function Search({ network, stops }: { network: string; stops: Stops })
{
	const [text, setText] = useState("");
	const [addresses, setAddresses] = useState<Address[]>([]);
	const [trouble, setTrouble] = useState<string | null>(null);
	const middle = useMemo(() => centre(stops), [stops]);
	const found = useMemo(() => findStops(stops, text), [stops, text]);

	useEffect(() =>
	{
		setTrouble(null);
		if (text.trim().length < SHORTEST)
		{
			setAddresses([]);
			return;
		}

		const stop = new AbortController();
		const timer = window.setTimeout(() =>
		{
			findAddresses(text, middle, fetch, stop.signal).then(setAddresses, (error: unknown) =>
			{
				if (stop.signal.aborted)
				{
					return;
				}

				setAddresses([]);
				setTrouble(
					error instanceof AddressError && error.status === 429
						? "Trop de recherches d'adresse d'un coup\u00a0: réessayez dans un instant."
						: "La recherche d'adresse ne répond pas. Vous pouvez chercher un arrêt par son nom.",
				);
			});
		}, PAUSE);

		return () =>
		{
			window.clearTimeout(timer);
			stop.abort();
		};
	}, [text, middle]);

	function go(at: Point, label: string)
	{
		remember(at, label);
		window.location.hash = routeHash({ page: "near", network, at });
	}

	return (
		<>
			<Locate onFound={(at) => go(at, "Votre position")} />
			<p className="or" aria-hidden="true">ou</p>
			<div className="search">
				<label htmlFor="place">Une adresse ou un arrêt</label>
				<input
					id="place"
					type="search"
					autoComplete="off"
					value={text}
					onChange={(event) => setText(event.target.value)}
					aria-describedby="place-note"
				/>
				{(found.length > 0 || addresses.length > 0) && (
					<ul className="hits">
						{found.map((hit) => (
							<li key={`stop:${hit.name}:${hit.lat}`}>
								<button type="button" className="hit" onClick={() => go(hit, hit.name)}>
									<Icon name="stop" tile />
									<span className="hidden">Arrêt :</span>
									<span className="hit-text">
										<strong>{hit.name}</strong>
										<span>{hit.routes.length > 0 ? `Lignes ${hit.routes.join(", ")}` : "Aucune ligne suivie"}</span>
									</span>
								</button>
							</li>
						))}
						{addresses.map((hit) => (
							<li key={`address:${hit.label}`}>
								<button type="button" className="hit" onClick={() => go(hit, hit.label)}>
									<Icon name="home" tile />
									<span className="hidden">Adresse :</span>
									<span className="hit-text">
										<strong>{hit.label}</strong>
										{hit.kind === "municipality" && <span>Centre de la commune</span>}
									</span>
								</button>
							</li>
						))}
					</ul>
				)}
				{trouble !== null && <p className="trouble" role="status">{trouble}</p>}
				<p id="place-note" className="aside">
					Un nom d'arrêt se cherche sur cet appareil. Une adresse est envoyée au service d'adresses de l'IGN
					pour la situer. {CREDIT}.
				</p>
			</div>
		</>
	);
}

function Locate({ onFound }: { onFound: (at: Point) => void })
{
	const [state, setState] = useState<"idle" | "asking" | "refused" | "failed">("idle");

	if (!("geolocation" in navigator))
	{
		return null;
	}

	function ask()
	{
		setState("asking");
		navigator.geolocation.getCurrentPosition(
			(position) =>
			{
				setState("idle");
				onFound({ lat: position.coords.latitude, lon: position.coords.longitude });
			},
			(error) => setState(error.code === error.PERMISSION_DENIED ? "refused" : "failed"),
			{ enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
		);
	}

	return (
		<div className="locate">
			<button type="button" className="with-icon" onClick={ask} disabled={state === "asking"}>
				<Icon name="locate" />
				{state === "asking" ? "Recherche de votre position…" : "Me localiser"}
			</button>
			{state === "refused" && (
				<p className="trouble" role="status">La position n'est pas autorisée. Tapez plutôt une adresse.</p>
			)}
			{state === "failed" && (
				<p className="trouble" role="status">La position n'a pas pu être trouvée. Tapez plutôt une adresse.</p>
			)}
			<p className="aside">
				Votre position sert sur cet appareil à trouver les arrêts proches. Elle n'est envoyée nulle part.
			</p>
		</div>
	);
}

export function place(network: NetworkListing): string
{
	return network.place === "" ? network.name : network.place;
}
