import { getNeonClient } from "../neon/client";

export type User = { id: string; email: string; name: string };
export type Profile = { display_name: string; locale: string; timezone: string };
const fields = "display_name,locale,timezone";

export function message(error: unknown) {
	const e = error as { status?: number; code?: string };
	if (e?.status === 429 || /rate.limit|too_many/i.test(e?.code ?? "")) return "Too many requests. Please wait a few minutes and try again.";
	if (e?.code === "invalid_credentials") return "Check your email and password.";
	if (e?.status === 401) return "Please sign in again.";
	if (e?.status === 403) return "You don’t have access to this account.";
	if (e?.status === 503) return "Accounts are temporarily unavailable. Please try again later.";
	if (e?.code === "profile") return "We couldn’t access your profile. Check your connection and try again.";
	if (error instanceof TypeError || e?.code === "timeout") return "The connection is taking too long. Please try again.";
	return "We couldn’t complete that request. Check your details and try again.";
}

export async function timed<T>(request: PromiseLike<T>) {
	let timer: number | undefined;
	try {
		return await Promise.race([request, new Promise<never>((_, reject) => {
			timer = window.setTimeout(() => reject({ code: "timeout" }), 25000);
		})]);
	} finally { clearTimeout(timer); }
}

async function readProfile(id: string) {
	const { data, error } = await getNeonClient().from("profiles").select(fields).eq("id", id).maybeSingle();
	if (error) throw { code: "profile" };
	return data as Profile | null;
}

export async function ensureProfile(user: User) {
	const existing = await readProfile(user.id);
	if (existing) return existing;
	// id comes from the JWT default. Never update existing fields on conflict.
	const { error } = await getNeonClient().from("profiles").insert({
		display_name: user.name.slice(0, 100),
		timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
	});
	if (error && error.code !== "23505") throw { code: "profile" };
	const profile = await readProfile(user.id);
	if (!profile) throw { code: "profile" };
	return profile;
}

export async function saveProfile(id: string, values: Profile) {
	const { data, error } = await getNeonClient().from("profiles").update(values)
		.eq("id", id).select(fields).single();
	if (error || !data) throw { code: "profile" };
	return data as Profile;
}
