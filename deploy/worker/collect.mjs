const feed = "https://proxy-data.zou.maregionsud.fr/GTFS-RT/GTFS-RT_trips_ZOU_express.pb";
const limit = 128 * 1024;
const retention = 36 * 60;

async function readFeed() {
    const response = await fetch(feed, {
        signal: AbortSignal.timeout(20000),
        redirect: "error",
    });
    if (response.status !== 200 || !response.body) {
        throw new Error("HTTP " + response.status);
    }

    const buffer = new Uint8Array(limit);
    let offset = 0;
    for await (const chunk of response.body) {
        if (offset + chunk.length > limit) {
            throw new Error("Feed exceeds 128 KiB");
        }
        buffer.set(chunk, offset);
        offset += chunk.length;
    }
    if (!offset) {
        throw new Error("Empty feed");
    }
    return buffer.slice(0, offset).buffer;
}

export default {
    async scheduled(event, env) {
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
            env.DB.prepare("DELETE FROM snapshot WHERE minute <= ?").bind(minute - retention),
            env.DB.prepare(
                "INSERT INTO snapshot (minute, received_at, payload, error) VALUES (?, ?, ?, ?) " +
                "ON CONFLICT(minute) DO UPDATE SET received_at = excluded.received_at, " +
                "payload = excluded.payload, error = excluded.error " +
                "WHERE snapshot.payload IS NULL AND excluded.payload IS NOT NULL"
            ).bind(minute, received, payload, error),
        ]);
    },
};
