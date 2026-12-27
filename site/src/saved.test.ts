import { expect, test, vi } from "vitest";
import { savedCodes, updateSaved } from "./saved";

function memory()
{
	const data = new Map<string, string>();
	return {
		getItem: (key: string) => data.get(key) ?? null,
		setItem: (key: string, value: string) => { data.set(key, value); },
		removeItem: vi.fn((key: string) => { data.delete(key); }),
		clear: () => data.clear(), length: 0, key: () => null,
	};
}

test("removing the last town clears only our entry", () =>
{
	const store = memory();
	store.setItem("other", "untouched");
	updateSaved(store, "75056", true);
	updateSaved(store, "93066", true);
	expect(updateSaved(store, "75056", true)).toEqual(["75056", "93066"]);
	updateSaved(store, "93066", false);
	expect(updateSaved(store, "75056", false)).toEqual([]);
	expect(store.removeItem).toHaveBeenCalledOnce();
	expect(store.getItem("other")).toBe("untouched");
});

test("ignore malformed or duplicated entries", () =>
{
	expect(savedCodes({ getItem: () => "{" })).toEqual([]);
	expect(savedCodes({ getItem: () => '["75056","75056",12345,"<script>"]' })).toEqual(["75056"]);
	expect(() => updateSaved(memory(), "Paris", true)).toThrow();
});

test("removing Lyon leaves Paris favorites intact", () =>
{
	const store = memory();
	updateSaved(store, "75056", true);
	expect(updateSaved(store, "69123", true)).toEqual(["69123", "75056"]);
	expect(updateSaved(store, "69123", false)).toEqual(["75056"]);
});
