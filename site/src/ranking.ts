import type { RailLine } from "./history";

export function ranking(lines: RailLine[], month: number, service = "")
{
	const ordered = lines.filter(line => !service || line.service === service)
		.map(line => ({ line, rate: line.rates[month] ?? null }))
		.sort((a, b) => (b.rate ?? -1) - (a.rate ?? -1) || a.line.number.localeCompare(b.line.number));
	let position = 0;
	return ordered.map(({ line, rate }, i) =>
	{
		if (rate !== ordered[i - 1]?.rate) position = i + 1;
		return { line, rate, rank: rate === null ? null : position };
	});
}
