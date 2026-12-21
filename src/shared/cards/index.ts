import { getNeonClient } from "../neon/client";
import { externalUrl } from "../validation/links";
import { uploadPhoto, type Photo } from "../media";

export const kinds = ["custom", "video", "music", "map", "wishlist", "certificate"] as const;
export type LinkFields = { kind: typeof kinds[number]; label: string; url: string; position: number };
export type CardLink = LinkFields & { id: string; card_id: string };
export type CardFields = { title: string; body: string; author_name: string | null; is_visible: boolean };
export type Card = CardFields & {
	source: "owner" | "collaborator";
	media_id: string | null; photo?: Photo;
	id: string; gift_id: string; position: number; type: "text" | "photo"; links: CardLink[];
};
export function cardLabel(card: Pick<Card,"title"|"author_name">) {
	const author=card.author_name?.trim();
	return card.title.trim() || (author ? "Note from "+author : "Untitled note");
}

const cards = () => getNeonClient().from("cards");
const links = () => getNeonClient().from("card_links");

export async function listCardsWithLinks(giftId: string): Promise<Card[]> {
	const { data, error } = await cards().select("*,links:card_links(*)").eq("gift_id", giftId)
		.order("position").order("created_at");
	if (error) throw error;
	return (data as Card[]).map(c => ({ ...c, links: c.links.sort((a,b) => a.position - b.position) }));
}

export async function createCard(giftId: string, position: number, source?: Card): Promise<Card> {
	const fields = source ? { title: source.title, body: source.body,
		is_visible: source.is_visible, author_name: source.author_name } : {};
	const { data, error } = await cards().insert({ gift_id: giftId, position, ...fields }).select("*").single();
	if (error || !data) throw error;
	return { ...data, links: [] } as Card;
}

export async function updateCard(id: string, patch: Partial<CardFields>) {
	const { error } = await cards().update(patch).eq("id", id).select("id").single();
	if (error) throw error;
}

export async function deleteCard(id: string) {
	const { error } = await cards().delete().eq("id", id).select("id").single();
	if (error) throw error;
}

export async function duplicateCard(source: Card, position: number) {
	const fields = source.links.map(linkFields);
	const copy = await createCard(source.gift_id, position, source);
	try {
		if (fields.length) {
			const { error, data } = await links().insert(fields.map(link => ({
				card_id: copy.id, ...link,
			}))).select("*");
			if (error) throw error;
			copy.links = data as CardLink[];
		}
		if (source.media_id) {
			copy.photo = await uploadPhoto(source.gift_id, copy.id, {copyFrom:source.media_id});
			copy.media_id = copy.photo.mediaId;
			copy.type = "photo";
		}
		return copy;
	} catch (error) {
		await deleteCard(copy.id);
		throw error;
	}
}

export async function reorderCards(giftId: string, ids: string[]) {
	const { error } = await getNeonClient().rpc("reorder_gift_cards", { p_gift_id: giftId, p_card_ids: ids });
	if (error) throw error;
}

function linkFields({ kind, label, url, position }: LinkFields) {
	if (!externalUrl(url) || !label.trim()) throw new Error("Invalid link");
	return { kind, label, url, position };
}

export async function createCardLink(cardId: string, fields: LinkFields) {
	const { data, error } = await links().insert({ card_id: cardId, ...linkFields(fields) }).select("*").single();
	if (error || !data) throw error;
	return data as CardLink;
}

export async function updateCardLink(id: string, fields: LinkFields) {
	const { error } = await links().update(linkFields(fields)).eq("id", id).select("id").single();
	if (error) throw error;
}

export async function deleteCardLink(id: string) {
	const { error } = await links().delete().eq("id", id).select("id").single();
	if (error) throw error;
}
