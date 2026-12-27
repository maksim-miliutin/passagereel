import { useSyncExternalStore } from "react";
import { Frame } from "../ui";

type Prompt = Event & { prompt(): Promise<unknown> };
let pending: Prompt | null = null;
const changes = new EventTarget();

function update(value: Prompt | null)
{
	pending = value;
	changes.dispatchEvent(new Event("change"));
}

window.addEventListener("beforeinstallprompt", event => {
	event.preventDefault();
	update(event as Prompt);
});
window.addEventListener("appinstalled", () => update(null));

function subscribe(listener: () => void)
{
	changes.addEventListener("change", listener);
	return () => changes.removeEventListener("change", listener);
}

export function Install()
{
	const prompt = useSyncExternalStore(subscribe, () => pending);
	return (
		<Frame back={{ href: "#", label: "Accueil" }}>
			<section className="card idf">
				<h1>Installer PassageRéel</h1>
				{prompt && <button className="quiet" onClick={() => {
					update(null);
					void prompt.prompt().catch(() => undefined);
				}}>Installer sur cet appareil</button>}
				<p><strong>iPhone ou iPad</strong> · Dans Safari, ouvrez le menu de partage, puis choisissez « Sur l’écran d’accueil ».</p>
				<p><strong>Android</strong> · Dans le menu de Chrome, choisissez « Ajouter à l’écran d’accueil » puis « Installer » si cette option est proposée.</p>
				<p>Une connexion reste nécessaire pour consulter les données de transport.</p>
			</section>
		</Frame>
	);
}
