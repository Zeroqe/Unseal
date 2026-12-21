import { headers } from "../../server/http";

export function onRequest() {
	return Response.json({error:"Not found."},{status:404,headers});
}
