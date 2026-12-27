import { useEffect, useState } from "react";

import { History } from "./pages/History";
import { Ranking } from "./pages/Ranking";
import { Towns } from "./pages/Towns";
import { Sources } from "./pages/Sources";
import { Install } from "./pages/Install";
import { Home } from "./pages/Home";
import { LinePage } from "./pages/LinePage";
import { Lyon } from "./pages/Lyon";
import { Method } from "./pages/Method";
import { Near } from "./pages/Near";
import { Paris } from "./pages/Paris";
import { Where } from "./pages/Where";
import { parseRoute } from "./routes";
import { Frame, Notice } from "./ui";

export function App()
{
	const [hash, setHash] = useState(window.location.hash);

	useEffect(() =>
	{
		function follow()
		{
			setHash(window.location.hash);
			window.scrollTo(0, 0);
		}

		window.addEventListener("hashchange", follow);

		return () => window.removeEventListener("hashchange", follow);
	}, []);

	const route = parseRoute(hash);
	switch (route.page)
	{
		case "home":
			return <Home />;
		case "ranking":
			return <Ranking />;
		case "towns":
			return <Towns />;
		case "sources":
			return <Sources />;
		case "install":
			return <Install />;
		case "method":
			return <Method />;
		case "history":
			return <History line={route.line} against={route.against} />;
		case "lyon":
			return <Lyon place={route.place} line={route.line} />;
		case "idf":
			return <Paris service={route.service} place={route.place} />;
		case "network":
			return <Where network={route.network} />;
		case "near":
			return <Near network={route.network} at={route.at} />;
		case "line":
			return (
				<LinePage network={route.network} line={route.line} direction={route.direction} stop={route.stop} />
			);
		default:
			return <Missing />;
	}
}

function Missing()
{
	return (
		<Frame back={{ href: "#", label: "Accueil" }}>
			<Notice title="Cette page n'existe pas.">
				<p>
					<a href="#">Choisir sa ville</a> pour retrouver les lignes près de chez soi.
				</p>
			</Notice>
		</Frame>
	);
}
