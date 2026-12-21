import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { getNeonClient } from "../neon/client";
import { ensureProfile, message, timed, type User, type Profile } from "./account";

type Account = { user: User; profile: Profile };
const Auth = createContext<{ account: Account | null; refresh: () => Promise<void> } | null>(null);
export const useAuth = () => useContext(Auth)!;

async function restore() {
	const { data } = await getNeonClient().auth.getSession();
	if (!data?.user) return null;
	return { user: data.user, profile: await ensureProfile(data.user) };
}

let pending: Promise<Account | null> | undefined;
export function AuthProvider({ children }: { children: ReactNode }) {
	const [account, setAccount] = useState<Account | null>();
	const [error, setError] = useState("");
	const [configured, setConfigured] = useState(true);
	async function refresh() {
		setError("");
		try { getNeonClient(); } catch {
			setConfigured(false);
			setError(import.meta.env.DEV ? "Set both Neon URLs in .env.local and restart Vite."
				: "Accounts are temporarily unavailable. Please try again later.");
			return;
		}
		try {
			pending ??= timed(restore()).finally(() => { pending = undefined; });
			setAccount(await pending);
		} catch (e) { setError(message(e)); }
	}
	useEffect(() => { void refresh(); }, []);
	if (error) return <section className="panel"><h1>Account unavailable</h1><p role="alert">{error}</p>
		<button onClick={refresh}>Try again</button>
		{configured && <button onClick={() => timed(getNeonClient().auth.signOut()).then(() => location.replace("/login")).catch(e => setError(message(e)))}>Sign out</button>}</section>;
	if (account === undefined) return <p className="loading" role="status">Checking your session…</p>;
	return <Auth.Provider value={{ account, refresh }}>{children}</Auth.Provider>;
}
