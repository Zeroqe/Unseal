import { queuePath, usePending } from "../features/gifts/Moderation";
import { useState } from "react";
import { listGifts } from "../../shared/gifts";
import { Actions } from "../features/gifts/Actions";
import { useGifts } from "../features/gifts/useGifts";
import { GiftSummary } from "../components/GiftSummary";
import { Feedback } from "../components/Feedback";

export function GiftsPage() {
	const pending=usePending();
	const { data, busy, run, error, reload } = useGifts(listGifts);
	const [tab, select] = useState("All");
	const active = data?.filter(g => !g.archived_at) ?? [];
	const groups = new Map([
		["All", active], ["Drafts", active.filter(g => g.status === "draft")],
		["Collecting", active.filter(g => g.status === "collecting")],
		["Sent", active.filter(g => ["sealed", "opened"].includes(g.status))],
		["Archived", data?.filter(g => g.archived_at) ?? []],
	]);
	const gifts = groups.get(tab)!;
	return <section className="gifts">
		<div className="gifts__heading">
			<h1>My gifts</h1>
			<a className="action" href="/app/gifts/new">+ Create gift</a>
		</div>
		{!data || error ? <Feedback error={error} reload={reload} /> : <>
			<div className="gifts__tabs">{Array.from(groups, ([name, items]) =>
				<button key={name} onClick={() => select(name)} aria-pressed={tab === name}>{name} <span>{items.length}</span></button>)}</div>
			{gifts.length ? <div className="gifts__grid">{gifts.map(gift =>
				<article key={gift.id} className="tile">
					<GiftSummary gift={gift} />
					{!!pending[gift.id] && <a className="pending" href={queuePath(gift.id)}>Pending · {pending[gift.id]}</a>}
					<Actions gift={gift} busy={busy} run={run} />
				</article>)}</div> :
				<div className="gifts__empty">
					<h2>{data.length ? "No gifts in this view" : "Your first gift starts here"}</h2>
					{!data.length && <><p>Start a draft and come back whenever you like.</p>
						<a className="action" href="/app/gifts/new">+ Create your first gift</a></>}
					<a href="/" target="_blank" rel="noopener noreferrer">Open the demo ↗</a>
				</div>}
		</>}
	</section>;
}
