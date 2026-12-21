import { drainCleanup } from "../../../server/cleanup";
import { storage } from "../../../server/storage";
import { Client } from "@neondatabase/serverless";
import { connectionString, headers, subject, uuid, type Env } from "../../../server/http";
import { Failure, manage, visit } from "../../../server/publications";
import { deckMedia, type Photo, changePhoto, mediaUrl, signedPhoto } from "../../../server/media";

async function parse(request: Request) {
	// Workers can expose an empty stream for a POST with Content-Length: 0.
	const raw = await request.text();
	if (!raw) return {};
	if (request.headers.get("content-type")?.split(";")[0].toLowerCase() !== "application/json")
		throw new Failure(400, "Expected JSON.");
	if (raw.length > 1024) throw new Failure(400, "Request too large.");
	const data = await Promise.resolve().then(() => JSON.parse(raw)).catch(() => null);
	if (!data || typeof data !== "object" || Array.isArray(data)) throw new Failure(400, "Invalid JSON.");
	return data;
}

export async function onRequest({request, env}: {request:Request; env:Env}) {
	const url = new URL(request.url);
	const path = url.pathname.slice("/api/v1".length);
	const owner = path.match(/^\/gifts\/([^/]+)\/(publish|revoke|media)$/);
	const recipient = path.match(/^\/public\/gifts\/([\w-]{22,128})(?:\/(open|pick|media))?$/);
	const photo = path.match(/^\/gifts\/([^/]+)\/cards\/([^/]+)\/photo$/);
	const media = path.match(/^\/media\/([^/]+)\/url$/);
	let db: Client | undefined;
	let pendingKey: string | undefined;
	let committing = false;
	try {
		const route = owner || recipient || photo || media;
		if (!route) throw new Failure(404, "Not found");
		const [, key, action = "view"] = route;
		const methods = photo ? ["POST","PATCH","DELETE"] : [action === "view" || action === "media" ? "GET" : "POST"];
		if (!methods.includes(request.method)) throw new Failure(405, "Method not allowed.");
		if ((!recipient && !uuid.test(key)) || (photo && !uuid.test(photo[2]))) throw new Failure(400, "Invalid ID.");
		const user = recipient ? null : await subject(request, env);
		const binary = photo && request.method === "POST" && !request.headers.get("content-type")?.startsWith("application/json");
		const body = binary ? {} : await parse(request);
		if (body.version !== undefined && !Number.isSafeInteger(body.version)) throw new Failure(400, "Invalid version.");
		if (action === "pick" && typeof body.slot !== "string") throw new Failure(400, "Choose a slot.");
		if (!env.DATABASE_URL) throw new Failure(503, "Gift service is not configured.");
		db = new Client({ connectionString: connectionString(env.DATABASE_URL) });
		await db.connect();
		await db.query(action === "publish" ? "begin isolation level repeatable read" : "begin");
		let result;
		if (photo) result = await changePhoto(db, env, user!, key, photo[2], request, body, k => { pendingKey = k; });
		else if (media) result = await mediaUrl(db, env, user!, key);
		else if (user && action==="media") result = await deckMedia(db,env,user,key);
		else if (user) result = await manage(db, user, key, action, body.version);
		else {
			result = await visit(db, key, action, body.slot);
			// Sign only the already-authorized projection, never the snapshot.
			const cards: {id:string;photo?:Photo}[] = result.cards ?? (result.resultCard ? [result.resultCard] : []);
			const photos = cards.filter((c): c is {id:string;photo:Photo}=>!!c.photo);
			if (photos.length) {
				const signer = storage(env);
				const media = await Promise.all(photos.map(async card=>{
					const photo=await signedPhoto(env,card.photo,signer);
					Object.assign(card,{photo});
					return {id:card.id,previewUrl:photo.previewUrl};
				}));
				if (action==="media") result={media};
			} else if (action==="media") result={media:[]};
		}
		committing = true;
		await db.query("commit");
		if (photo && request.method !== "PATCH") await drainCleanup(db,env).catch(() => {});
		const data = "slug" in result ? { ...result, url: url.origin + "/g/" + result.slug } : result;
		return Response.json(data, { headers });
	} catch (error) {
		await db?.query("rollback").catch(() => {});
		if (db && pendingKey && !committing) {
			await db.query("insert into public.media_cleanup(object_key) values ($1) on conflict do nothing",[pendingKey]).catch(() => {});
		}
		const conflict = ["23505","40001","40P01"].includes((error as {code?:string}).code ?? "");
		const failure = error instanceof Failure ? error : conflict
			? new Failure(409, "The gift changed. Refresh and retry.") : new Failure(500, "Gift service unavailable.");
		return Response.json({error: failure.message}, {status:failure.status, headers});
	} finally { await db?.end().catch(() => {}); }
}
