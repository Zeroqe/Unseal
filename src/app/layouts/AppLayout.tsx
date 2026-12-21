import { useState, type ReactNode } from "react";
import { useAuth } from "../../shared/auth/context";
import { timed } from "../../shared/auth/account";
import { getNeonClient } from "../../shared/neon/client";
import { redirect } from "../router";

export function AppLayout({ path, children }: { path: string; children: ReactNode }) {
	return <>
		<header className="shell__header">
			<a className="brand" href="/">Unseal</a>
			{path.startsWith("/app") && <nav>
				<a href="/app/" aria-current={path !== "/app/profile" ? "page" : undefined}>My gifts</a>
				<a href="/app/profile" aria-current={path === "/app/profile" ? "page" : undefined}>Profile</a>
				<SignOut />
			</nav>}
		</header>
		{children}
	</>;
}

function SignOut() {
	const { refresh } = useAuth();
	const [failed, setFailed] = useState(false);
	return <button className="link" onClick={async () => {
		try {
			await timed(getNeonClient().auth.signOut());
			await refresh();
			redirect("/login");
		} catch { setFailed(true); }
	}}>{failed ? "Retry sign out" : "Sign out"}</button>;
}

