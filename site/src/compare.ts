import type { RailLine } from "./history";

export function compareMonths(months: string[], first: RailLine, second: RailLine)
{
	return months.map((month, i) =>
	{
		const left = first.rates[i] ?? null;
		const right = second.rates[i] ?? null;
		const gap = left === null || right === null ? null : Math.round((left - right) * 1000) / 1000;
		return { month, left, right, gap };
	}).reverse();
}

const signed = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1, signDisplay: "exceptZero" });

export function gapLabel(gap: number | null): string
{
	if (gap === null) return "—";
	if (Math.abs(gap) < 0.05 && gap !== 0) return gap > 0 ? "< +0,1" : "> −0,1";
	return signed.format(gap);
}
