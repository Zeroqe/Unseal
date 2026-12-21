import { useState, type FormEvent } from "react";
import { useAuth } from "../../shared/auth/context";
import { message, timed } from "../../shared/auth/account";
import { getNeonClient } from "../../shared/neon/client";
import { redirect } from "../router";

export function AuthForm({ path, next, failed }: { path: string; next: string; failed: boolean }) {
	const register = path === "/register";
	const forgot = path === "/forgot-password";
	const reset = path === "/auth/reset-password";
	const token = new URLSearchParams(location.search).get("token");
	const { refresh } = useAuth();
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const [error, setError] = useState(failed ? "Sign-in didn’t finish. Please try again." : "");
	const auth = getNeonClient().auth;
	const suffix = "?next=" + encodeURIComponent(next);
	const title = register ? "Create your account" : forgot ? "Forgot your password?" : reset ? "Set a new password" : "Welcome back";
	const submit = register ? "Create account" : forgot ? "Send reset link" : reset ? "Reset password" : "Sign in";

	async function run(action: () => Promise<void>) {
		if (busy) return;
		setBusy(true);
		setError("");
		setNotice("");
		try { await timed(action()); }
		catch (e) {
			const reason = message(e);
			setError(reason.startsWith("We couldn’t complete") && (forgot || reset)
				? forgot ? "Email delivery is unavailable. Please try again later." : "This reset link may have expired. Request a new one."
				: reason);
		} finally { setBusy(false); }
	}

	function handle(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const email = String(data.get("email")).trim();
		const password = String(data.get("password"));
		void run(async () => {
			if (forgot) {
				await auth.requestPasswordReset({ email, redirectTo: location.origin + "/auth/reset-password" });
				setNotice("If an account exists, check your inbox and spam folder for a reset link.");
			} else if (reset && token) {
				await auth.resetPassword({ token, newPassword: password });
				redirect("/login?reset=done");
			} else {
				if (register) await auth.signUp.email({ email, password, name: String(data.get("name")).trim() });
				else await auth.signIn.email({ email, password });
				await refresh();
				if (register) setNotice("If verification is required, check your inbox before signing in.");
			}
		});
	}

	return <section className="panel">
		<h1>{title}</h1>
		{reset && !token ? <p>This link is incomplete. <a href="/forgot-password">Request another link</a></p> : <>
			{!forgot && !reset && <>
				<button className="google" disabled={busy} onClick={() => run(async () => {
					await auth.signIn.social({ provider: "google", callbackURL: location.origin + "/auth/callback" + suffix,
						errorCallbackURL: location.origin + "/login?error=oauth" });
				})}>
					<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
						<path d="M22.6 12.25c0-.76-.07-1.49-.2-2.2H12v4.22h5.94c-.28 1.36-1.05 2.54-2.21 3.32A6.8 6.8 0 1 1 16.5 7l3.14-3.1A11 11 0 1 0 12 23c6.37 0 10.6-4.46 10.6-10.75Z"/>
					</svg>
					Continue with Google</button>
				<div className="divider">or</div>
			</>}
			<form onSubmit={handle}>
				{register && <label>Name<input name="name" autoComplete="name" required maxLength={100} pattern=".*\S.*" /></label>}
				{!reset && <label>Email<input name="email" type="email" autoComplete="email" required /></label>}
				{!forgot && <label>{reset ? "New password" : "Password"}
					<input name="password" type="password" minLength={8} maxLength={128} required
						autoComplete={register || reset ? "new-password" : "current-password"} /></label>}
				{!register && !forgot && !reset && <a className="forgot" href="/forgot-password">Forgot password?</a>}
				<button disabled={busy}>{busy ? "Please wait…" : submit}</button>
			</form>
		</>}
		{error && <p role="alert">{error}</p>}
		{reset && token && error && <p><a href="/forgot-password">Request another link</a></p>}
		{notice && <p role="status">{notice}</p>}
		{location.search === "?reset=done" && <p role="status">Password updated. Sign in with your new password.</p>}
		<p>{register || forgot || reset ? <a href={"/login" + suffix}>Back to sign in</a> :
			<>New to Unseal? <a href={"/register" + suffix}>Create an account</a></>}</p>
	</section>;
}

