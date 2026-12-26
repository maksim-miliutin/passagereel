import { read } from "./idf";
import { routeHash } from "./routes";

export type Rate = number | null;
export type RailLine = { service: "RER" | "Transilien"; number: string; rates: Rate[] };
export type Report = { months: string[]; lines: RailLine[] };

export function historyLink(service: string, number: string): string
{
	return routeHash({ page: "history", line: lineKey(service, number) });
}

export function lineKey(service: string, number: string): string
{
	return `${service}-${number}`.toLowerCase();
}

function validMonth(value: unknown, index: number, months: string[]): boolean
{
	if (typeof value !== "string" || !/^\d{4}-(0[1-9]|1[0-2])$/u.test(value)) return false;
	const date = new Date(value + "-01T00:00:00Z");
	date.setUTCMonth(date.getUTCMonth() - 1);
	return index === 0 || date.toISOString().slice(0, 7) === months[index - 1];
}

export async function report(): Promise<Report>
{
	const data = await read("history") as Report;
	if (!Array.isArray(data?.months) || data.months.length !== 12 || !data.months.every(validMonth)
		|| !Array.isArray(data.lines) || !data.lines.length)
	{
		throw new Error("Invalid SNCF calendar");
	}

	const seen = new Set<string>();
	for (const line of data.lines)
	{
		if (!["RER", "Transilien"].includes(line?.service) || typeof line.number !== "string"
			|| !/^[A-Z]$/u.test(line.number) || !Array.isArray(line.rates) || line.rates.length !== 12
			|| line.rates.some(rate => rate !== null && (!Number.isFinite(rate) || rate < 0 || rate > 100)))
		{
			throw new Error("Invalid SNCF series");
		}
		const key = lineKey(line.service, line.number);
		if (seen.has(key)) throw new Error("Duplicate SNCF line");
		seen.add(key);
	}
	return data;
}

const monthFormat = new Intl.DateTimeFormat("fr-FR", { month: "long", year: "numeric", timeZone: "UTC" });
const percent = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });

export function monthLabel(month: string): string
{
	return monthFormat.format(new Date(month + "-01T00:00:00Z"));
}

export function rateLabel(rate: Rate | undefined): string
{
	return rate == null ? "Non publié" : percent.format(rate) + " %";
}
