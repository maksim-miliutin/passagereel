// The method's choices as the site explains them, in seconds. They must stay equal
// to src/passagereel/method.py: tests/test_site_method.py compares the two files.

export const EARLY = -60;
export const LATE = 300;
export const GAP = 300;
export const STALE = 300;
export const FRESH = 120;

const minutes = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

// "1 min", "5 min", "2 min", with a space that never breaks the line between
// the number and its unit.
export function inMinutes(seconds: number): string
{
	return `${minutes.format(Math.abs(seconds) / 60)}\u00a0min`;
}
