const key = "passagereel.communes.v1";

export function savedCodes(store: Pick<Storage, "getItem">): string[]
{
	const raw = store.getItem(key);
	if (!raw) return [];
	try
	{
		const data: unknown = JSON.parse(raw);
		if (!Array.isArray(data)) return [];
		return [...new Set(data.filter((code): code is string => typeof code === "string" && /^\d{5}$/u.test(code)))];
	}
	catch
	{
		return [];
	}
}

export function updateSaved(store: Storage, code: string, add: boolean): string[]
{
	if (!/^\d{5}$/u.test(code)) throw new Error("Invalid commune code");
	const others = savedCodes(store).filter(item => item !== code);
	const next = add ? [code, ...others] : others;
	if (next.length) store.setItem(key, JSON.stringify(next));
	else store.removeItem(key);
	return next;
}
