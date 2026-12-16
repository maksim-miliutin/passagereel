import { useEffect, useState } from "react";

import { Home } from "./pages/Home";
import { Method } from "./pages/Method";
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
		case "method":
			return <Method />;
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
