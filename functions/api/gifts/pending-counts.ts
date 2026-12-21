import { Client } from "@neondatabase/serverless";
import { connectionString, headers, subject, type Env } from "../../../server/http";
import { Failure } from "../../../server/publications";

export async function onRequest({request,env}:{request:Request;env:Env}) {
	let db: Client | undefined;
	try {
		if (request.method!=="GET") throw new Failure(405,"Method not allowed.");
		const owner=await subject(request,env);
		db=new Client({connectionString:connectionString(env.DATABASE_URL)});
		await db.connect();
		const {rows}=await db.query(`select s.gift_id,count(*) filter(where s.status='pending')::int as pending
			from public.gift_submissions s join public.gifts g on g.id=s.gift_id
			where g.owner_id=$1 group by s.gift_id`,[owner]);
		return Response.json(Object.fromEntries(rows.map(r=>[r.gift_id,r.pending])),{headers});
	} catch(e) {
		return Response.json({error:"Counts unavailable."},{status:e instanceof Failure?e.status:500,headers});
	} finally { await db?.end().catch(()=>{}); }
}
