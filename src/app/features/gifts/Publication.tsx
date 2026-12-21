import { pendingCount, queuePath } from "./Moderation";
import { useCallback, useRef, useState } from "react";
import { getNeonClient } from "../../../shared/neon/client";
import { giftPath } from "../../router";
import { useGifts } from "./useGifts";
import { Feedback } from "../../components/Feedback";
import type { Gift } from "../../../shared/gifts";
import type { Card } from "../../../shared/cards";
import { externalUrl } from "../../../shared/validation/links";

async function command(id: string, action: "publish" | "revoke", version?: number) {
	const session = await getNeonClient().auth.getSession();
	const token = session.data?.session.token;
	if (!token) throw new Error("Sign in again.");
	const response = await fetch("/api/v1/gifts/" + id + "/" + action, {
		method: "POST", headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
		body: JSON.stringify({ version }), signal: AbortSignal.timeout(25000),
	});
	const data = await response.json().catch(() => null);
	if (!response.ok || !data?.status) throw new Error(data?.error || "Couldn’t confirm the change. Refresh gift details.");
}

export function Seal({ gift, cards, flush, version, disabled }: {
	gift: Gift; cards: Card[]; flush: () => Promise<boolean>; version: () => number; disabled: boolean;
}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const [pending,setPending]=useState(0);
	async function prepare() {
		setError("");
		if (!gift.title.trim()) return setError("Enter a gift title.");
		const visible = cards.filter(c => c.is_visible);
		if (!visible.length) return setError("Add at least one visible card.");
		if (visible.some(c => !c.title.trim() && !c.body.trim() && !c.media_id)) return setError("Every visible card needs a title, message or photo.");
		if (cards.some(c => c.links.some(l => !externalUrl(l.url) || !l.label.trim()))) return setError("Check your link labels and HTTPS addresses.");
		setBusy(true);
		try {
			if (await flush()) {
				setPending(await pendingCount(gift.id));
				dialog.current?.showModal();
			}
		} catch { setError("Couldn’t check pending submissions. Please try again."); }
		setBusy(false);
	}
	async function publish() {
		setBusy(true);
		try {
			await command(gift.id, "publish", version());
			location.replace(giftPath(gift.id));
		} catch (e) {
			setError(e instanceof Error ? e.message : "Couldn’t seal this gift.");
			dialog.current?.close();
			setBusy(false);
		}
	}
	return <>
		<button className="action" disabled={disabled || busy} onClick={prepare}>Seal &amp; Send</button>
		{error && <p role="alert">{error}</p>}
		<dialog ref={dialog} className="confirm" aria-labelledby="seal-title" onCancel={e => { if (busy) e.preventDefault(); }}>
			<h2 id="seal-title">Seal this gift?</h2>
			{gift.mode==="open-all" && <p>Recipients will be able to break the seal and read every visible card.</p>}
			{pending>0 && <p className="pending">{pending} pending {pending===1?"submission":"submissions"} won’t be included unless you review {pending===1?"it":"them"} first. <a href={queuePath(gift.id)}>Review submissions →</a></p>}
			<p>Once sealed, this gift is read-only. You’ll get a private link to share with your recipient.</p>
			{gift.mode === "pick-one" && <p>The first choice is saved on the server for everyone using the link. Use Preview to try different cards.</p>}
			<footer><button disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
				<button className="action" disabled={busy} onClick={publish}>{busy ? "Sealing…" : "Seal & Send"}</button></footer>
		</dialog>
	</>;
}

type Publication = {
	slug: string; status: "active" | "revoked"; published_at: string;
	stats: { envelope_opened_at: string | null; last_opened_at: string | null; open_count: number };
};
const date = (value: string | null) => value ? new Date(value).toLocaleString("en-GB", {dateStyle:"medium",timeStyle:"short"}) : "—";

export function Share({ gift }: { gift: Gift }) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [copied, setCopied] = useState("");
	const { data, busy, error, reload, run } = useGifts(useCallback(async () => {
		const response = await getNeonClient().from("gift_publications")
			.select("slug,status,published_at,stats:gift_opens(envelope_opened_at,last_opened_at,open_count)")
			.eq("gift_id",gift.id).order("published_at",{ascending:false}).limit(1).single();
		if (response.error || !response.data) throw response.error;
		const row = response.data;
		return {...row, stats:Array.isArray(row.stats) ? row.stats[0] : row.stats} as Publication;
	},[gift.id]));
	if (!data || error) return <Feedback error={error} reload={reload} />;
	const url = location.origin + "/g/" + data.slug;
	const active = data.status === "active";
	return <section className="paper share">
		<h2>Share link</h2>
		<p>{active ? "Active" : "Revoked"} · Published {date(data.published_at)}</p>
		{active && <>
			<input aria-label="Gift link" readOnly value={url} onFocus={e => e.target.select()} />
			<div className="share__actions">
				<button className="action" onClick={async () => {
					try { await navigator.clipboard.writeText(url); setCopied("Copied"); }
					catch { setCopied("Select the link and copy it manually."); }
				}}>Copy link</button>
				<a href={url} target="_blank" rel="noopener noreferrer">Open link ↗</a>
				<span role="status">{copied}</span>
			</div>
			{gift.mode === "pick-one" && <p>Leave the seal intact for your recipient. Anyone with the link can make the one final choice.</p>}
		</>}
		<dl>
			<dt>Envelope</dt><dd>{data.stats.envelope_opened_at ? "Opened" : "Not opened yet"}</dd>
			<dt>Last visited</dt><dd>{date(data.stats.last_opened_at)}</dd>
			<dt>Open count</dt><dd>{data.stats.open_count}</dd>
		</dl>
		<small>Visits include page reloads. The envelope opens only when someone breaks the seal.</small>
		<div className="share__actions share__actions--stats">
			<button className="link" onClick={reload}>Refresh stats</button>
			{active && <button className="link" disabled={busy} onClick={() => dialog.current?.showModal()}>Revoke link</button>}
		</div>
		<dialog className="confirm" ref={dialog} aria-labelledby="revoke-title">
			<h2 id="revoke-title">Revoke this link?</h2>
			<p>Everyone will lose access through this link. The gift will remain read-only.</p>
			<footer><button className="link" onClick={() => dialog.current?.close()}>Cancel</button>
				<button className="action" onClick={() => { dialog.current?.close(); run(() => command(gift.id, "revoke")); }}>Revoke link</button></footer>
		</dialog>
	</section>;
}
