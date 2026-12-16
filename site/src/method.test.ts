import { expect, test } from "vitest";

import { inMinutes } from "./method";

test("a margin is said in minutes, whatever its sign, and stays on one line", () =>
{
	expect(inMinutes(-60)).toBe("1 min");
	expect(inMinutes(300)).toBe("5 min");
	expect(inMinutes(90)).toBe("1,5 min");
});
