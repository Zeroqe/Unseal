import { useCallback, useEffect, useRef, useState } from "react";
import { readDeckMedia, changeAlt } from "../../shared/media";
import { PhotoField } from "../features/gifts/PhotoField";
import { getGift, updateGift, type Gift } from "../../shared/gifts";
import { cardLabel, createCard, deleteCard, duplicateCard, listCardsWithLinks, updateCard, reorderCards,
	createCardLink, updateCardLink, deleteCardLink, type Card, type CardLink } from "../../shared/cards";
import { externalUrl } from "../../shared/validation/links";
import { useGifts } from "../features/gifts/useGifts";
import { useAutosave } from "../features/gifts/useAutosave";
import { CollectionLink } from "../features/gifts/CollectionLink";
import { CopyFields } from "../features/gifts/CopyFields";
import { LinkFields } from "../features/gifts/LinkFields";
import { Feedback } from "../components/Feedback";
import { giftPath } from "../router";
import { Preview } from "../features/gifts/Preview";
import { Seal } from "../features/gifts/Publication";

export function BuilderPage({ id }: { id: string }) {
	const { data, error, reload } = useGifts(useCallback(async () => {
		const [gift, cards] = await Promise.all([getGift(id), listCardsWithLinks(id)]);
		return { gift, cards };
	}, [id]));
	if (!data) return <Feedback error={error} reload={reload} />;
	if (!["draft", "collecting"].includes(data.gift.status)) return <section className="panel"><h1>This gift is sealed</h1><p>The published gift is read-only.</p><p><a href={giftPath(id)}>Back to gift details →</a></p></section>;
	return <Builder initial={data} reload={reload} />;
}

const compactCards = matchMedia("(width < 740px)");

function CardNavigator({ cards, index, select }: { cards: Card[]; index: number; select: (id: string) => void }) {
	const [compact, setCompact] = useState(compactCards.matches);
	const picker = useRef<HTMLDialogElement>(null);
	const list = useRef<HTMLDivElement>(null);
	const current = cards[index];

	useEffect(() => {
		const resize = () => setCompact(compactCards.matches);
		compactCards.addEventListener("change", resize);
		return () => compactCards.removeEventListener("change", resize);
	}, []);

	useEffect(() => {
		const box = list.current;
		const active = box?.querySelector<HTMLButtonElement>('[aria-pressed="true"]');
		if (!box || !active || compact) return;
		const reveal = () => {
			const top = active.offsetTop;
			if (top < box.scrollTop) box.scrollTop = top;
			else if (top + active.offsetHeight > box.scrollTop + box.clientHeight)
				box.scrollTop = top + active.offsetHeight - box.clientHeight;
		};
		const observer = new ResizeObserver(reveal);
		observer.observe(box);
		reveal();
		return () => observer.disconnect();
	}, [compact, index, current?.id]);

	const choices = <div className="card-nav__list" ref={list}>
		{cards.map((item, i) => <button key={item.id} className="choice" aria-pressed={i === index}
			onClick={() => { picker.current?.close(); select(item.id); }}>
			<small>{String(i + 1).padStart(2,"0")}</small>
			<span>{cardLabel(item)}</span>
			{!item.is_visible && <small>Hidden</small>}
		</button>)}
	</div>;
	if (!compact || !current) return <><h2>Cards</h2>{choices}</>;

	return <>
		<button className="card-nav__toggle" aria-haspopup="dialog" onClick={() => {
			picker.current?.showModal();
			list.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
		}}>
			Card {String(index + 1).padStart(2,"0")} of {cards.length}{!current.is_visible && " (hidden)"}
			<span> · {cardLabel(current)}</span>
		</button>
		<div className="card-nav__steps">
			<button disabled={index === 0} onClick={() => select(cards[index - 1].id)}>← Previous</button>
			<button disabled={index === cards.length - 1} onClick={() => select(cards[index + 1].id)}>Next →</button>
		</div>
		<dialog ref={picker} className="card-nav__picker paper" aria-label="Choose a card">
			<header><h2>Cards</h2><button onClick={() => picker.current?.close()}>Close</button></header>
			{choices}
		</dialog>
	</>;
}

