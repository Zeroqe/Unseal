import { sceneDefaults } from "../src/shared/scene.ts";
import type { Client } from "@neondatabase/serverless";
import { externalUrl } from "../src/shared/validation/links.ts";
import defaults from "../src/data/gift.json" with { type: "json" };

export class Failure extends Error {
	status: number;
	constructor(status: number, message: string) {
		super(message);
		this.status = status;
	}
}

function randomId() {
	return Array.from(crypto.getRandomValues(new Uint8Array(24)), n => n.toString(16).padStart(2, "0")).join("");
}

type Link = { label: string; kind: string; url: string };
type Card = { id: string; title: string; body: string; links: Link[]; type: string; photo?: import("./media").Photo };
type Slot = { slot: string; id: string };

function deck(cards: Card[], shuffle: boolean) {
	const entries = cards.map(({ id }) => ({ id, slot: randomId() }));
	if (shuffle) for (let n = entries.length; n > 1; n--) {
		const limit = 2 ** 32 - (2 ** 32 % n);
		let value: number;
		do { value = crypto.getRandomValues(new Uint32Array(1))[0]; } while (value >= limit);
		const i = value % n;
		[entries[n - 1], entries[i]] = [entries[i], entries[n - 1]];
	}
	return entries;
}

// Copy only the scene keys. Arbitrary draft JSON must never enter a public response.
function sceneFields(base: Record<string, unknown>, input: Record<string, unknown>) {
	return Object.fromEntries(Object.entries(base).map(([k, v]) => [k, typeof input[k] === typeof v ? input[k] : v]));
}

export async function manage(db: Client, owner: string, id: string, action: string, version?: number) {
	const { rows: [gift] } = await db.query(
		`select owner_id,status,version,recipient_name,sender_name,locale,theme,packaging,packaging_variant,mode,shuffle,content,effects,is_collective
		 from public.gifts where id=$1 for update`, [id]);
	if (!gift) throw new Failure(404, "Gift not found");
	if (gift.owner_id !== owner) throw new Failure(403, "Access denied.");
	if (action === "revoke") {
		const result = await db.query(`update public.gift_publications set status='revoked', revoked_at=now()
			where gift_id=$1 and status='active' returning status`, [id]);
		if (!result.rows.length) throw new Failure(409, "No active link.");
		return result.rows[0];
	}
	if (gift.status !== "draft" || (version !== undefined && gift.version !== version))
		throw new Failure(409, "This draft has changed. Refresh before sealing.");
	const { rows: cards } = await db.query<Card>(`
		select c.id,c.type,c.title,c.body,c.author_name,c.position,c.source,
			case when c.type='photo' and m.id is not null then jsonb_build_object(
				'mediaId',m.id,'objectKey',m.object_key,'width',m.width,'height',m.height,'altText',m.alt_text)
			end as photo,
			coalesce((select jsonb_agg(jsonb_build_object('kind',l.kind,'label',l.label,'url',l.url)
				order by l.position,l.created_at,l.id) from public.card_links l where l.card_id=c.id),'[]') as links
		from public.cards c left join public.media_assets m
			on m.id=c.media_id and m.gift_id=c.gift_id and m.status='ready'
		where c.gift_id=$1 and c.is_visible and c.status='approved' order by c.position,c.created_at,c.id`, [id]);
	const errors: string[] = [];
	if (!cards.length) errors.push("Add at least one visible card.");
	cards.forEach((card, i) => {
		if (card.type === "photo" && !card.photo) errors.push(`Card ${i+1} needs a ready photo.`);
		else if (!card.photo && !card.title.trim() && !card.body.trim()) errors.push(`Card ${i+1} needs a title or message.`);
		if (card.links.some(l => !l.label.trim() || !externalUrl(l.url))) errors.push(`Check the links on card ${i+1}.`);
	});
	if (errors.length) throw new Failure(400, errors.join(" "));
	const { owner_id, status, version: revision, content, effects, is_collective, ...metadata } = gift;
	const snapshot = { ...metadata, content: sceneFields(sceneDefaults(gift), content),
		effects: sceneFields(defaults.effects, effects), cards };
	const slug = randomId();
	const { rows: [pub] } = await db.query(`insert into public.gift_publications(gift_id,slug,snapshot)
		values ($1,$2,$3) returning id,published_at`, [id, slug, JSON.stringify(snapshot)]);
	await db.query("insert into public.gift_opens(publication_id) values ($1)", [pub.id]);
	await db.query("update public.gifts set status='sealed' where id=$1", [id]);
	return { slug, publishedAt: pub.published_at, status: "sealed" };
}

export async function visit(db: Client, slug: string, action: string, token?: string) {
	// Lock both rows for the entire transaction, including revoke vs. pick races.
	const { rows: [pub] } = await db.query(`select p.id,p.status,p.gift_id,p.snapshot,
		o.envelope_opened_at,o.deck_order,o.selected_card_id from public.gift_publications p
		join public.gift_opens o on o.publication_id=p.id where slug=$1 for update of p,o`, [slug]);
	if (!pub) throw new Failure(404, "Gift not found");
	if (pub.status === "revoked") throw new Failure(410, "This gift link has been revoked");
	const { cards, shuffle, locale, ...metadata } = pub.snapshot;
	const base = { ...metadata, cardCount: cards.length };
	let slots: Slot[] | null = pub.deck_order;
	const all = metadata.mode === "open-all";
	if (action==="media") {
		if (!all) throw new Failure(403,"Unavailable in this mode.");
		if (!slots || !pub.envelope_opened_at) throw new Failure(409,"Open the envelope first.");
		return {cards:cards.filter((c: Card)=>c.photo).map(({id,photo}:Card)=>({id,photo}))};
	}
	if (action === "view") {
		await db.query("update public.gift_opens set open_count=open_count+1,last_opened_at=now() where publication_id=$1", [pub.id]);
	}
	if (action === "open" && !pub.envelope_opened_at) {
		slots = deck(cards, shuffle);
		await db.query("update public.gift_opens set envelope_opened_at=now(),deck_order=$2 where publication_id=$1",
			[pub.id, JSON.stringify(slots)]);
		await db.query("update public.gifts set status='opened' where id=$1 and status='sealed'", [pub.gift_id]);
	}
	const byId = (id: string) => cards.find((card: Card) => card.id === id);
	let selected = pub.selected_card_id;
	if (action === "pick") {
		if (!slots || all) throw new Failure(409, "This gift is not awaiting a pick.");
		const choice = slots.find(entry => entry.slot === token);
		if (!choice) throw new Failure(400, "Invalid card slot.");
		const { rows } = await db.query(`update public.gift_opens set selected_card_id=$1, selected_at=now()
			where publication_id=$2 and selected_card_id is null returning selected_card_id`, [choice.id, pub.id]);
		selected = rows[0]?.selected_card_id ?? selected;
		return { state: "completed", resultCard: byId(selected) };
	}
	if (!slots) return { ...base, state: "sealed" };
	if (all) return { ...base, state: "opened", cards: slots.map(s => byId(s.id)) };
	if (selected) return { ...base, state: "completed", resultCard: byId(selected) };
	return { ...base, state: "picking", slots: slots.map(s => s.slot) };
}
