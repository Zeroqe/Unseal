export function nextPath(value: string | null) {
	if (!value || !/^\/app(?:[/?#]|$)/.test(value) || /\/\/|\\|%2f|%5c|[\x00-\x20]/i.test(value)) return "/app/";
	const url = new URL(value, location.origin);
	return url.origin === location.origin && /^\/app(?:\/|$)/.test(url.pathname)
		? url.pathname + url.search + url.hash : "/app/";
}

export function subscribe(update: () => void) {
	window.addEventListener("popstate", update);
	return () => window.removeEventListener("popstate", update);
}

export function redirect(path: string) {
	history.replaceState(null, "", path);
	window.dispatchEvent(new PopStateEvent("popstate"));
}

export const giftPath = (id: string) => "/app/gifts/" + id;
export const editPath = (id: string) => giftPath(id) + "/edit";

