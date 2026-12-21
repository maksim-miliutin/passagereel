const endpoint = "https://passagereel-zou.bronykashop-account.workers.dev/api/zou";

export type Collection = {
	checked: number;
	latest: number | null;
	received: number;
	attempts: number;
};

export async function loadCollection(signal: AbortSignal): Promise<Collection>
{
	const response = await fetch(endpoint, { signal, credentials: "omit", referrerPolicy: "no-referrer" });
	if (!response.ok)
	{
		throw new Error("Collection unavailable");
	}
	return readCollection(await response.json());
}

export function readCollection(value: unknown): Collection
{
	if (typeof value !== "object" || value === null)
	{
		throw new Error("Invalid collection");
	}
	const { checked, latest, received, attempts } = value as Collection;
	if (!Number.isSafeInteger(checked) || checked <= 0 || !Number.isInteger(received)
		|| !Number.isInteger(attempts) || received < 0 || attempts < received || attempts > 60
		|| (latest === null ? received !== 0 : !Number.isSafeInteger(latest)
			|| received === 0 || latest > checked || latest <= checked - 3600))
	{
		throw new Error("Invalid collection");
	}
	return { checked, latest, received, attempts };
}

export function label(value: Collection | null | undefined): string
{
	if (value === undefined) return "Vérification…";
	if (value === null) return "État indisponible";
	if (value.latest === null) return "Aucun relevé récent";
	return value.checked - value.latest <= 300 ? "Collecte en cours" : "Collecte interrompue";
}
