import { renderResult } from "../components/card.js";
import { measureCard, reveal } from "../animations/card.js";
import { playEntrance } from "../animations/entrance.js";
import { animateOpening } from "../animations/envelope.js";
import { bindEnvelope } from "../components/envelope.js";
import { buildDeck } from "../components/deck.js";
import { createSound } from "../effects/sound.js";
import { vibrate } from "../effects/haptics.js";
import { celebrate } from "../effects/confetti.js";
import { reducedMotion } from "../utils/motion.js";

// The host owns the static markup. A mount owns its descendants until destroy().
export function mountGiftPlayer(root, adapter, options = {}) {
	const template = root.cloneNode(true);
	const controller = new AbortController();
	const gift = adapter.loadGift();
	const letter = root.querySelector("[data-letter]");
	const selection = root.querySelector(".selection");
	const status = root.querySelector(".announcement");
	const sound = createSound(root.querySelector("[data-sound]"), gift,
		adapter.soundEnabled(), adapter.saveSound, controller.signal);
	const effects = {
		...sound, signal: controller.signal,
		vibrate: ms => vibrate(gift, ms),
		celebrate: () => celebrate(gift, controller.signal),
	};
	let stopEntrance;
	let destroyed = false;
	const restored = adapter.getResult();
	const group = gift.interaction?.mode === "open-all" && options.createAlbum;
	let album;
	const build = () => buildDeck(root, gift, adapter.getDeck(), selectCard, controller.signal);
	let cards = restored || group ? [] : build();

	function update(model) {
		Object.assign(gift, model);
		root.ownerDocument.documentElement.dataset.theme = gift.theme;
		for (const [section, keys] of [[letter, ["title","subtitle","openHint"]],
			[selection, ["selectionTitle","selectionHint","selectionWarning"]]]) {
			["title","subtitle","hint"].forEach((name, i) => {
				section.querySelector(".gift__" + name).textContent = gift.content[keys[i]];
			});
		}
		letter.querySelector(".seal").title = gift.content.openLabel;
		if (group) {
			group.count(letter,gift.cardCount ?? gift.cards.length);
			album?.update(gift.cards);
			return;
		}
		const scene = root.querySelector(".result");
		if (scene && adapter.getProgress() === "COMPLETED") {
			scene.remove();
			renderResult(root, gift, adapter.getResult()).classList.add("result--shown");
		}
	}

	function present(scene, message) {
		if (adapter.getProgress() === "REVEALING") adapter.advance("REVEALED");
		scene.inert = false;
		status.textContent = message;
		if (!options.preview) scene.querySelector("article").focus({ preventScroll: true });
	}

	async function selectCard(id, card) {
		if (selection.inert) return;
		selection.inert = true;
		sound.unlockSound();
		try {
			if (!await adapter.pickCard(id) || destroyed) return;
		} catch (error) {
			options.onError?.(error);
			return;
		}
		const first = measureCard(card);
		card.style.visibility = "hidden";
		status.textContent = gift.aria.revealing;
		effects.vibrate(9);
		const scene = renderResult(root, gift, adapter.getResult());
		scene.inert = true;
		reveal(scene, selection, first, () => present(scene, gift.aria.revealed), () => {
			adapter.advance("COMPLETED");
			options.onResult?.(scene);
			if (options.preview) update(gift);
		}, effects);
	}

	function ready() {
		letter.hidden = true;
		selection.hidden = false;
		selection.inert = false;
		status.textContent = gift.aria.cardsReady;
		if (!options.preview) cards[0].focus({ preventScroll: true });
	}

	function read() {
		letter.hidden=true;
		selection.hidden=true;
		album=options.createAlbum(root, gift, adapter.notes?.() ?? gift.cards, restored?.id,
			adapter.refreshMedia, effects, options);
	}
	update(gift);
	if (group && (restored || adapter.getProgress()!=="SEALED")) {
		read();
	} else if (restored) {
		letter.hidden = true;
		const scene = renderResult(root, gift, restored);
		scene.classList.add("result--shown");
		for (const part of scene.querySelectorAll(".card__face, .result__caption")) {
			part.animate([{ opacity: 0 }, { opacity: 1 }], reducedMotion.matches ? 120 : 400);
		}
		present(scene, gift.aria.savedCard);
		if (adapter.getProgress() === "REVEALED") adapter.advance("COMPLETED");
	} else if (adapter.getProgress() === "SELECTING") {
		ready();
		selection.animate([{ opacity: 0 }, { opacity: 1 }], reducedMotion.matches ? 120 : 400);
	} else {
		stopEntrance = playEntrance(root);
		bindEnvelope(root, async () => {
			if (letter.inert) return;
			letter.inert = true;
			try {
				if (!await adapter.openEnvelope() || destroyed) return;
			} catch (error) {
				options.onError?.(error);
				return;
			}
			if (group) {
				stopEntrance();
				animateOpening(letter, selection, [], read, effects);
				return;
			}
			if (adapter.getResult()) return options.onRestore?.();
			if (!cards.length) cards = build();
			stopEntrance();
			selection.hidden = false;
			status.textContent = gift.aria.opening;
			animateOpening(letter, selection, cards, () => {
				if (adapter.advance("SELECTING")) ready();
			}, effects);
		}, effects);
	}

	return {
		update, setSound: sound.setSound,
		destroy() {
			if (destroyed) return;
			destroyed = true;
			controller.abort();
			stopEntrance?.();
			root.getAnimations({ subtree: true }).forEach(animation => animation.cancel());
			root.replaceChildren(...template.childNodes);
		},
	};
}
