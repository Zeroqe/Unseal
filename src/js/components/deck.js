import { createCard } from "./card.js";

export function buildDeck(root, gift, order, onSelect, signal) {
	const deck = root.querySelector(".deck");
	const cards = order.map((id, index) => {
		const card = createCard(gift, index, order.length);
		card.addEventListener("click", () => onSelect(id, card), { signal });
		const slot = document.createElement('div');
		slot.className = 'deck__slot';
		slot.append(card);
		deck.append(slot);
		return card;
	});
	const stack = root.querySelector(".envelope__stack");
	for (let i = 0; i < order.length; i++) {
		stack.append(cards[i].querySelector(".card__back").cloneNode(true));
	}
	return cards;
}
