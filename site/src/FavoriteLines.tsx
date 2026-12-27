import { useEffect, useState } from "react";
import { type Favorite, favorites, key, save } from "./favorites";

function read()
{
	try { return favorites(localStorage.getItem(key)); }
	catch { return null; }
}

function useLines()
{
	const [items, update] = useState(read);
	useEffect(() =>
	{
		const sync = () => update(read());
		window.addEventListener("storage", sync);
		window.addEventListener("lines-changed", sync);
		return () =>
		{
			window.removeEventListener("storage", sync);
			window.removeEventListener("lines-changed", sync);
		};
	}, []);
	function change(item: Favorite, add: boolean)
	{
		try
		{
			save(localStorage, item, add);
			window.dispatchEvent(new Event("lines-changed"));
		}
		catch { update(null); }
	}
	return { items, change };
}

export function Pin(item: Favorite)
{
	const { items, change } = useLines();
	const active = items?.some(line => line.href === item.href);
	if (!items) return <small>Favoris indisponibles dans ce navigateur.</small>;
	return <button className="quiet" onClick={() => change(item, !active)}>
		{active ? "Retirer de mes lignes" : "Ajouter à mes lignes"}
	</button>;
}

export function FavoriteLines()
{
	const { items, change } = useLines();
	if (!items?.length) return null;
	return (
		<section className="card idf">
			<h2>Mes lignes</h2>
			{items.map(item => (
				<div className="saved-line" key={item.href}>
					<a href={item.href}>{item.label}</a>
					<button className="quiet" aria-label={"Retirer " + item.label} onClick={() => change(item, false)}>Retirer</button>
				</div>
			))}
		</section>
	);
}
