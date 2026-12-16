// Loading a file for a page, and telling "not published yet" apart from a fault.

import { useEffect, useState } from "react";

import { FiguresError } from "./figures";

export type Loaded<T> =
	| { state: "loading" }
	| { state: "ready"; value: T }
	| { state: "absent" } // the file is not there: no figures for it yet
	| { state: "failed" };

export function useLoad<T>(load: () => Promise<T>, key: string): Loaded<T>
{
	const [loaded, setLoaded] = useState<{ key: string; value: Loaded<T> }>({ key, value: { state: "loading" } });

	useEffect(() =>
	{
		let current = true;
		load().then(
			(value) =>
			{
				if (current)
				{
					setLoaded({ key, value: { state: "ready", value } });
				}
			},
			(error: unknown) =>
			{
				if (current)
				{
					setLoaded({ key, value: settle(error) });
				}
			},
		);

		return () =>
		{
			current = false;
		};
		// The key names what is loaded: the function itself is new on every render
		// and would reload the file each time if it were a dependency.
	}, [key]);

	// A page that changed its key shows loading until its own file arrives,
	// never the previous page's figures.
	return loaded.key === key ? loaded.value : { state: "loading" };
}

export function settle(error: unknown): Loaded<never>
{
	return error instanceof FiguresError && error.status === 404 ? { state: "absent" } : { state: "failed" };
}
