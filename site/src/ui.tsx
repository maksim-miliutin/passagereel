// The pieces every page shares: frame, line badge, share bar and notices.

import type { ReactNode } from "react";

import type { Paint } from "./figures";
import { Icon, type IconName, Mark } from "./icons";
import { badge } from "./paint";

export const SOURCE = "https://github.com/maksim-miliutin/passagereel";

export function Frame({ back, children }: { back?: { href: string; label: string }; children: ReactNode })
{
	return (
		<div className="frame">
			<header className="top">
				<a className="brand" href="#">
					<Mark size={30} />
					<span className="brand-name">PassageRéel</span>
					<span className="promise">La ponctualité des transports en commun</span>
				</a>
			</header>
			<main className="page">
				{back !== undefined && <a className="back" href={back.href}>‹ {back.label}</a>}
				{children}
			</main>
			<footer className="foot">
				<a href="./communes/">Toutes les communes</a>
				<a href="#installation">Installer PassageRéel</a>
				<a href="#donnees/etat">État des données</a>
				<span>Données ouvertes · <a href="https://transport.data.gouv.fr/">transport.data.gouv.fr</a></span>
				<a href={SOURCE}>Code source</a>
			</footer>
		</div>
	);
}

export function Badge({ line, large = false }: { line: Paint & { route: string }; large?: boolean })
{
	const colors = badge(line);

	return (
		<span
			className={large ? "badge badge-large" : "badge"}
			style={{ background: colors.background, color: colors.text }}
		>
			{line.route === "" ? "?" : line.route}
		</span>
	);
}

// value from 0 to 1, or null when there is too little to draw.
export function Bar({ value }: { value: number | null })
{
	return (
		<span className="bar" aria-hidden="true">
			<span style={{ width: `${Math.round((value ?? 0) * 100)}%` }} />
		</span>
	);
}

export function Notice({ title, icon, children }: { title: string; icon?: IconName; children?: ReactNode })
{
	return (
		<section className="notice" role="status">
			<div className="head">
				{icon !== undefined && <Icon name={icon} tile />}
				<h2>{title}</h2>
			</div>
			{children}
		</section>
	);
}

// A heading with the drawing of what the section is about.
export function Head({ icon, children }: { icon: IconName; children: ReactNode })
{
	return (
		<div className="head">
			<Icon name={icon} tile />
			<h2>{children}</h2>
		</div>
	);
}

export function Waiting()
{
	return <p className="waiting" role="status">Chargement…</p>;
}

export function Broken()
{
	return (
		<Notice title="Les données n'ont pas pu être chargées.">
			<p>Vérifiez votre connexion, puis rechargez la page.</p>
		</Notice>
	);
}
