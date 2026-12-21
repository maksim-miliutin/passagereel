const feed = "https://proxy-data.zou.maregionsud.fr/GTFS-RT/GTFS-RT_trips_ZOU_express.pb";
const limit = 2 * 1024 * 1024;
const retention = 36 * 60;

async function readFeed() {
    const response = await fetch(feed, {
        signal: AbortSignal.timeout(20000),
        redirect: "manual",
    });
    if (response.status !== 200 || !response.body) {
        throw new Error("HTTP " + response.status);
    }

    const buffer = new Uint8Array(limit);
    let offset = 0;
    for await (const chunk of response.body) {
        if (offset + chunk.length > limit) {
            throw new Error("Feed exceeds 2 MiB");
        }
        buffer.set(chunk, offset);
        offset += chunk.length;
    }
    if (!offset) {
        throw new Error("Empty feed");
    }
    const stream = new Response(buffer.subarray(0, offset)).body.pipeThrough(new CompressionStream("gzip"));
    const compressed = await new Response(stream).arrayBuffer();
    if (compressed.byteLength > 200 * 1024) {
        throw new Error("Compressed feed exceeds 200 KiB");
    }
    return compressed;
}

export default {
    async fetch(request, env) {
        const headers = {
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "no-store",
        };
        const url = new URL(request.url);
        if (url.pathname !== "/api/zou" || url.search) {
            return new Response(null, { status: 404, headers });
        }
        if (request.method !== "GET") {
            return new Response(null, { status: 405, headers: { ...headers, Allow: "GET" } });
        }

        // Count attempts in the last hour, never send a feed or a database error.
        const now = Math.floor(Date.now() / 1000);
        const minute = Math.floor(now / 60);
        try {
            const row = await env.DB.prepare(
                "SELECT COUNT(*) AS attempts, COUNT(*) FILTER (WHERE error IS NULL) AS received, " +
                "MAX(received_at) FILTER (WHERE error IS NULL) AS latest " +
                "FROM snapshot_gzip WHERE minute BETWEEN ? AND ?"
            ).bind(minute - 59, minute).first();
            return Response.json({
                checked: now, latest: row.latest, received: row.received, attempts: row.attempts,
            }, { headers: { ...headers, "Cache-Control": "public, max-age=30" } });
        } catch {
            return new Response(null, { status: 503, headers });
        }
    },

    async scheduled(event, env) {
        if (!env.DB) {
            throw new Error("Missing D1 binding DB for passagereel-zou");
        }
        const received = Math.floor(Date.now() / 1000);
        const minute = Math.floor(received / 60);
        let payload = null;
        let error = null;
        try {
            payload = await readFeed();
        } catch (failure) {
            error = failure.message.slice(0, 160);
            console.error(error);
        }

        await env.DB.batch([
            env.DB.prepare("DELETE FROM snapshot_gzip WHERE minute <= ?").bind(minute - retention),
            env.DB.prepare(
                "INSERT INTO snapshot_gzip (minute, received_at, payload, error) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT(minute) DO UPDATE SET received_at = excluded.received_at, " +
                "payload = excluded.payload, error = excluded.error " +
                "WHERE snapshot_gzip.payload IS NULL AND excluded.payload IS NOT NULL"
            ).bind(minute, received, payload, error),
        ]);
    },
};
