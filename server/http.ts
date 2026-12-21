import { createRemoteJWKSet, jwtVerify } from "jose";
import { Failure } from "./publications";
import type { StorageEnv } from "./storage";

export type Env = StorageEnv & { DATABASE_URL: string; RATE_LIMIT_SECRET?: string; NEON_AUTH_URL?: string; NEON_AUTH_JWKS_URL?: string };
const sets = new Map<string, ReturnType<typeof createRemoteJWKSet>>();
export const headers = { "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff" };
export const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export async function subject(request: Request, env: Env) {
	const token = request.headers.get("Authorization")?.match(/^Bearer ([^ ]+)$/i)?.[1];
	if (!token) throw new Failure(401, "Sign in again.");
	const base = env.NEON_AUTH_URL?.replace(/\/$/, "");
	const jwks = env.NEON_AUTH_JWKS_URL || base + "/.well-known/jwks.json";
	if (!base || !URL.canParse(base) || !URL.canParse(jwks) ||
		new URL(base).protocol !== "https:" || new URL(jwks).protocol !== "https:")
		throw new Failure(503,"Sign-in is temporarily unavailable.");
	const endpoint = new URL(jwks);
	const issuer = new URL(base).origin;
	const keys = sets.get(endpoint.href) ?? createRemoteJWKSet(endpoint);
	sets.set(endpoint.href, keys);
	const { payload } = await jwtVerify(token, keys, {
		issuer, audience: issuer, algorithms: ["EdDSA", "Ed25519"], requiredClaims: ["exp", "sub"],
	}).catch(() => { throw new Failure(401, "Sign in again."); });
	if (!payload.sub || !uuid.test(payload.sub) || payload.role !== "authenticated")
		throw new Failure(403, "Access denied.");
	return payload.sub;
}

export function connectionString(value: string) {
	// Neon Connect can copy a psql command. Accept only a single quoted URI, never execute it.
	const raw = value?.trim() ?? "";
	const uri = raw.match(/^(?:psql\s+)?(['"])(postgres(?:ql)?:\/\/[^\s'"]+)\1$/i)?.[2] ?? raw;
	if (!/^postgres(?:ql)?:\/\//i.test(uri) || !URL.canParse(uri))
		throw new Failure(503, "Invalid database configuration.");
	return uri;
}


