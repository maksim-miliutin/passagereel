import { expect, test } from "vitest";

import { findCities } from "./idf";
import { codeLabel } from "./postal";

const cities = ["77090", "77121", "75056", "78646", "77014", "77442"].map(code => ({
	code, name: "Commune", metro: code === "75056", urban: true, count: 1,
}));

test("a postal code can match several towns or another town's INSEE identifier", () =>
{
	expect(findCities(cities, "region", "77210")).toHaveLength(2);
	expect(findCities(cities, "region", "77090").map(city => city.code)).toEqual(["77121", "77090"]);
	expect(codeLabel("77121", "77090")).toBe("Code postal 77090");
	expect(codeLabel("77090", "77090")).toBe("Code Insee 77090");
});

test("districts and spaces work without changing the territory", () =>
{
	expect(findCities(cities, "region", "75 016")[0]?.code).toBe("75056");
	expect(findCities(cities, "grand-paris", "78000")).toEqual([]);
	expect(findCities(cities, "agglomeration", "78000")[0]?.code).toBe("78646");
});
