import { expect, test } from "vitest";

import { labelOf, remember } from "./places";
import { parseRoute, routeHash } from "./routes";

test("a place keeps its name after a round trip through the page address", () =>
{
	const at = { lat: 50.636921444, lon: 3.0634861 };
	remember(at, "12 Rue de l'Exemple");

	const back = parseRoute(routeHash({ page: "near", network: "exemple", at }));

	expect(back.page === "near" ? labelOf(back.at) : null).toBe("12 Rue de l'Exemple");
	expect(labelOf({ lat: 50.6, lon: 3.06 })).toBeNull();
});
