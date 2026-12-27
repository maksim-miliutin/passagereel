import { expect, test } from "vitest";
import { collectionState, inspect } from "./sources";

test("an old collection response cannot claim a live feed", () =>
{
	const snapshot = { checked: 1000, latest: 990, received: 30, attempts: 60 };
	expect(collectionState(snapshot, 1010)).toBe("Collecte en cours");
	expect(collectionState(snapshot, 1500)).toBe("État à actualiser");
	expect(collectionState({ ...snapshot, latest: null }, 1010)).toBe("Aucun relevé récent");
});

test("one timed out source does not hide another", async () =>
{
	const results = await Promise.allSettled([inspect(async () => "TCL"), inspect(() => new Promise(() => {}), 5)]);
	expect(results.map(result => result.status)).toEqual(["fulfilled", "rejected"]);
});
