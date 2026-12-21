import { Client } from "@neondatabase/serverless";
import { drainCleanup, pruneRateLimits } from "../../server/cleanup";
import type { StorageEnv } from "../../server/storage";

type Env = StorageEnv & {DATABASE_URL:string};

export default {
	async scheduled(_event: unknown, env:Env) {
		const stats = {deleted:0,skipped:0,failed:0,expired:0};
		let db: Client | undefined;
		try {
			if (!env.DATABASE_URL) throw Error();
			db = new Client({connectionString:env.DATABASE_URL,connectionTimeoutMillis:10000});
			await db.connect();
			stats.expired = await pruneRateLimits(db);
			Object.assign(stats, await drainCleanup(db,env,16));
		} catch {
			stats.failed++;
			throw Error("Cleanup unavailable");
		} finally {
			await db?.end().catch(()=>{});
			console.log(JSON.stringify(stats));
		}
	},
};
