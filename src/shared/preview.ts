import { sceneDefaults } from "./scene";
import type { Gift } from "./gifts";
import type { Card } from "./cards";
import { externalUrl } from "./validation/links";
import defaults from "../data/gift.json";

export function previewModel(gift: Gift, cards: Card[]) {
	const content = { ...sceneDefaults(gift) };
	const effects = { ...defaults.effects };
	for (const key of Object.keys(content) as Array<keyof typeof content>) {
		if (typeof gift.content[key] === "string") content[key] = gift.content[key];
	}
	for (const key of Object.keys(effects) as Array<keyof typeof effects>) {
		if (typeof gift.effects[key] === "boolean") effects[key] = gift.effects[key];
	}
	return {
		id: gift.id, sender: { name: gift.sender_name }, content, effects,
		theme: gift.theme, interaction: { mode: gift.mode, shuffle: gift.shuffle, persistProgress: false },
		cards: cards.filter(c => c.is_visible === true).map(c => ({
			id: c.id, title: c.title, text: c.body, author_name: c.author_name, source:c.source,
			photo: c.photo,
			links: c.links.filter(l => externalUrl(l.url) && l.label.trim())
				.map(({ kind, label, url }) => ({ kind, label, url })),
		})),
	};
}

export function validPreview(value: ReturnType<typeof previewModel>) {
	return value && ["romantic","school","celebration"].includes(value.theme)
		&& typeof value.sender?.name === "string" && typeof value.interaction?.shuffle === "boolean"
		&& Object.keys(defaults.content).every(k => typeof value.content?.[k as keyof typeof defaults.content] === "string")
		&& Object.keys(defaults.effects).every(k => typeof value.effects?.[k as keyof typeof defaults.effects] === "boolean")
		&& Array.isArray(value.cards) && value.cards.every(c => typeof c?.id === "string"
			&& (!c.photo || (typeof c.photo.previewUrl === "string" && externalUrl(c.photo.previewUrl)
				&& typeof c.photo.altText === "string" && Number.isInteger(c.photo.width) && Number.isInteger(c.photo.height)))
			&& typeof c.title === "string" && typeof c.text === "string"
			&& (c.author_name == null || typeof c.author_name === "string")
			&& Array.isArray(c.links) && c.links.every(l => typeof l?.label === "string"
				&& typeof l.url === "string" && externalUrl(l.url)));
}
