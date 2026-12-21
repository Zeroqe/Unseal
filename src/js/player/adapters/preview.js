import { createSession } from "../../core/state.js";

export function previewAdapter(gift, selectedCardId, sound, onSound) {
	const session = createSession(gift, selectedCardId ? {
		version: 1, giftId: gift.id, stage: "COMPLETED", selectedCardId,
	} : null);
	return {
		...session,
		soundEnabled: () => sound,
		saveSound(value) { sound = value; onSound(value); },
		reset: () => previewAdapter(gift, null, sound, onSound),
	};
}
