import { useEffect, useState } from "react";

import type { Commune } from "./idf";
import { routeHash } from "./routes";
import { savedCodes, updateSaved } from "./saved";

function read()
{
	try
	{
		return savedCodes(window.localStorage);
	}
	catch
	{
		return null;
	}
}

export function useSaved()
{
	const [codes, setCodes] = useState(read);
	useEffect(() =>
	{
		const sync = () => setCodes(read());
		window.addEventListener("storage", sync);
		return () => window.removeEventListener("storage", sync);
	}, []);

	function change(code: string, add: boolean)
	{
		try
		{
			setCodes(updateSaved(window.localStorage, code, add));
		}
		catch
		{
			setCodes(null);
		}
	}
	return { codes, change };
}

export function SaveTown({ code }: { code: string })
{
	const { codes, change } = useSaved();
	const active = codes?.includes(code);
	return (
		<div>
			{codes !== null && (
				<button className="quiet" onClick={() => change(code, !active)}>
					{active ? "Retirer des favoris" : "Ajouter aux favoris"}
				</button>
			)}
			<p role="status" className="aside">{codes === null ? "Favoris indisponibles dans ce navigateur."
				: active ? "Commune enregistrée sur cet appareil." : "Vos favoris restent dans ce navigateur."}</p>
		</div>
	);
}

export function Favorites({ cities, page = "idf" }: { cities: Pick<Commune, "name" | "code">[]; page?: "idf" | "lyon" })
{
	const { codes } = useSaved();
	const towns = codes?.flatMap(code => cities.find(city => city.code === code) ?? []);
	if (!towns?.length) return null;

	return (
		<nav aria-label="Mes communes" className="idf-scope">
			<strong>Mes communes</strong>
			{towns.map(city => (
				<a key={city.code} href={routeHash({ page, place: city.code })}>
					{city.name} ({city.code.slice(0, 2)})
				</a>
			))}
		</nav>
	);
}
