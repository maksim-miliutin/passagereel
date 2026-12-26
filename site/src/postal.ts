import index from "./postcodes.json";

const codes: Record<string, string[]> = index;

export function postalMatches(query: string): string[]
{
	const digits = query.replace(/\s/gu, "");
	return /^\d{5}$/u.test(digits) ? codes[digits] ?? [] : [];
}

export function codeLabel(code: string, query: string): string
{
	const matches = postalMatches(query);
	if (!matches.length) return "";
	const postal = query.replace(/\s/gu, "");
	if (code === postal && matches.includes(code)) return "Code postal et Insee " + code;
	return matches.includes(code) ? "Code postal " + postal : "Code Insee " + code;
}
