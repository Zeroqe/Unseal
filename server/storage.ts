import { AwsClient } from "aws4fetch";

export type StorageEnv = {
	AWS_ENDPOINT_URL_S3: string;
	AWS_ACCESS_KEY_ID: string;
	AWS_SECRET_ACCESS_KEY: string;
	AWS_REGION: string;
	UNSEAL_MEDIA_BUCKET: string;
};

export function storage(env: StorageEnv) {
	const endpoint = new URL(env.AWS_ENDPOINT_URL_S3);
	const bucket = env.UNSEAL_MEDIA_BUCKET;
	if (endpoint.protocol !== "https:" || !endpoint.hostname.endsWith(".neon.tech") ||
		!endpoint.hostname.includes(".storage.") || !bucket || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket) ||
		!env.AWS_REGION || !env.AWS_ACCESS_KEY_ID || !env.AWS_SECRET_ACCESS_KEY) throw Error("Storage configuration");
	const client = new AwsClient({ service:"s3", region:env.AWS_REGION, accessKeyId:env.AWS_ACCESS_KEY_ID,
		secretAccessKey:env.AWS_SECRET_ACCESS_KEY, retries:1 });

	function path(key: string) {
		if (!/^(cards|checks)\/[0-9a-f-]{36}$/.test(key)) throw Error("Invalid object key");
		return new URL("/" + bucket + "/" + key, endpoint.origin);
	}
	async function send(key: string, method: string, bytes?: ArrayBuffer, type?: string) {
		const headers = new Headers();
		if (bytes && type) {
			headers.set("Content-Type", type);
			headers.set("Cache-Control", "private, no-store");
			const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
			headers.set("X-Amz-Content-Sha256", Array.from(hash, byte => byte.toString(16).padStart(2, "0")).join(""));
		}
		const response = await client.fetch(path(key), {
			method, body:bytes, redirect:"manual", signal:AbortSignal.timeout(15000),
			headers,
		});
		if (!response.ok && !(method === "DELETE" && response.status === 404)) throw Error("Object request failed");
		return response;
	}
	async function deleteObject(key: string) { await send(key, "DELETE"); }
	async function headObject(key: string) {
		const {headers} = await send(key, "HEAD");
		return {size:Number(headers.get("content-length")), type:headers.get("content-type")};
	}
	async function assertPrivate() {
		// Probe a harmless object before sending a personal photo to a new bucket.
		const key = "checks/" + crypto.randomUUID();
		await send(key,"PUT",new Uint8Array([0]).buffer,"application/octet-stream");
		try {
			await headObject(key);
			const response = await fetch(path(key), {redirect:"manual", signal:AbortSignal.timeout(8000)});
			await response.body?.cancel();
			if (![401,403,404].includes(response.status)) throw Error("Private bucket required");
		} finally { await deleteObject(key); }
	}
	// Complete the first signature before fan-out so aws4fetch caches the daily signing key once.
	let firstSignature: Promise<Request> | undefined;
	return {
		headObject, deleteObject,
		async putObject(key: string, bytes: ArrayBuffer, type: string) {
			await assertPrivate();
			await send(key, "PUT", bytes, type);
			const info = await headObject(key);
			if (info.size !== bytes.byteLength || info.type !== type) throw Error("Upload verification failed");
		},
		async createSignedReadUrl(key: string) {
			const url = path(key);
			url.searchParams.set("X-Amz-Expires", "900");
			if (firstSignature) await firstSignature;
			const signed=client.sign(url, {method:"GET", aws:{signQuery:true}});
			firstSignature ??= signed;
			return (await signed).url;
		},
	};
}
