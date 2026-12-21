import { getNeonClient } from "../neon/client";

export type Details = {
	title: string;
	recipient_name: string;
	sender_name: string;
	mode: "pick-one" | "open-all";
	theme: "romantic" | "celebration" | "school";
	is_collective: boolean;
};

type Draft = Details & {
	locale: string;
	packaging: string;
	packaging_variant: string;
	shuffle: boolean;
	content: Record<string, unknown>;
	settings: Record<string, unknown>;
	effects: Record<string, unknown>;
};

export type Gift = Draft & {
	id: string;
	status: "draft" | "collecting" | "sealed" | "opened";
	archived_at: string | null;
	version: number;
	updated_at: string;
};

const table = () => getNeonClient().from("gifts");

export class GiftError extends Error {}

export async function listGifts(): Promise<Gift[]> {
	const { data, error } = await table().select("*").order("updated_at", { ascending: false });
	if (error) throw error;
	return data as Gift[];
}

export async function getGift(id: string): Promise<Gift> {
	const { data, error } = await table().select("*").eq("id", id).maybeSingle();
	if (error) throw error;
	if (!data) throw new GiftError("This gift is no longer available.");
	return data as Gift;
}

async function insert(draft: Draft): Promise<Gift> {
	// Neon supplies id, owner_id, status=draft and version. Only pass granted columns.
	const { data, error } = await table().insert(draft).select("*").single();
	if (error || !data) throw error;
	return data as Gift;
}

export function createGift(details: Details, locale = "en") {
	return insert({
		...details, locale, packaging: "envelope", packaging_variant: "wax-seal",
		shuffle: true, settings: {}, content: {}, effects: { sound: true, haptics: true, confetti: true },
	});
}

export function duplicateGift(g: Gift) {
	return insert({
		title: Array.from(g.title).slice(0, 193).join("") + " (Copy)",
		recipient_name: g.recipient_name, sender_name: g.sender_name, mode: g.mode,
		theme: g.theme, is_collective: g.is_collective, locale: g.locale,
		packaging: g.packaging, packaging_variant: g.packaging_variant,
		shuffle: g.shuffle, settings: g.settings, content: g.content, effects: g.effects,
	});
}

async function change(g: Gift, values: Partial<Details> & { archived_at?: string | null } | null) {
	const query = values ? table().update(values) : table().delete();
	const { data, error } = await query.eq("id", g.id).eq("version", g.version).select("*");
	if (error) throw error;
	if (!data?.length) {
		await getGift(g.id);
		throw new GiftError("This gift was updated in another tab.");
	}
	return data[0] as Gift;
}

export const updateGift = (g: Gift, values: Partial<Details & Pick<Gift, "content" | "effects" | "shuffle">>) => change(g, values);
export const archiveGift = (g: Gift) => change(g, { archived_at: new Date().toISOString() });
export const restoreGift = (g: Gift) => change(g, { archived_at: null });
export const deleteGift = (g: Gift) => change(g, null);
