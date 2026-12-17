// The drawings of the site. Each is coloured in like a transit sign, in layers
// that always mean the same thing: sky blue for the body of a thing, white for
// glass and paper, yellow for what lights up or tells the time (as the clock in
// the mark), and over them one navy line with round ends on a 24 unit grid.

type Shape = {
	fill?: string; // the body, sky blue
	light?: string; // glass and paper, white
	accent?: string; // what lights up or tells the time, yellow
	line: string;
	solid?: string; // small parts drawn full, in the colour of the line
};

// Two decimals at most, so that the paths stay short and readable.
const n = (value: number): string => String(Math.round(value * 100) / 100);

const dot = (x: number, y: number, r: number): string =>
	`M${n(x - r)} ${n(y)}a${n(r)} ${n(r)} 0 1 0 ${n(2 * r)} 0a${n(r)} ${n(r)} 0 1 0 ${n(-2 * r)} 0z`;

// A rounded rectangle, closed, from its top left corner.
const box = (x: number, y: number, w: number, h: number, r: number): string =>
	`M${n(x + r)} ${n(y)}h${n(w - 2 * r)}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(r)}v${n(h - 2 * r)}` +
	`a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(r)}h${n(-(w - 2 * r))}a${n(r)} ${n(r)} 0 0 1 ${n(-r)} ${n(-r)}` +
	`v${n(-(h - 2 * r))}a${n(r)} ${n(r)} 0 0 1 ${n(r)} ${n(-r)}z`;

// The bus seen from the side, as on the home page: one band of glass that
// drops into the windscreen, the mirror hanging forward from the roof, and the
// bottom edge stopping where each wheel begins.
const BUS_BODY = "M4 6.6h13.8c2 0 3.6 1.4 3.8 3.4l.5 5.4a1.6 1.6 0 0 1-1.6 1.8H3.6A1.6 1.6 0 0 1 2 15.6V8.6a2 2 0 0 1 2-2z";
const BUS_EDGE =
	"M4.6 17.2h-1A1.6 1.6 0 0 1 2 15.6V8.6a2 2 0 0 1 2-2h13.8c2 0 3.6 1.4 3.8 3.4l.5 5.4a1.6 1.6 0 0 1-1.6 1.8h-1.1M14.6 17.2H9.4";
const BUS_GLASS = "M4.2 9h15.4c.6 0 1.1.4 1.2 1l.5 4.6h-1.9a.6.6 0 0 1-.6-.6v-1.6H4.2z";

// The same bus, drawn full in one colour for the row of ten passages: its
// body, the glass and doors in white, and where its wheels sit.
export const SMALL_BUS = {
	viewBox: "0 0 49 25",
	body: "M4 2.6h36c3.2 0 5.6 2.2 5.9 5.4l.6 8.4a2.4 2.4 0 0 1-2.4 2.6h-4.5a4.7 4.7 0 0 0-9.4 0H17.8a4.7 4.7 0 0 0-9.4 0H3.6a2.2 2.2 0 0 1-2.2-2.2V5a2.4 2.4 0 0 1 2.6-2.4z",
	glass: "M3.6 5.2h32.6v5.2H3.6zM37.6 5.2h4v12h-4zM42.8 5.2h.4c.9 0 1.6.7 1.7 1.6l.6 6.6h-2.7z",
	pillars: "M14.4 5.2v5.2M25.4 5.2v5.2",
	mirror: "M40.6 3c2.6-1.6 5.6-1 6 1.8v1.6",
	wheels: [13.1, 35.1],
	axle: 19,
};

const HOUSE = "M4.8 11.2 12 4.8l7.2 6.4v7.8c0 .7-.5 1.2-1.2 1.2H6c-.7 0-1.2-.5-1.2-1.2z";
const HOUSE_DOOR = "M7.8 20.2v-5.4c0-.6.4-1 1-1h1.8c.6 0 1 .4 1 1v5.4";
const HOUSE_WINDOW = box(13.4, 12.6, 3.6, 3.4, 0.7);
const STOP_FLAG = box(5.6, 2.6, 12.8, 7.2, 2);
const STOP_TIMES = box(13.2, 12.4, 4.6, 5.6, 1);
const CALENDAR = box(4, 5.6, 16, 14.6, 2.4);
const CALENDAR_DAY = box(14.4, 15.2, 3.2, 3.2, 0.8);

