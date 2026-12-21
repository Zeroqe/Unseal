import gift from "../../core/gift.js";
import { createSession } from "../../core/state.js";
import { restoreProgress, saveProgress, soundEnabled, saveSound } from "../../core/storage.js";

export function localAdapter() {
	return {
		...createSession(gift, restoreProgress(), saveProgress),
		soundEnabled, saveSound,
		reset() {
			saveProgress(null);
			return localAdapter();
		},
	};
}
