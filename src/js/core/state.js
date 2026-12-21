import { shuffle } from "../utils/shuffle.js";

const stages = ["SEALED", "OPENING", "SELECTING", "REVEALING", "REVEALED", "COMPLETED"];

// In-browser adapters only. A future remote adapter will issue opaque slots
// and resolve the selected content on the server, never via this helper.
export function createSession(gift, saved, persist = () => {}) {
	const ids = gift.cards.map(card => card.id);
	const valid = saved?.version === 1 && saved.giftId === gift.id;
	const hasOrder = valid && Array.isArray(saved.cardOrder) &&
		saved.cardOrder.length === ids.length && ids.every(id => saved.cardOrder.includes(id));

	const cardOrder = hasOrder ? saved.cardOrder : gift.interaction.shuffle ? shuffle(ids) : ids;
	const restoredId = valid && stages.indexOf(saved.stage) >= stages.indexOf("REVEALING") &&
		ids.includes(saved.selectedCardId) ? saved.selectedCardId : null;

	let stage = restoredId ? saved.stage : hasOrder && saved.stage === "SELECTING" ? "SELECTING" : "SEALED";
	let selectedCardId = restoredId;
	let selectedAt = restoredId ? saved.selectedAt : null;

	function currentStage() {
		return stage;
	}

	function advance(next, id) {
		if (!next || stages[stages.indexOf(stage) + 1] !== next) return false;
		if (next === "REVEALING") {
			if (!ids.includes(id)) return false;
			selectedCardId = id;
			selectedAt = new Date().toISOString();
		}
		stage = next;
		if (gift.interaction.persistProgress) {
			persist({
				version: 1, giftId: gift.id, cardOrder, selectedCardId, selectedAt,
				stage: stage === "OPENING" ? "SELECTING" : stage,
				openedCardIds: selectedCardId ? [selectedCardId] : [],
			});
		}
		return true;
	}

	return {
		loadGift: () => gift,
		getProgress: currentStage,
		openEnvelope: () => advance("OPENING"),
		getDeck: () => cardOrder,
		pickCard: id => advance("REVEALING", id),
		getResult: () => gift.cards.find(card => card.id === selectedCardId),
		advance,
	};
}
