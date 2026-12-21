import { Moderation, queuePath, usePending } from "../features/gifts/Moderation";
import { CollectionLink } from "../features/gifts/CollectionLink";
import { useCallback, useState } from "react";
import { getGift, updateGift } from "../../shared/gifts";
import { GiftSummary } from "../components/GiftSummary";
import { Feedback } from "../components/Feedback";
import { Actions } from "../features/gifts/Actions";
import { useGifts } from "../features/gifts/useGifts";
import { GiftForm } from "../features/gifts/GiftForm";
import { editPath } from "../router";
import { Share } from "../features/gifts/Publication";

export function GiftOverviewPage({ id }: { id: string }) {
	const pending=usePending();
	const { data, busy, error, run, reload } = useGifts(useCallback(() => getGift(id), [id]));
	const [saved, setSaved] = useState(false);
	if (!data || error) return <Feedback error={error} reload={reload} />;
	if (new URLSearchParams(location.search).has("submissions")) return <Moderation id={id} title={data.title}/>;
	return <section className="gifts">
		<a className="back" href="/app/">← My gifts</a>
		<div className="gifts__heading"><h1>Gift details</h1></div>
		<div className="overview">
			<article className="tile">
				<GiftSummary gift={data} />
				{(data.is_collective || id in pending) && <a className="pending" href={queuePath(id)}>Submissions ({pending[id] ?? 0}) →</a>}
				<Actions gift={data} busy={busy} run={task => { setSaved(false); run(task); }} overview />
				{["draft", "collecting"].includes(data.status) && <a className="overview__edit" href={editPath(id)}>Edit cards →</a>}
			</article>
			{["sealed","opened"].includes(data.status) && <Share gift={data} />}
			{data.status === "draft" && <div className="panel editor" onChange={() => setSaved(false)}>
				<GiftForm gift={data} busy={busy} submit={values => run(async () => {
					await updateGift(data, values);
					setSaved(true);
				})} />
				{saved && <p role="status">Saved</p>}
			</div>}
		</div>
		{data.is_collective && !data.archived_at && ["draft","collecting"].includes(data.status) && <CollectionLink key={id} id={id} />}
	</section>;
}
