import { useState } from "react";
import type { Details } from "../../../shared/gifts";
import { useAuth } from "../../../shared/auth/context";

type Props = { gift?: Details; busy: boolean; submit: (details: Details) => void };

export function GiftForm({ gift, busy, submit }: Props) {
	const { account } = useAuth();
	const [fields, set] = useState<Details>(gift ? {
		title: gift.title, recipient_name: gift.recipient_name, sender_name: gift.sender_name,
		mode: gift.mode, theme: gift.theme, is_collective: gift.is_collective,
	} : {
		title: "", recipient_name: "", sender_name: account!.profile.display_name,
		mode: "pick-one", theme: "romantic", is_collective: false,
	});
	return <form className="gift-form" onSubmit={event => {
		event.preventDefault();
		submit({ ...fields, title: fields.title.trim(), recipient_name: fields.recipient_name.trim(), sender_name: fields.sender_name.trim() });
	}}>
		<label>Gift title<input name="title" value={fields.title} onChange={e => set({...fields, title:e.target.value})}
			required pattern={".*\\S.*"} maxLength={200} placeholder="A birthday surprise" /></label>
		<label>Recipient<input name="recipient_name" value={fields.recipient_name} maxLength={100}
			onChange={e => set({...fields, recipient_name:e.target.value})} placeholder="Who is it for?" /></label>
		<label>From<input name="sender_name" value={fields.sender_name} maxLength={100}
			onChange={e => set({...fields, sender_name:e.target.value})} /></label>
		<label>Mode<select name="mode" value={fields.mode} onChange={e => set({...fields, mode:e.target.value as Details["mode"]})}>
			<option value="pick-one">Pick one</option><option value="open-all">Open all</option>
		</select></label>
		<label>Theme<select name="theme" value={fields.theme} onChange={e => set({...fields, theme:e.target.value as Details["theme"]})}>
			<option value="romantic">Romantic</option><option value="celebration">Celebration</option><option value="school">School</option>
		</select></label>
		<label>Packaging<select name="packaging"><option value="envelope">Envelope</option></select></label>
		<label className="gift-form__check"><input type="checkbox" checked={fields.is_collective}
			onChange={e => set({...fields, is_collective:e.target.checked})} />Group gift</label>
		<button disabled={busy}>{busy ? "Saving…" : gift ? "Save changes" : "Create draft"}</button>
	</form>;
}
