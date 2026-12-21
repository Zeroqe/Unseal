import type { Client } from "@neondatabase/serverless";
import { Failure } from "./publications.ts";
import { readPhoto } from "./image.ts";
import { storage, type StorageEnv } from "./storage.ts";

export type Photo = {
	mediaId: string; objectKey: string; width: number; height: number; altText: string;
};

export async function signedPhoto(env: StorageEnv, photo: Photo, signer=storage(env)) {
	const {objectKey, ...fields} = photo;
	return {...fields, previewUrl: await signer.createSignedReadUrl(objectKey)};
}

async function findPhoto(db: Client, owner: string, id: string): Promise<Photo> {
	const {rows:[asset]} = await db.query(`select m.*, g.owner_id from public.media_assets m
		join public.gifts g on g.id=m.gift_id where m.id=$1 and m.status='ready'`, [id]);
	if (!asset) throw new Failure(404,"Photo unavailable.");
	if (asset.owner_id !== owner) throw new Failure(403,"Access denied.");
	return {mediaId:id, objectKey:asset.object_key, width:asset.width, height:asset.height, altText:asset.alt_text};
}

export async function mediaUrl(db: Client, env: StorageEnv, owner: string, id: string) {
	return signedPhoto(env, await findPhoto(db,owner,id));
}

export async function changePhoto(db: Client, env: StorageEnv, owner: string, gift: string, card: string,
	request: Request, body: Record<string, unknown>, rollback: (key:string) => void) {
	const {rows:[row]} = await db.query(`select g.status,g.owner_id,c.media_id from public.gifts g
		join public.cards c on c.gift_id=g.id where g.id=$1 and c.id=$2 for update of g,c`, [gift,card]);
	if (!row) throw new Failure(404,"Card not found.");
	if (row.owner_id !== owner) throw new Failure(403,"Access denied.");
	if (!["draft","collecting"].includes(row.status)) throw new Failure(409,"This gift is read-only.");

	if (request.method === "PATCH") {
		if (typeof body.altText !== "string" || Array.from(body.altText).length > 200)
			throw new Failure(400,"Use up to 200 characters.");
		if (!row.media_id || row.media_id !== body.mediaId) throw new Failure(409,"Photo changed. Refresh this page.");
		await db.query("update public.media_assets set alt_text=$1 where id=$2 and gift_id=$3",[body.altText,row.media_id,gift]);
		return {altText:body.altText};
	}

	let photo: Photo | null = null;
	if (request.method === "POST") {
		let source = request;
		let altText = "";
		if (body.copyFrom !== undefined) {
			if (typeof body.copyFrom !== "string" || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(body.copyFrom))
				throw new Failure(400,"Invalid source.");
			const original = await findPhoto(db,owner,body.copyFrom);
			altText = original.altText;
			const response = await fetch((await signedPhoto(env,original)).previewUrl,{redirect:"manual"});
			if (!response.ok) throw new Failure(502,"Couldn’t copy the photo.");
			source = new Request(request.url,{method:"POST",headers:response.headers,body:await response.arrayBuffer()});
		}
		photo = await storePhoto(db,env,gift,source,altText,rollback);
	}
	await db.query("update public.cards set media_id=$1,type=$2 where id=$3",
		[photo?.mediaId ?? null, photo ? "photo" : "text",card]);
	// Migration 007 releases the previous photo only after its last reference is gone.
	return photo ? signedPhoto(env,photo) : {removed:true};
}

export async function storePhoto(db: Client, env: StorageEnv, gift: string, source: Request,
	altText: string, rollback: (key:string) => void): Promise<Photo> {
	const image = await readPhoto(source);
	if (!image) throw new Failure(400,"Use a valid JPEG, PNG or WebP up to 2 MB and 4096 pixels per side.");
	const key = "cards/" + crypto.randomUUID();
	rollback(key);
	await storage(env).putObject(key,image.bytes,image.mime);
	const {rows:[asset]} = await db.query(`insert into public.media_assets
		(gift_id,object_key,mime_type,size_bytes,width,height,alt_text,status)
		values ($1,$2,$3,$4,$5,$6,$7,'ready') returning id`,
		[gift,key,image.mime,image.bytes.byteLength,image.width,image.height,altText]);
	return {mediaId:asset.id,objectKey:key,width:image.width,height:image.height,altText};
}

export async function deckMedia(db:Client, env:StorageEnv, owner:string, gift:string) {
	const {rows:[g]}=await db.query("select owner_id from public.gifts where id=$1",[gift]);
	if (!g) throw new Failure(404,"Gift not found.");
	if (g.owner_id!==owner) throw new Failure(403,"Access denied.");
	const {rows}=await db.query(`select c.id, m.id as "mediaId",m.object_key as "objectKey",m.width,m.height,m.alt_text as "altText"
		from public.cards c join public.media_assets m on m.id=c.media_id and m.gift_id=c.gift_id
		where c.gift_id=$1 and m.status='ready'`,[gift]);
	if (!rows.length) return [];
	const signer=storage(env);
	return Promise.all(rows.map(async ({id,...photo})=>({id,...await signedPhoto(env,photo as Photo,signer)})));
}
