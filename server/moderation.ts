import { Client } from "@neondatabase/serverless";
import { connectionString, headers, subject, uuid, type Env } from "./http";
import { Failure } from "./publications";
import { drainCleanup } from "./cleanup";
import { storage } from "./storage";
import { payload } from "./collection";

const invalid = () => new Failure(400,"Check the name, title, message and photo description.");
async function changes(request: Request) {
	const bytes = await payload(request,16384);
	let value;
	try { value = JSON.parse(new TextDecoder().decode(bytes)); } catch { throw invalid(); }
	if (!value || typeof value !== "object" || Array.isArray(value)) throw invalid();
	const limits = new Map([["author_name",80],["title",120],["message",2000],["alt_text",200]]);
	for (const [k,v] of Object.entries(value)) {
		if (k==="author_name" && v===null) value[k]="";
		else if (!limits.has(k) || typeof v!=="string" || v.includes("\0") || v.length>limits.get(k)!) throw invalid();
		else value[k]=v.trim();
	}
	if (!Object.keys(value).length || value.message==="") throw invalid();
	return value;
}

async function list(db: Client, env: Env, gift: string, url: URL, editable: boolean) {
	const status = url.searchParams.get("status") ?? "pending";
	if (!["pending","approved","rejected","all"].includes(status)) throw new Failure(400,"Unknown filter.");
	const {rows:[counts]} = await db.query(`select count(*)::int total,
		count(*) filter(where status='pending')::int pending,
		count(*) filter(where status='approved')::int approved,
		count(*) filter(where status='rejected')::int rejected
		from public.gift_submissions where gift_id=$1`,[gift]);
	if (url.searchParams.get("counts")==="1") return {counts,editable};
	// Approved entries show the current card. Keep the original intact for a return to Pending.
	const {rows} = await db.query(`select s.id,s.status,s.card_id,s.created_at,s.reviewed_at,
		case when c.id is null then s.author_name else c.author_name end author_name,
		coalesce(c.title,s.title) title,coalesce(c.body,s.body) message,m.object_key,m.alt_text
		from public.gift_submissions s left join public.cards c on c.id=s.card_id and c.gift_id=s.gift_id
		left join public.media_assets m on m.gift_id=s.gift_id and m.status='ready'
			and m.id=case when c.id is null then s.media_id else c.media_id end
		where s.gift_id=$1 and ($2='all' or s.status=$2) order by s.created_at,s.id`,[gift,status]);
	const submissions = await Promise.all(rows.map(async ({object_key,...row}) => ({
		...row, previewUrl:object_key ? await storage(env).createSignedReadUrl(object_key) : null,
	})));
	return {counts,editable,submissions};
}

async function approve(db: Client, gift: string, id?: string) {
	const {rows:[deck]} = await db.query(`select count(*)::int as size,coalesce(max(position)::bigint+1,0)::text as next
		from public.cards where gift_id=$1`,[gift]);
	const {rows} = await db.query(`select id from public.gift_submissions where gift_id=$1 and status='pending'
		and ($2::uuid is null or id=$2) order by created_at,id for update`,[gift,id ?? null]);
	if (!rows.length) return {approved:0};
	if (deck.size+rows.length>60 || Number(deck.next)+rows.length>2147483648)
		throw new Failure(409,"The deck holds 60 cards, including hidden cards. Remove some cards first.");
	const result = await db.query(`with incoming as materialized (
		select s.*,gen_random_uuid() as new_id, row_number() over(order by created_at,id)-1 as offset_n
		from public.gift_submissions s where gift_id=$1 and status='pending' and ($2::uuid is null or id=$2)
	), added as (
		insert into public.cards(id,gift_id,title,body,author_name,media_id,type,position,source,status)
		select new_id,gift_id,title,body,author_name,media_id,case when media_id is null then 'text' else 'photo' end,
			$3::bigint+offset_n,'collaborator','approved' from incoming returning id
	)
	update public.gift_submissions s set status='approved',reviewed_at=now(),card_id=i.new_id
	from incoming i join added a on a.id=i.new_id where s.id=i.id returning s.card_id`,[gift,id ?? null,deck.next]);
	await db.query("update public.gifts set updated_at=now() where id=$1",[gift]);
	return id ? {card_id:result.rows[0].card_id,status:"approved"} : {approved:result.rowCount};
}

