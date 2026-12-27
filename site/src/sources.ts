import { label, loadCollection, type Collection } from "./collection";
import { formatDay, loadNetwork } from "./figures";
import { monthLabel, report } from "./history";
import { directory } from "./idf";
import { catalog } from "./lyon";

export function collectionState(value: Collection, now: number)
{
	if (Math.abs(now - value.checked) > 300) return "État à actualiser";
	return label(value);
}

export const sources = [
	{
		name: "Île-de-France Mobilités", href: "#idf/region",
		check: async () => {
			const data = await directory();
			return data.cities.length + " communes · Relevé du " + formatDay(data.updated);
		},
	},
	{
		name: "SNCF · RER et Transilien", href: "#idf/classement",
		check: async () => {
			const data = await report();
			return data.lines.length + " lignes · Dernier mois publié · " + monthLabel(data.months.at(-1)!);
		},
	},
	{
		name: "SYTRAL Mobilités · TCL", href: "#lyon/reseau",
		check: async () => {
			const data = await catalog();
			return data.cities.length + " communes · Relevé du " + formatDay(data.day);
		},
	},
	{
		name: "ZOU! Express · Statistiques", href: "#",
		check: async () => "Dernière journée analysée · " + formatDay((await loadNetwork("zou-express")).last_day),
	},
	{
		name: "ZOU! Express · Collecte", href: "#methode",
		check: async () => {
			const data = await loadCollection(AbortSignal.timeout(8000));
			return collectionState(data, Date.now() / 1000) + " · " + data.received + " relevés sur " + data.attempts + " tentatives en une heure";
		},
	},
];

export async function inspect(check: () => Promise<string>, timeout = 12000)
{
	let timer: ReturnType<typeof setTimeout> | undefined;
	try
	{
		return await Promise.race([check(), new Promise<never>((_, reject) => {
			timer = setTimeout(() => reject(new Error("Timeout")), timeout);
		})]);
	}
	finally { clearTimeout(timer); }
}
