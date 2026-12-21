import type { Client } from "@neondatabase/serverless";
import { storage, type StorageEnv } from "./storage.ts";

type Remove = (key: string) => Promise<void>;

// Uploads use fresh UUIDs and never reuse a deleted key. An existing asset is
// protected even if temporarily unlinked. Both cards and submissions reference it by FK.
export async function drainCleanup(db: Client, env: StorageEnv, limit = 4, remove?: Remove) {
	const stats = {deleted:0, skipped:0, failed:0};
	const {rows} = await db.query(`with batch as (
		select object_key from public.media_cleanup
		order by queued_at,object_key limit $1 for update skip locked
	)
	update public.media_cleanup q set queued_at=clock_timestamp()
	from batch where q.object_key=batch.object_key
	returning q.object_key, q.queued_at::text as ticket,
		exists(select 1 from public.media_assets a where a.object_key=q.object_key) as protected`, [limit]);
	if (!rows.length) return stats;
	const erase = remove ?? storage(env).deleteObject;
	// No transaction stays open across S3 requests. Concurrent drains are safe:
	// DELETE is idempotent and only the latest ticket can acknowledge the row.
	for (const {object_key:key,ticket,protected:inUse} of rows) {
		if (inUse || !/^cards\/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(key)) {
			stats.skipped++;
			continue;
		}
		try {
			await erase(key);
			const result = await db.query(`delete from public.media_cleanup
				where object_key=$1 and queued_at=$2::timestamptz returning 1`,[key,ticket]);
			if (result.rows.length) stats.deleted++;
			else stats.skipped++;
		} catch { stats.failed++; }
	}
	return stats;
}

export async function pruneRateLimits(db:Client) {
	const result = await db.query(`delete from public.submission_rate_limits
		where window_start < now()-interval '24 hours'`);
	return result.rowCount ?? 0;
}
