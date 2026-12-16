// The picture at the top of the home page: a bus pulls in to its stop. The clock
// on the pole says when it was due (10:10), the clock in its front wheel when it
// came (10:14): four minutes apart, the gap the site measures. Drawn like the icons, navy line
// over white and sky blue; the bus rolls in once, and not at all for people who
// asked their system for less motion.

// Two decimals, and never "-0.00" from a sine that is not quite zero.
function fixed(n: number): string
{
	return (Math.abs(n) < 0.005 ? 0 : n).toFixed(2);
}

// Hands of a clock at a given time, as two path segments from its centre.
export function hands(cx: number, cy: number, hour: number, minute: number, long: number, short: number): string
{
	const at = (turns: number, length: number) =>
	{
		const angle = turns * 2 * Math.PI;

		return `M${cx} ${cy}L${fixed(cx + length * Math.sin(angle))} ${fixed(cy - length * Math.cos(angle))}`;
	};

	return at(minute / 60, long) + at((hour % 12) / 12 + minute / 720, short);
}

const BOLTS = [0, 1, 2, 3, 4].map((b) =>
{
	const a = (b * 2 * Math.PI) / 5;

	return [(68 + 4.2 * Math.sin(a)).toFixed(2), (120 - 4.2 * Math.cos(a)).toFixed(2)];
});

const TICKS = [0, 1, 2, 3].map((q) =>
{
	const a = (q * Math.PI) / 2;

	return `M${(286 + 15 * Math.sin(a)).toFixed(2)} ${(40 - 15 * Math.cos(a)).toFixed(2)}L${(286 + 18 * Math.sin(a)).toFixed(2)} ${(40 - 18 * Math.cos(a)).toFixed(2)}`;
}).join("");

export function Scene()
{
	return (
		<svg className="scene" viewBox="0 0 340 150" aria-hidden="true" focusable="false">
			<path className="scene-ground" d="M10 129h320" />
			<path className="scene-lane" d="M24 138h18M64 138h18M104 138h18M144 138h18M184 138h18M224 138h18M264 138h18M304 138h18" />

			<g className="scene-stop">
				<path className="scene-line" d="M286 60v69" />
				<rect className="scene-plate" x="273" y="66" width="26" height="16" rx="3" />
				<path className="scene-thin" d="M278 71h16M278 76h10" />
				<circle className="scene-face" cx="286" cy="40" r="20" />
				<path className="scene-thin" d={TICKS} />
				<path className="scene-hands" d={hands(286, 40, 10, 10, 13, 8.5)} />
				<circle className="scene-hub" cx="286" cy="40" r="2.6" />
			</g>

			{/* Moved as a whole by the attribute; the animation moves the inner group. */}
			<g transform="translate(40 0)">
				<g className="scene-bus">
					<path
						className="scene-body"
						d="M40 54h138c8 0 14.5 4.6 17.6 12l10.4 24.8c1.3 3 2 6.2 2 9.5V114a6 6 0 0 1-6 6H40a8 8 0 0 1-8-8V62a8 8 0 0 1 8-8z"
					/>
					<path className="scene-band" d="M33.2 102H208v9H33.2z" />
					<rect className="scene-sign" x="150" y="58.5" width="30" height="6" rx="2" />
					<rect className="scene-window" x="42" y="68" width="28" height="22" rx="3" />
					<rect className="scene-window" x="78" y="68" width="28" height="22" rx="3" />
					<rect className="scene-window" x="114" y="68" width="28" height="22" rx="3" />
					<rect className="scene-door" x="150" y="68" width="22" height="44" rx="2.5" />
					<path className="scene-thin" d="M161 68v44" />
					<path className="scene-window" d="M180 68h6.4c2.8 0 5.3 1.7 6.4 4.3l6.6 17.7H180z" />
					<path className="scene-body-line" d="M40 54h138c8 0 14.5 4.6 17.6 12l10.4 24.8c1.3 3 2 6.2 2 9.5V114a6 6 0 0 1-6 6H40a8 8 0 0 1-8-8V62a8 8 0 0 1 8-8z" />

					<g className="scene-wheel">
						<circle className="scene-tyre" cx="68" cy="120" r="14" />
						<circle className="scene-rim" cx="68" cy="120" r="7.5" />
						{BOLTS.map(([x, y]) => <circle key={`${x}:${y}`} className="scene-bolt" cx={x} cy={y} r="1.2" />)}
					</g>
					<g className="scene-wheel">
						<circle className="scene-tyre" cx="182" cy="120" r="14" />
						<circle className="scene-clock" cx="182" cy="120" r="9.5" />
						<path className="scene-hands-small" d={hands(182, 120, 10, 14, 7, 4.6)} />
						<circle className="scene-bolt" cx="182" cy="120" r="1.4" />
					</g>
				</g>
			</g>
		</svg>
	);
}
