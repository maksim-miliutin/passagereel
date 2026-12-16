// The drawings of the site, in the grammar of the owner's other sites (ScanJustif,
// Plafond): a 24 unit grid, one 1.5 stroke with round ends, a pale fill under the
// line, on a tile of sky blue.

type Shape = {
	fill?: string; // the pale ground under the line
	line: string;
	solid?: string; // small parts drawn full, in the colour of the line
};

const dot = (x: number, y: number, r: number): string =>
	`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;

const ring = (x: number, y: number, r: number): string =>
	`M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0`;

export const SHAPES = {
	// The pole of a stop, its sign at the top.
	stop: {
		fill: "M8.6 2.8h6.8a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8.6a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z",
		line: "M8.6 2.8h6.8a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2H8.6a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2zM12 10.8V21M9 21.2h6M9.4 5.6h5.2M9.4 8h3.2",
	},
	home: {
		fill: "M4.8 10.6 12 4.4l7.2 6.2v8.6c0 .7-.5 1.2-1.2 1.2H6c-.7 0-1.2-.5-1.2-1.2z",
		line: "M4.8 10.6 12 4.4l7.2 6.2v8.6c0 .7-.5 1.2-1.2 1.2H6c-.7 0-1.2-.5-1.2-1.2zM10 20.4v-4.6c0-.6.4-1 1-1h2c.6 0 1 .4 1 1v4.6",
	},
	locate: {
		fill: dot(12, 12, 6.6),
		line: `${ring(12, 12, 6.6)}${ring(12, 12, 2.3)}M12 2.6v2.8M12 18.6v2.8M2.6 12h2.8M18.6 12h2.8`,
	},
	// Two directions on parallel tracks.
	swap: {
		line: "M4.5 8.5h13M14.5 5.5l3 3-3 3M19.5 15.5h-13M9.5 12.5l-3 3 3 3",
	},
	calendar: {
		fill: "M6.2 5.5h11.6a2.2 2.2 0 0 1 2.2 2.2v10.1a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 17.8V7.7a2.2 2.2 0 0 1 2.2-2.2z",
		line: "M6.2 5.5h11.6a2.2 2.2 0 0 1 2.2 2.2v10.1a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 17.8V7.7a2.2 2.2 0 0 1 2.2-2.2zM4 10.2h16M8.5 3.6v3.6M15.5 3.6v3.6",
		solid: [dot(8, 14, 0.85), dot(12, 14, 0.85), dot(16, 14, 0.85), dot(8, 17.2, 0.85)].join(""),
	},
	clock: {
		fill: dot(12, 12, 8.6),
		line: `${ring(12, 12, 8.6)}M12 7.4V12l3.2 2`,
	},
	// The front of a bus: destination band, windscreen, lights, wheels.
	bus: {
		fill: "M8 3h8a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3z",
		line: "M8 3h8a3 3 0 0 1 3 3v9.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3zM9 5.3h6M8.4 7.4h7.2c.7 0 1.2.5 1.2 1.2v3.3c0 .7-.5 1.2-1.2 1.2H8.4c-.7 0-1.2-.5-1.2-1.2V8.6c0-.7.5-1.2 1.2-1.2zM7.8 18.5v2.2M16.2 18.5v2.2",
		solid: [dot(8.6, 15.4, 0.9), dot(15.4, 15.4, 0.9)].join(""),
	},
	// A line as its map draws it: a route bending through its stops.
	line: {
		fill: [dot(4.8, 18.2, 2.1), dot(10, 11.6, 2.1), dot(14.4, 14.6, 2.1), dot(19.2, 5.8, 2.1)].join(""),
		line: `M6.1 16.6 8.7 13.2M11.7 12.8l1 .6M15.4 12.8l2.8-5.2${ring(4.8, 18.2, 2.1)}${ring(10, 11.6, 2.1)}${ring(14.4, 14.6, 2.1)}${ring(19.2, 5.8, 2.1)}`,
	},
} satisfies Record<string, Shape>;

export type IconName = keyof typeof SHAPES;

// Decorative by default: the words beside it say what it means. A label makes
// the drawing speak for itself, for a button with no text.
export function Icon({ name, tile = false, label }: { name: IconName; tile?: boolean; label?: string })
{
	const shape: Shape = SHAPES[name];

	return (
		<svg
			className={tile ? "icon icon-tile" : "icon"}
			viewBox="0 0 24 24"
			role={label === undefined ? undefined : "img"}
			aria-label={label}
			aria-hidden={label === undefined ? "true" : undefined}
			focusable="false"
		>
			{shape.fill !== undefined && <path className="icon-fill" d={shape.fill} />}
			<path className="icon-line" d={shape.line} />
			{shape.solid !== undefined && <path className="icon-solid" d={shape.solid} />}
		</svg>
	);
}
