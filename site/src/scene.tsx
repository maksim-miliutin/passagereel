// The picture at the top of the home page: a bus pulls in to its stop. The clock
// on the pole says when it was due (10:10), the clock in its front wheel when it
// came (10:14): four minutes apart, the gap the site measures. Drawn like the icons, navy line
// over white and sky blue. The bus is a low-floor city bus of today: battery pod
// on the roof, glass doors down to the floor, wheels in their arches, the mirror
// hanging forward. It rolls in once, and not at all for people who asked their
// system for less motion.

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

	return [(62 + 3.6 * Math.sin(a)).toFixed(2), (121 - 3.6 * Math.cos(a)).toFixed(2)];
});

// The side of the bus, its bottom edge cut by an arch over each wheel.
const BODY =
	"M24 56H212c11 0 18.5 7 19.4 17.6L233 112a7 7 0 0 1-7 9H194.5a16.5 16.5 0 0 0-33 0H78.5a16.5 16.5 0 0 0-33 0H22" +
	"a8 8 0 0 1-8-8V66a10 10 0 0 1 10-10z";

// The livery band low on the side, stopping where the arches begin.
const BAND = "M14.6 101H233v8h-43.7a16.5 16.5 0 0 0-22.6 0H73.3a16.5 16.5 0 0 0-22.6 0H14.6z";

const TICKS = [0, 1, 2, 3].map((q) =>
{
	const a = (q * Math.PI) / 2;

	return `M${(286 + 15 * Math.sin(a)).toFixed(2)} ${(40 - 15 * Math.cos(a)).toFixed(2)}L${(286 + 18 * Math.sin(a)).toFixed(2)} ${(40 - 18 * Math.cos(a)).toFixed(2)}`;
}).join("");

export function Scene()
{
	return (
		<svg className="scene" viewBox="0 14 340 134" aria-hidden="true" focusable="false">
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
			<g transform="translate(14 0)">
				<g className="scene-bus">
					<rect className="scene-pod" x="70" y="48.5" width="84" height="9" rx="4" />
					<path className="scene-body" d={BODY} />
					<path className="scene-band" d={BAND} />
					<path className="scene-window" d="M21 66h79v26H21zM136 66h56v26h-56z" />
					<path className="scene-thin" d="M47 66v26M73 66v26M164 66v26" />
					<path className="scene-window" d="M106 66h24v55h-24zM198 66h21v55h-21z" />
					<path className="scene-door-split" d="M118 67.5v52M208.5 67.5v52" />
					<path className="scene-window" d="M224 66h2.4c1.8 0 3.2 1.3 3.4 3.1L232 102h-8z" />
					<rect className="scene-sign" x="194" y="58.8" width="26" height="5" rx="1.5" />
					<path className="scene-sign-text" d="M197.5 61.3h16" />
					<path className="scene-body-line" d={BODY} />
					<path className="scene-headlight" d="M227 108h4.6" />
					<path className="scene-mirror-arm" d="M216 57c9-6 21-5 22.5 6v3" />
					<rect className="scene-mirror" x="235" y="64" width="7" height="12" rx="2.5" />
					<g className="scene-wheel">
						<circle className="scene-tyre" cx="62" cy="121" r="13.5" />
						<circle className="scene-rim" cx="62" cy="121" r="7" />
						{BOLTS.map(([x, y]) => <circle key={`${x}:${y}`} className="scene-bolt" cx={x} cy={y} r="1.1" />)}
					</g>
					<g className="scene-wheel">
						<circle className="scene-tyre" cx="178" cy="121" r="13.5" />
						<circle className="scene-clock" cx="178" cy="121" r="9" />
						<path className="scene-hands-small" d={hands(178, 121, 10, 14, 6.6, 4.4)} />
						<circle className="scene-bolt" cx="178" cy="121" r="1.4" />
					</g>
				</g>
			</g>
		</svg>
	);
}
