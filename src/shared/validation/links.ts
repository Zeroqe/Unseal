export function externalUrl(input: string): URL | null {
	if (input.length > 2048 || !input.startsWith("https://") ||
		/[\s\p{Cc}\\]/u.test(input) || !/^https:\/\/[^/@?#]+(?:[/?#]|$)/.test(input)) return null;
	try {
		const url = new URL(input);
		return url.protocol === "https:" && !url.username && !url.password && url.hostname ? url : null;
	} catch { return null; }
}
