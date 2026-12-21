import { useState, type FormEvent } from "react";
import { useAuth } from "../../shared/auth/context";
import { message, saveProfile, timed } from "../../shared/auth/account";

const zones = Intl.supportedValuesOf?.("timeZone") ?? [
	Intl.DateTimeFormat().resolvedOptions().timeZone, "Europe/London", "Europe/Kiev", "America/New_York", "Asia/Tokyo",
];
function options(values: string[]) {
	return Array.from(new Set(values), value => <option key={value}>{value}</option>);
}

export function ProfilePage() {
	const { account, refresh } = useAuth();
	const [state, setState] = useState("");
	const { user, profile } = account!;
	async function save(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const data = new FormData(event.currentTarget);
		const display_name = String(data.get("display_name")).trim();
		const locale = String(data.get("locale")).trim();
		const timezone = String(data.get("timezone")).trim();
		if (!display_name) return setState("Enter your name.");
		try {
			Intl.getCanonicalLocales(locale);
			new Intl.DateTimeFormat(locale, { timeZone: timezone });
		} catch { return setState("Check your locale and time zone."); }
		setState("Saving…");
		try {
			await timed(saveProfile(user.id, { display_name, locale, timezone }));
			await refresh();
			setState("Saved");
		} catch (e) { setState(message(e)); }
	}
	return <section className="panel">
		<h1>Profile</h1>
		<form onSubmit={save} onChange={() => setState("")}>
			<label>Email<input type="email" readOnly value={user.email} /></label>
			<label>Display name<input name="display_name" required maxLength={100} defaultValue={profile.display_name} /></label>
			<label>Locale<select name="locale" defaultValue={profile.locale || "en"}>
				{options(["en", "en-GB", "en-US", "uk", "de", "fr", "es", profile.locale].filter(Boolean))}
			</select></label>
			<label>Time zone<select name="timezone" defaultValue={profile.timezone || "UTC"}>
				{options(["UTC", profile.timezone, ...zones].filter(Boolean))}
			</select></label>
			<button disabled={state === "Saving…"}>Save changes</button>
		</form>
		<p role="status">{state}</p>
	</section>;
}

