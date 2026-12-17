import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import worker from "./collect.mjs";

test("retain one successful reading per minute and expire old readings", async (t) => {
    const db = new DatabaseSync(":memory:");
    db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
    const DB = {
        prepare: sql => ({ bind: (...values) => () => db.prepare(sql).run(
            ...values.map(value => value instanceof ArrayBuffer ? new Uint8Array(value) : value)
        ) }),
        batch: statements => statements.map(run => run()),
    };
    let minute = 3000;
    let body = new Uint8Array(131073);
    t.mock.method(Date, "now", () => minute * 60000);
    t.mock.method(globalThis, "fetch", async () => new Response(body));
    const poll = () => worker.scheduled({}, { DB });
    await poll();
    assert.match(db.prepare("SELECT error FROM snapshot").get().error, /exceeds/);
    body = new Uint8Array([1, 2]);
    await poll();
    body = new Uint8Array([3]);
    await poll();
    assert.deepEqual([...db.prepare("SELECT payload FROM snapshot").get().payload], [1, 2]);
    minute += 2160;
    await poll();
    assert.equal(db.prepare("SELECT count(*) AS n FROM snapshot").get().n, 1);
    assert.deepEqual([...db.prepare("SELECT payload FROM snapshot").get().payload], [3]);
    db.close();
});
