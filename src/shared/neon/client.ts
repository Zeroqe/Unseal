import { createClient } from "@neon/neon-js";

function endpoint(value: string | undefined, suffix: string): string {
	const url = value && URL.canParse(value) ? new URL(value) : null;
	if (!url || url.protocol !== "https:" || url.username || url.password ||
		url.search || url.hash || !url.pathname.replace(/\/$/, "").endsWith(suffix)) {
		throw new Error("Set the public Neon HTTPS endpoints in .env.local and restart Vite.");
	}
	return url.href.replace(/\/$/, "");
}

function initialise() {
	return createClient({
		auth: { url: endpoint(import.meta.env.VITE_NEON_AUTH_URL, "/auth") },
		dataApi: { url: endpoint(import.meta.env.VITE_NEON_DATA_API_URL, "/rest/v1") },
	});
}

let client: ReturnType<typeof initialise> | undefined;

export function getNeonClient() {
	return client ??= initialise();
}