export const SHAPES = {
	// A French stop pole: the flag with a line badge and the name of the stop,
	// and the frame of its timetable on the pole.
	stop: {
		fill: STOP_FLAG,
		accent: STOP_TIMES,
		line: `${STOP_FLAG}M12.6 5.2h3.2M12.6 7.2h1.8M12 9.8v11.4M9.2 21.2h5.6${STOP_TIMES}`,
		solid: box(7.7, 4.4, 3.4, 3.6, 0.8),
	},
	// Home, a light on in the window.
	home: {
		fill: HOUSE,
		light: "M8.8 13.8h1.8c.6 0 1 .4 1 1v5.4H7.8v-5.4c0-.6.4-1 1-1z",
		accent: HOUSE_WINDOW,
		line: `${HOUSE}${HOUSE_DOOR}${HOUSE_WINDOW}`,
	},
	// You are here: the yellow point in the middle of the sight.
	locate: {
		fill: dot(12, 12, 6.8),
		accent: dot(12, 12, 2.6),
		line: `M${n(5.2)} 12a6.8 6.8 0 1 0 13.6 0a6.8 6.8 0 1 0-13.6 0${"M9.4 12a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0-5.2 0"}M12 2.4v2.8M12 18.8v2.8M2.4 12h2.8M18.8 12h2.8`,
	},
	// Out to the terminus and back: the loop at the end of a line.
	swap: {
		fill: "M4.2 7.4h10.2a4.8 4.8 0 0 1 0 9.6H4.2z",
		line: "M4.2 4.8v5.2M4.2 7.4h10.2a4.8 4.8 0 0 1 0 9.6H5M8 14l-3 3 3 3",
	},
	// A page of days under a navy band, the chosen day in yellow.
	calendar: {
		light: CALENDAR,
		accent: CALENDAR_DAY,
		line: `${CALENDAR}M8.4 3.4v3.6M15.6 3.4v3.6${CALENDAR_DAY}`,
		solid: [
			"M4 10.4V8a2.4 2.4 0 0 1 2.4-2.4h11.2A2.4 2.4 0 0 1 20 8v2.4z",
			dot(8, 13.6, 0.95),
			dot(12, 13.6, 0.95),
			dot(16, 13.6, 0.95),
			dot(8, 16.8, 0.95),
			dot(12, 16.8, 0.95),
		].join(""),
	},
	// Two hands, the time it was due and the time it came, the gap in yellow.
	clock: {
		light: dot(12, 12, 8.6),
		accent: "M12 12V5.6a6.4 6.4 0 0 1 5.54 3.2z",
		line: `${"M3.4 12a8.6 8.6 0 1 0 17.2 0a8.6 8.6 0 1 0-17.2 0"}M12 12V5.6M12 12l5.54-3.2M12 18.4v-.9M5.6 12h.9M18.4 12h-.9`,
		solid: dot(12, 12, 1.2),
	},
	bus: {
		fill: BUS_BODY,
		light: [BUS_GLASS, dot(7, 17.2, 1.6), dot(17, 17.2, 1.6)].join(""),
		line: [
			BUS_EDGE,
			BUS_GLASS,
			"M9.6 9v3.4M14.6 9v3.4M19.6 6.8c1.5-1 3.2-.6 3.4 1.2v1.2",
			"M5.4 17.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0",
			"M15.4 17.2a1.6 1.6 0 1 0 3.2 0a1.6 1.6 0 1 0-3.2 0",
		].join(""),
	},
	// A line as a network map draws it: straight runs and 45 degree turns,
	// through its stops, yours in yellow.
	line: {
		light: [dot(4.4, 19.2, 1.9), dot(17.4, 11.4, 1.9), dot(17.4, 4.6, 1.9)].join(""),
		accent: dot(11.6, 19.2, 2.2),
		line: [
			"M6.3 19.2h3.1M13.8 19.2h.6l3-3V13.3M17.4 9.5V6.5",
			"M2.5 19.2a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
			"M9.4 19.2a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0-4.4 0",
			"M15.5 11.4a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
			"M15.5 4.6a1.9 1.9 0 1 0 3.8 0a1.9 1.9 0 1 0-3.8 0",
		].join(""),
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
			{shape.light !== undefined && <path className="icon-light" d={shape.light} />}
			{shape.accent !== undefined && <path className="icon-accent" d={shape.accent} />}
			<path className="icon-line" d={shape.line} />
			{shape.solid !== undefined && <path className="icon-solid" d={shape.solid} />}
		</svg>
	);
}

// The mark of the site, the same drawing as public/favicon.svg: a P drawn as a
// line on a network map, a stop at each end, and in yellow the bus, where it
// really passes. A test keeps the two copies equal.
export function Mark({ size }: { size: number })
{
	return (
		<svg className="mark" width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
			<rect width="32" height="32" rx="7" fill="#002654" />
			<path
				d="M10 24.4V7.6h6.2a5.4 5.4 0 0 1 0 10.8H10"
				fill="none"
				stroke="#fff"
				strokeWidth="2.4"
				strokeLinecap="round"
				strokeLinejoin="round"
			/>
			<circle cx="10" cy="7.6" r="2.1" fill="#002654" stroke="#fff" strokeWidth="1.3" />
			<circle cx="10" cy="24.4" r="2.1" fill="#002654" stroke="#fff" strokeWidth="1.3" />
			<circle cx="21.6" cy="13" r="2.7" fill="#ffe17a" stroke="#002654" strokeWidth="1.2" />
		</svg>
	);
}
