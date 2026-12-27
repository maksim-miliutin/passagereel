import { useRef, useState } from "react";

import { useLoad } from "./load";
import type { Line, Stop } from "./lyon";
import { type Pair, geometry, labels, projection } from "./lyonMap";

type Props = { day: string; line: Line; points: Stop[]; visible: Stop[] };
const initial = { x: 300, y: 190, zoom: 1 };

export function RouteMap({ day, line, points, visible }: Props)
{
	const result = useLoad(() => geometry(line.code, day), day + line.code);
	const [view, move] = useState(initial);
	const [id, select] = useState<number>();
	const drag = useRef<Pair | null>(null);
	if (result.state === "loading") return <p role="status">Chargement de la carte…</p>;
	if (result.state !== "ready") return <p>Carte indisponible. Consultez la liste des arrêts.</p>;

	const { paths, borders } = result.value;
	const xy = projection(paths, points);
	const selected = visible.find(point => point.id === id);
	const { x, y, zoom } = view;
	const width = 600 / zoom;
	const height = 380 / zoom;
	function path(parts: Pair[][])
	{
		return parts.map(part => "M" + part.map(([lon, lat]) => xy(lon, lat).join(",")).join("L")).join(" ");
	}
	function focus(point?: Stop)
	{
		select(point?.id);
		if (!point) return move(initial);
		const [cx, cy] = xy(point.x, point.y);
		move({ x: cx, y: cy, zoom: Math.max(3, zoom) });
	}
	const route = path(paths);

	return (
		<section className="card tcl-map" aria-label="Carte de la ligne">
			<div className="tcl-controls">
				<strong>{paths.length ? "Tracé de la ligne" : "Arrêts du secteur"}</strong>
				<button type="button" aria-label="Zoom arrière" disabled={zoom === 1}
					onClick={() => move(zoom <= 2 ? initial : { x, y, zoom: zoom / 2 })}>−</button>
				<button type="button" aria-label="Zoom avant" disabled={zoom >= 16}
					onClick={() => move({ x, y, zoom: Math.min(16, zoom * 2) })}>+</button>
				<button type="button" className="quiet" onClick={() => focus()}>Recentrer</button>
			</div>
			<svg viewBox={[x - width / 2, y - height / 2, width, height].join(" ")}
				aria-label={"Carte de la ligne " + line.code} role="img"
				style={{ touchAction: zoom > 1 ? "none" : "pan-y" }}
				onPointerDown={event => {
					if (zoom <= 1 || event.target instanceof SVGCircleElement) return;
					event.currentTarget.setPointerCapture(event.pointerId);
					drag.current = [event.clientX, event.clientY];
				}}
				onPointerMove={event => {
					if (!drag.current) return;
					const factor = width / event.currentTarget.getBoundingClientRect().width;
					const dx = (drag.current[0] - event.clientX) * factor;
					const dy = (drag.current[1] - event.clientY) * factor;
					drag.current = [event.clientX, event.clientY];
					move(prev => ({ ...prev, x: Math.max(0, Math.min(600, prev.x + dx)), y: Math.max(0, Math.min(380, prev.y + dy)) }));
				}}
				onLostPointerCapture={() => { drag.current = null; }}>
				<path d={path(borders)} fill="none" stroke="#a9bfd5" strokeWidth={1.6 / zoom} />
				{route && <>
					<path d={route} fill="none" stroke="#274464" strokeWidth={8 / zoom} strokeLinejoin="round" />
					<path d={route} fill="none" stroke={line.color} strokeWidth={5 / zoom} strokeLinejoin="round" />
				</>}
				{visible.map(point => {
					const [cx, cy] = xy(point.x, point.y);
					return (
						<circle key={point.id} cx={cx} cy={cy} r={(point === selected ? 11 : 6) / zoom}
							fill={point === selected ? "#ffe17a" : "white"} stroke="#0b3a75" strokeWidth={3 / zoom}
							onClick={() => focus(point)}><title>{point.name} · {point.id}</title></circle>
					);
				})}
				{labels(selected ? [selected] : visible, xy, view).map(label => (
					<text key={label.id} x={label.x + (label.right ? -16 : 16) / zoom} y={label.y}
						textAnchor={label.right ? "end" : "start"} dominantBaseline="middle"
						fontSize={22 / zoom} fontWeight="700" fill="#0b3a75" stroke="white" strokeWidth={6 / zoom}
						paintOrder="stroke" pointerEvents="none">
						{label.name.length > 19 ? label.name.slice(0, 17) + "…" : label.name}
					</text>
				))}
			</svg>
			<select aria-label="Centrer sur un arrêt" value={selected?.id ?? ""}
				onChange={event => focus(visible.find(p => String(p.id) === event.target.value))}>
				<option value="">Centrer sur un arrêt</option>
				{visible.toSorted((a, b) => a.name.localeCompare(b.name, "fr")).map(p =>
					<option key={p.id} value={p.id}>{p.name} · n° {p.id}</option>)}
			</select>
			<p className="aside">{paths.length ? "Tous les tracés de la ligne. Les points indiquent les arrêts du secteur sélectionné."
				: "Tracé non publié. Seuls les points d’arrêt sont affichés."}</p>
		</section>
	);
}
