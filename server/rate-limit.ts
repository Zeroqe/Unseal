const bytes = new TextEncoder();
const hex = (value: ArrayBuffer) => Array.from(new Uint8Array(value), n=>n.toString(16).padStart(2,"0")).join("");

export async function rateKey(request: Request, digest: string, secret?: string) {
	const local = ["localhost","127.0.0.1","[::1]"].includes(new URL(request.url).hostname);
	const input = bytes.encode((request.headers.get("CF-Connecting-IP") || "local") + ":" + digest);
	if (!secret && local) return hex(await crypto.subtle.digest("SHA-256",input));
	if (!secret || secret.trim().length<32) return null;
	const key = await crypto.subtle.importKey("raw",bytes.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
	return hex(await crypto.subtle.sign("HMAC",key,input));
}

export const takeSlot = `insert into public.submission_rate_limits as r(key,link_id) values ($1,$2)
	on conflict (key) do update set
	count=case when r.window_start <= now()-interval '10 minutes' then 1 else r.count+1 end,
	window_start=case when r.window_start <= now()-interval '10 minutes' then now() else r.window_start end
	where r.count<5 or r.window_start <= now()-interval '10 minutes' returning count`;