function Builder({ initial, reload }: { initial: { gift: Gift; cards: Card[] }; reload: () => void }) {
	const [gift, setGift] = useState(initial.gift);
	const version = useRef(gift.version);
	const [cards, setCards] = useState(initial.cards);
	const [selected, select] = useState(()=>initial.cards.find(c=>c.id===new URLSearchParams(location.search).get("card"))?.id ?? initial.cards[0]?.id);
	const full=gift.is_collective && cards.length>=60;
	const [details, setDetails] = useState(false);
	const [preview, setPreview] = useState(false);
	const closePreview = useCallback(() => setPreview(false), []);
	const [busy, setBusy] = useState(false);
	const [uploading, setUploading] = useState(false);
	const [refreshKey, refreshPhotos] = useState(0);
	const ids = cards.map(c => c.media_id).filter(Boolean).join(",");
	useEffect(() => {
		if (!ids) return;
		let cancelled = false;
		function refresh() {
			readDeckMedia(gift.id).then(photos=>{
				if (cancelled) return;
				const byId=new Map(photos.map(photo=>[photo.mediaId,photo]));
				setCards(current=>current.map(c=>{
					const photo=c.media_id && byId.get(c.media_id);
					return photo ? {...c,photo:{...photo,altText:c.photo?.altText ?? photo.altText}} : c;
				}));
			}).catch(()=>{ /* Keep the last preview and offer Reload photo. */ });
		}
		refresh();
		const timer = window.setInterval(refresh, 12 * 60 * 1000);
		return () => { cancelled = true; clearInterval(timer); };
	}, [gift.id, ids, refreshKey]);
	const dialog = useRef<HTMLDialogElement>(null);
	const linkIds = useRef(new Map<string, string>());
	const index = cards.findIndex(c => c.id === selected);
	const card = cards[index];
	const invalid = cards.some(c => c.links.some(l => !externalUrl(l.url) || !l.label.trim()));
	const { enqueue, flush, failed, status } = useAutosave(uploading || invalid || !gift.title.trim());
	const conflict = status.includes("another tab");
	const nextPosition = (items: {position:number}[]) => Math.max(-1, ...items.map(c => c.position)) + 1;

	function changeGift(patch: Partial<Gift>) {
		const next = {...gift, ...patch};
		setGift(next);
		enqueue("gift", async () => {
			const { title, recipient_name, sender_name, theme, mode, shuffle, effects, content } = next;
			if (!title.trim()) return;
			const result = await updateGift({...gift, version:version.current},
				{ title, recipient_name, sender_name, theme, mode, shuffle, effects, content });
			version.current = result.version;
		});
	}

	function edit(patch: Partial<Card>, persist = true) {
		const next = {...card, ...patch};
		setCards(cards.map(c => c === card ? next : c));
		if (persist) enqueue(card.id, async () => {
			const { title, body, author_name, is_visible } = next;
			await updateCard(next.id, {title, body, author_name, is_visible});
		});
	}

	function saveLink(link: CardLink, remove = false) {
		edit({links: remove ? card.links.filter(l => l.id !== link.id)
			: card.links.map(l => l.id === link.id ? link : l)}, false);
		enqueue(link.id, async () => {
			const id = linkIds.current.get(link.id) ?? (link.id.startsWith("new:") ? null : link.id);
			if (remove) {
				if (id) await deleteCardLink(id);
			} else if (externalUrl(link.url) && link.label.trim()) {
				if (id) await updateCardLink(id, link);
				else linkIds.current.set(link.id, (await createCardLink(card.id, link)).id);
			}
		});
	}

	function mutate(task: () => Promise<void>) {
		setBusy(true);
		enqueue("structure", async () => {
			await task();
			setBusy(false);
		}, true);
	}

	function add(copy = false) {
		mutate(async () => {
			const position = nextPosition(cards);
			const item = copy ? await duplicateCard(card, position) : await createCard(gift.id, position);
			setCards([...cards, item]);
			select(item.id);
		});
	}

	function move(by: number) {
		const ordered = cards.slice();
		ordered.splice(index, 1);
		ordered.splice(index + by, 0, card);
		mutate(async () => {
			await reorderCards(gift.id, ordered.map(c => c.id));
			setCards(ordered.map((c, position) => ({...c, position})));
		});
	}

	function removeCard() {
		dialog.current?.close();
		mutate(async () => {
			await deleteCard(card.id);
			const remaining = cards.filter(c => c.id !== card.id);
			setCards(remaining);
			select(remaining[Math.min(index, remaining.length - 1)]?.id);
		});
	}

	return <section className="builder">
		<a className="back" href={giftPath(gift.id)}>← Back to gift</a>
		<header className="builder__head">
			<h1>{gift.title || "Untitled gift"}</h1>
			<span role="status">{failed ? status : !gift.title.trim() ? "Enter a gift title" : invalid ? "Unsaved changes · Check links" : status}</span>
			{failed && <button onClick={conflict ? reload : flush}>{conflict ? "Refresh" : "Retry"}</button>}
			<button aria-expanded={preview} onClick={() => setPreview(!preview)}>{preview ? "Hide preview" : "Preview"}</button>
			{gift.status === "draft" && <Seal gift={gift} cards={cards} flush={flush} version={() => version.current}
				disabled={uploading || busy || failed || status === "Saving…"} />}
		</header>
		<div className="gifts__tabs">
			<button disabled={uploading || gift.status !== "draft"} aria-pressed={details} onClick={() => setDetails(true)}>Details &amp; Copy</button>
			<button aria-pressed={!details} onClick={() => setDetails(false)}>Cards <span>{cards.length}</span></button>
		</div>
		<div className={preview ? "split" : undefined}>
		<fieldset disabled={uploading || busy || conflict}>
			{details ? <CopyFields gift={gift} change={changeGift} /> :
			<div className="workspace">
				<aside className="paper card-nav">
					<CardNavigator cards={cards} index={index} select={select} />
					<button className="action" disabled={failed || full} onClick={() => add()}>{full?"Deck full · 60 cards":"+ Add card"}</button>
				</aside>
				{!card ? <div className="paper"><h2>Start with a note</h2><p>Add your first card to write a surprise.</p></div> :
				<div className="paper fields">
					<header className="fields__wide">
						<h2>Card {String(index + 1).padStart(2,"0")}</h2>
						{card.source==="collaborator" && <small>From collaborator{card.author_name && " · "+card.author_name}</small>}
					</header>
					<div className="tools">
						<div className="tools__order" role="group" aria-label="Card order">
							<button disabled={!index || failed} onClick={() => move(-1)}>↑ Move up</button>
							<button disabled={index === cards.length - 1 || failed} onClick={() => move(1)}>↓ Move down</button>
						</div>
						<button disabled={invalid || failed || full} onClick={() => add(true)}>Duplicate</button>
						<button onClick={() => edit({is_visible:!card.is_visible})}>{card.is_visible ? "Hide" : "Show"}</button>
						<button className="tools__delete" disabled={failed} onClick={() => dialog.current?.showModal()}>Delete</button>
					</div>
					<label>Title <small>{card.title.length} / 120</small>
						<input value={card.title} maxLength={120} onChange={e => edit({title:e.target.value})} /></label>
					<label>Author (optional)<input value={card.author_name ?? ""} onChange={e => edit({author_name:e.target.value || null})} /></label>
					<label className="fields__wide">Message <small>{card.body.length} / 2000</small>
						<textarea rows={5} value={card.body} maxLength={2000} onChange={e => edit({body:e.target.value})} /></label>
					<PhotoField key={card.id} card={card} busy={setUploading}
						disabled={uploading || busy || failed || status !== "All changes saved"}
						refresh={() => refreshPhotos(n => n+1)}
						change={photo => edit({photo:photo ?? undefined,media_id:photo?.mediaId ?? null,type:photo ? "photo" : "text"},false)}
						editAlt={altText => {
							if (!card.photo) return;
							const photo = {...card.photo,altText};
							edit({photo},false);
							enqueue("alt:"+card.id,async () => { await changeAlt(gift.id,card.id,photo.mediaId,altText); });
						}} />
					<h2>External links</h2>
					{card.links.map(link => <LinkFields key={link.id} link={link} change={patch => saveLink({...link,...patch})} remove={() => saveLink(link,true)} />)}
					<button onClick={() => edit({links:[...card.links, { id:"new:" + crypto.randomUUID(), card_id:card.id,
						kind:"custom", label:"", url:"", position:nextPosition(card.links) }]}, false)}>+ Add link</button>
				</div>}
			</div>}
		</fieldset>
		{preview && <Preview gift={gift} cards={cards} selected={selected} close={closePreview} />}
		</div>
		{details && gift.is_collective && !gift.archived_at && <CollectionLink key={gift.id} id={gift.id} />}
		<dialog ref={dialog} className="confirm" aria-labelledby="remove-title">
			<h2 id="remove-title">Delete this card?</h2>
			<p>{card?.source==="collaborator"?"The original note will return to Pending. Card edits and links will be lost.":"The message and its links will be removed permanently."}</p>
			<footer><button onClick={() => dialog.current?.close()}>Cancel</button>
				<button className="action" onClick={removeCard}>Delete card</button></footer>
		</dialog>
	</section>;
}
