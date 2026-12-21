import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { gunzipSync } from "node:zlib";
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
    let body = new Uint8Array(2097153);
    t.mock.method(Date, "now", () => minute * 60000);
    t.mock.method(globalThis, "fetch", async () => new Response(body));
    const poll = () => worker.scheduled({}, { DB });
    await poll();
    assert.match(db.prepare("SELECT error FROM snapshot_gzip").get().error, /exceeds/);
    body = new Uint8Array([1, 2]);
    await poll();
    body = new Uint8Array([3]);
    await poll();
    assert.deepEqual([...gunzipSync(db.prepare("SELECT payload FROM snapshot_gzip").get().payload)], [1, 2]);
    minute += 2160;
    await poll();
    assert.equal(db.prepare("SELECT count(*) AS n FROM snapshot_gzip").get().n, 1);
    assert.deepEqual([...gunzipSync(db.prepare("SELECT payload FROM snapshot_gzip").get().payload)], [3]);
    db.close();
});

test("report a missing D1 binding before requesting the feed", async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () => new Response(null));
    await assert.rejects(worker.scheduled({}, {}), /Missing D1 binding DB/);
    assert.equal(fetch.mock.callCount(), 0);
});

test("record a redirect without following it or storing its body", async (t) => {
    const fetch = t.mock.method(globalThis, "fetch", async () =>
        Response.redirect("https://example.org/", 302)
    );
    t.mock.method(console, "error", () => {});
    const DB = {
        prepare: () => ({ bind: (...values) => values }),
        batch: ([, insert]) => {
            assert.equal(insert[2], null);
            assert.equal(insert[3], "HTTP 302");
        },
    };
    await worker.scheduled({}, { DB });
    assert.equal(fetch.mock.calls[0].arguments[1].redirect, "manual");
});

test("publish only counts and timestamps from the last sixty minute slots", async t => {
    const db = new DatabaseSync(":memory:");
    t.after(() => db.close());
    db.exec(readFileSync(new URL("./schema.sql", import.meta.url), "utf8"));
    const DB = {
        prepare: sql => ({ bind: (...args) => ({ first: () => db.prepare(sql).get(...args) }) }),
    };
    t.mock.method(Date, "now", () => 6000000);
    const get = () => worker.fetch(new Request("https://example.org/api/zou"), { DB });
    assert.deepEqual(await (await get()).json(), { checked: 6000, latest: null, received: 0, attempts: 0 });
    db.exec(`INSERT INTO snapshot_gzip VALUES
        (40,2400,x'01',NULL),(41,2460,x'01',NULL),(99,5941,x'02',NULL),(100,6000,NULL,'internal')`);
    const response = await get();
    assert.equal(response.headers.get("Access-Control-Allow-Origin"), "*");
    assert.deepEqual(await response.json(), { checked: 6000, latest: 5941, received: 2, attempts: 3 });
});

test("reject other paths, query strings and writes without leaking failures", async () => {
    for (const [path, method, code] of [
        ["/", "GET", 404], ["/api/zou?sql=1", "GET", 404],
        ["/api/zou", "POST", 405], ["/api/zou", "GET", 503],
    ]) {
        const response = await worker.fetch(new Request("https://example.org" + path, { method }), {});
        assert.equal(response.status, code);
        assert.equal(await response.text(), "");
    }
});
