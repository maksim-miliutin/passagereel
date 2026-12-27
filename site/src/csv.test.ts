import { expect, test } from "vitest";
import { csv } from "./csv";

test("French spreadsheet values preserve nulls, signs and accents", () =>
{
	expect(csv([['Écart; "A"', -1.5, 0, null]])).toBe('\uFEFF"Écart; ""A""";-1,5;0;\r\n');
	expect(csv([["a\nb", "  =1+1", "@test"]])).toBe('\uFEFF"a\nb";"\'  =1+1";"\'@test"\r\n');
});
