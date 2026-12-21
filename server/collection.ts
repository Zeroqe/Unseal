import { rateKey, takeSlot } from "./rate-limit";
import { Client } from "@neondatabase/serverless";
import { connectionString, headers, subject, uuid, type Env } from "./http";
import { Failure } from "./publications";
import { storePhoto } from "./media";

const hex = (bytes: Uint8Array) => Array.from(bytes, n => n.toString(16).padStart(2,"0")).join("");
async function hash(input: string) {
	return hex(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input))));
}

export async function payload(request: Request, limit: number) {
	if (Number(request.headers.get("content-length")) > limit) throw new Failure(413,"File too large.");
	const reader = request.body?.getReader();
	const chunks: Uint8Array[] = [];
	let length = 0;
	if (reader) while (true) {
		const {value,done} = await reader.read();
		if (done) break;
		length += value.length;
		if (length > limit) {
			await reader.cancel();
			throw new Failure(413,"File too large.");
		}
		chunks.push(value);
	}
	const bytes = new Uint8Array(length);
	let offset = 0;
	for (const chunk of chunks) { bytes.set(chunk,offset); offset += chunk.length; }
	return bytes;
}

async function json(bytes: Uint8Array, type: string) {
	if (!bytes.length) return {};
	if (type.split(";")[0] !== "application/json") throw new Failure(400,"Expected JSON.");
	const value = await Promise.resolve().then(() => JSON.parse(new TextDecoder().decode(bytes))).catch(() => null);
	if (!value || typeof value !== "object" || Array.isArray(value)) throw new Failure(400,"Invalid JSON.");
	return value;
}

async function note(request: Request) {
	const bytes = await payload(request,2097152 + 16384);
	const type = request.headers.get("content-type") ?? "";
	let author, body, photo;
	if (type.startsWith("multipart/form-data;")) {
		const form = await new Response(bytes,{headers:{"Content-Type":type}}).formData()
			.catch(() => { throw new Failure(400,"Invalid form."); });
		author = form.get("author_name");
		body = form.get("body") ?? form.get("text");
		photo = form.get("photo");
		if (form.getAll("photo").length > 1 || (photo !== null && !(photo instanceof Blob)))
			throw new Failure(400,"Choose one photo.");
	} else {
		const data = await json(bytes,type);
		author = data.author_name;
		body = data.body ?? data.text;
		if (data.photo != null) throw new Failure(400,"Use a file upload for photos.");
	}
	if (author != null && (typeof author !== "string" || author.length > 80 || author.includes("\0")))
		throw new Failure(400,"Use up to 80 characters for your name.");
	if (typeof body !== "string" || !body.trim() || body.length > 2000 || body.includes("\0"))
		throw new Failure(400,"Write a note of up to 2,000 characters.");
	return { author: author?.trim() || null, body: body.trim(), photo };
}

// Count across rotations, after acquiring the parent lock in a separate statement.
async function count(db: Client, gift: string) {
	const {rows:[row]} = await db.query(`select count(*)::int as total from public.gift_submissions s
		join public.gift_collection_links l on l.id=s.link_id where l.gift_id=$1`,[gift]);
	return row.total as number;
}

async function ownerLink(db: Client, owner: string, gift: string, request: Request, origin: string) {
	const {rows:[g]} = await db.query(`select owner_id,is_collective,status,archived_at
		from public.gifts where id=$1 for update`,[gift]);
	if (!g) throw new Failure(404,"Gift not found.");
	if (g.owner_id !== owner) throw new Failure(403,"Access denied.");
	const editable = g.is_collective && !g.archived_at && ["draft","collecting"].includes(g.status);
	const submissionsCount = await count(db,gift);
	if (request.method === "GET") {
		const {rows:[link]} = await db.query(`select is_active and (expires_at is null or expires_at>now()) as active,
			max_submissions,expires_at from public.gift_collection_links where gift_id=$1
			order by is_active desc, created_at desc limit 1`,[gift]);
		return {hasActiveLink:!!link?.active && editable, submissionsCount,
			maxSubmissions:link?.max_submissions ?? 60, expiresAt:link?.expires_at ?? null};
	}
	await db.query(`update public.gift_collection_links set is_active=false,revoked_at=now()
		where gift_id=$1 and is_active`,[gift]);
	if (request.method === "DELETE") return {hasActiveLink:false};
	if (!editable) throw new Failure(409,"Choose an active group draft first.");
	const options = await json(await payload(request,1024),request.headers.get("content-type") ?? "");
	const max = options.maxSubmissions ?? 60;
	const expiry = options.expiresAt ?? null;
	if (!Number.isInteger(max) || max < 1 || max > 60 || max < submissionsCount)
		throw new Failure(400,"Invalid submission limit.");
	if (expiry !== null && (typeof expiry !== "string" || !(Date.parse(expiry) > Date.now())))
		throw new Failure(400,"Choose a future deadline.");
	const token = hex(crypto.getRandomValues(new Uint8Array(32)));
	await db.query(`insert into public.gift_collection_links(gift_id,token_hash,max_submissions,expires_at)
		values ($1,$2,$3,$4)`,[gift,await hash(token),max,expiry ? new Date(expiry).toISOString() : null]);
	return {token,joinUrl:origin + "/join/" + token};
}

