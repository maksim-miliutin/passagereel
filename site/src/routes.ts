// Page addresses live after the # so that the site stays a set of static files:
// #ilevia, #ilevia/ligne/C3, #methode.

export type Route =
	| { page: "home" }
	| { page: "method" }
	| { page: "network"; network: string }
	| { page: "line"; network: string; line: string }
	| { page: "missing" };

// The same shapes the nightly run gives network ids and line file names.
const NETWORK = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const LINE = /^[A-Za-z0-9_-]+$/u;

export function parseRoute(hash: string): Route
{
	const path = hash.replace(/^#\/?/u, "").replace(/\/$/u, "");
	if (path === "")
	{
		return { page: "home" };
	}

	const parts = path.split("/").map(decode);
	const [first, second, third] = parts;
	if (parts.length === 1 && first === "methode")
	{
		return { page: "method" };
	}

	if (parts.length === 1 && first !== undefined && NETWORK.test(first))
	{
		return { page: "network", network: first };
	}

	if (
		parts.length === 3
		&& first !== undefined
		&& NETWORK.test(first)
		&& second === "ligne"
		&& third !== undefined
		&& LINE.test(third)
	)
	{
		return { page: "line", network: first, line: third };
	}

	return { page: "missing" };
}

export function routeHash(route: Route): string
{
	switch (route.page)
	{
		case "home":
		case "missing":
			return "#";
		case "method":
			return "#methode";
		case "network":
			return `#${route.network}`;
		case "line":
			return `#${route.network}/ligne/${route.line}`;
	}
}

function decode(part: string): string
{
	try
	{
		return decodeURIComponent(part);
	}
	catch
	{
		// A broken escape matches no pattern below and ends on the missing page.
		return "%";
	}
}