async function mutate(db: Client, gift: string, id: string, action: string, patch: Awaited<ReturnType<typeof changes>>) {
	if (id==="approve-pending") return approve(db,gift);
	const {rows:[s]} = await db.query("select * from public.gift_submissions where gift_id=$1 and id=$2 for update",[gift,id]);
	if (!s) throw new Failure(404,"Note not found.");
	if (s.card_id) {
		if (action==="approve") return {card_id:s.card_id,status:"approved"};
		throw new Failure(409,"Edit this card in Builder. Delete the card there to return the original note to Pending.");
	}
	if (action==="DELETE") {
		await db.query("delete from public.gift_submissions where id=$1",[id]);
		return {deleted:true};
	}
	if (action==="PATCH") {
		if (patch.alt_text!==undefined) {
			if (!s.media_id) throw invalid();
			await db.query("update public.media_assets set alt_text=$1 where id=$2 and gift_id=$3",[patch.alt_text,s.media_id,gift]);
		}
		await db.query("update public.gift_submissions set author_name=$1,title=$2,body=$3 where id=$4",
			[(patch.author_name ?? s.author_name) || null,patch.title ?? s.title,patch.message ?? s.body,id]);
		return {status:s.status};
	}
	if (s.status!==(action==="restore" ? "rejected" : "pending")) throw new Failure(409,"Refresh to see this note’s latest status.");
	if (action==="approve") return approve(db,gift,id);
	const status = action==="restore" ? "pending" : "rejected";
	await db.query("update public.gift_submissions set status=$1,reviewed_at=case when $1='pending' then null else now() end where id=$2",[status,id]);
	return {status};
}

export async function moderate({request,env}:{request:Request;env:Env}) {
	let db: Client | undefined;
	try {
		const url=new URL(request.url);
		const path=url.pathname.match(/^\/api\/gifts\/([^/]+)\/submissions(?:\/([^/]+)(?:\/(approve|reject|restore))?)?$/);
		if (!path || !uuid.test(path[1])) throw new Failure(404,"Gift not found.");
		const [,gift,id,action]=path;
		if (id && !uuid.test(id) && (id!=="approve-pending" || action)) throw new Failure(404,"Note not found.");
		const methods=!id ? ["GET"] : action || id==="approve-pending" ? ["POST"] : ["PATCH","DELETE"];
		if (!methods.includes(request.method)) throw new Failure(405,"Method not allowed.");
		const user=await subject(request,env);
		const patch=request.method==="PATCH" ? await changes(request) : null;
		db=new Client({connectionString:connectionString(env.DATABASE_URL)});
		await db.connect();
		await db.query(id ? "begin" : "begin isolation level repeatable read read only");
		const {rows:[g]}=await db.query("select owner_id,status,archived_at from public.gifts where id=$1"+(id?" for update":""),[gift]);
		if (!g) throw new Failure(404,"Gift not found.");
		if (user!==g.owner_id) throw new Failure(403,"Access denied.");
		const editable=!g.archived_at && ["draft","collecting"].includes(g.status);
		if (id && !editable) throw new Failure(409,"This gift is read-only.");
		const result=id ? await mutate(db,gift,id,action ?? request.method,patch) : await list(db,env,gift,url,editable);
		await db.query("commit");
		if (request.method==="DELETE") await drainCleanup(db,env).catch(()=>{});
		return Response.json(result,{headers});
	} catch(e) {
		await db?.query("rollback").catch(()=>{});
		const error=e instanceof Failure ? e : new Failure(500,"Couldn’t load or update submissions. Please refresh.");
		return Response.json({error:error.message},{status:error.status,headers});
	} finally { await db?.end().catch(()=>{}); }
}