async function join(db: Client, env: Env, token: string, request: Request, pending: (key:string)=>void) {
	const digest = await hash(token);
	const submit = request.method === "POST";
	const message = submit ? await note(request) : null;
	const {rows:[link]} = await db.query(`select l.id,l.gift_id,l.max_submissions,l.is_active,
		l.expires_at <= clock_timestamp() as expired, g.status,g.archived_at,g.is_collective,g.content->>'title' as heading
		from public.gifts g join public.gift_collection_links l on l.gift_id=g.id
		where l.token_hash=$1 ${submit ? "for update of g" : ""}`, [digest]);
	if (!link) throw new Failure(404,"Invitation not found.");
	if (!link.is_active || link.expired || !link.is_collective || link.archived_at ||
		!["draft","collecting"].includes(link.status)) throw new Failure(410,"This invitation is closed.");
	const remaining = Math.max(0,link.max_submissions - await count(db,link.gift_id));
	if (!message) return {title:link.heading?.trim() || "A gift from all of us",remainingSlots:remaining,maxSubmissions:link.max_submissions};
	// Recheck after waiting for the gift lock: a concurrent rotation may have revoked this token.
	const active = await db.query(`select id from public.gift_collection_links where id=$1 and is_active
		and (expires_at is null or expires_at>clock_timestamp()) for update`,[link.id]);
	if (!active.rows.length) throw new Failure(410,"This invitation is closed.");
	if (!remaining) throw new Failure(409,"This gift is full.");
	const key = await rateKey(request,digest,env.RATE_LIMIT_SECRET);
	if (!key) throw new Failure(503,"Submissions are temporarily unavailable. Please try again later.");
	const rate = await db.query(takeSlot,[key,link.id]);
	if (!rate.rows.length) throw new Failure(429,"Too many notes. Please try again in 10 minutes.");
	let mediaId = null;
	if (message.photo) {
		const file = new Request(request.url,{method:"POST",body:message.photo});
		mediaId = (await storePhoto(db,env,link.gift_id,file,"",pending)).mediaId;
	}
	await db.query(`insert into public.gift_submissions(link_id,author_name,body,media_id)
		values ($1,$2,$3,$4)`,[link.id,message.author,message.body,mediaId]);
	return {status:"pending"};
}

export async function collectionRequest({ request, env }: { request:Request; env:Env }) {
	const url = new URL(request.url);
	const owner = url.pathname.match(/^\/api\/gifts\/([^/]+)\/collection-link$/);
	const invitation = url.pathname.match(/^\/api\/join\/([a-f0-9]{64})(\/submissions)?$/);
	let db: Client | undefined, uploaded: string | undefined;
	let committing = false;
	try {
		if ((!owner && !invitation) || (owner && !uuid.test(owner[1]))) throw new Failure(404,"Invitation not found.");
		const methods = owner ? ["GET","POST","DELETE"] : [invitation?.[2] ? "POST" : "GET"];
		if (!methods.includes(request.method)) throw new Failure(405,"Method not allowed.");
		const user = owner ? await subject(request,env) : null;
		db = new Client({connectionString:connectionString(env.DATABASE_URL)});
		await db.connect();
		await db.query("begin");
		const result = owner ? await ownerLink(db,user!,owner[1],request,url.origin)
			: await join(db,env,invitation![1],request,key=>{uploaded=key;});
		committing = true;
		await db.query("commit");
		return Response.json(result,{headers});
	} catch (error) {
		await db?.query("rollback").catch(()=>{});
		if (uploaded && !committing) await db?.query("insert into public.media_cleanup(object_key) values ($1) on conflict do nothing",[uploaded]).catch(()=>{});
		const failure = error instanceof Failure ? error : new Failure(500,"Couldn’t complete the request. Please try again.");
		return Response.json({error:failure.message},{status:failure.status,headers});
	} finally { await db?.end().catch(()=>{}); }
}
