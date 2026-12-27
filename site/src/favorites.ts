import { parseRoute } from "./routes";

export type Favorite = { href: string; label: string };
export const key = "passagereel.lines.v1";

function valid(item: Favorite)
{
	if (typeof item?.href !== "string" || !item.href.startsWith("#")
		|| typeof item.label !== "string" || !item.label.trim()) return false;
	const route = parseRoute(item.href);
	return route.page === "history" || route.page === "line" || (route.page === "lyon" && !!route.line)
		|| (route.page === "idf" && !!route.service);
}

export function favorites(raw: string | null): Favorite[]
{
	try
	{
		const list: unknown = JSON.parse(raw ?? "[]");
		if (!Array.isArray(list)) return [];
		return list.filter(valid).filter((item, index, all) => all.findIndex(other => other.href === item.href) === index);
	}
	catch
	{
		return [];
	}
}

export function save(store: Storage, item: Favorite, add: boolean)
{
	if (!valid(item)) throw new Error("Invalid line");
	const others = favorites(store.getItem(key)).filter(line => line.href !== item.href);
	const next = add ? [item, ...others] : others;
	if (next.length) store.setItem(key, JSON.stringify(next));
	else store.removeItem(key);
}
