import { useState } from "react";
import { createGift, type Details } from "../../shared/gifts";
import { useAuth } from "../../shared/auth/context";
import { GiftForm } from "../features/gifts/GiftForm";
import { giftPath } from "../router";

export function NewGiftPage() {
	const { account } = useAuth();
	const [busy, setBusy] = useState(false);
	const [failed, setFailed] = useState(false);
	async function create(values: Details) {
		if (busy) return;
		setBusy(true);
		setFailed(false);
		try {
			const gift = await createGift(values, account!.profile.locale);
			location.replace(giftPath(gift.id));
		} catch {
			setBusy(false);
			setFailed(true);
		}
	}
	return <section className="panel editor">
		<h1>New gift</h1>
		<GiftForm busy={busy} submit={create} />
		{failed && <p role="alert">Couldn’t create the draft. Check your connection and try again.</p>}
	</section>;
}
