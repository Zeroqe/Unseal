import "../sass/style.scss";
import { mountGiftPlayer } from "./player/mount.js";
import { localAdapter } from "./player/adapters/local.js";

function mountDemo(adapter) {
	const { ui, interaction } = adapter.loadGift();
	const player = mountGiftPlayer(document.body, adapter, { onResult: offerReplay });
	const label = document.createElement("p");
	label.className = "demo-label";
	label.textContent = ui.demoLabel;
	document.querySelector("[data-letter] .gift__title").before(label);
	if (adapter.getResult()) offerReplay();

	function offerReplay() {
		if (!interaction.allowReplay) return;
		const replay = document.createElement("button");
		replay.type = "button";
		replay.textContent = ui.replayDemo;
		replay.addEventListener("click", () => {
			player.destroy();
			current = mountDemo(adapter.reset());
			document.querySelector(".seal").focus({ preventScroll: true });
			window.scrollTo(0, 0);
		}, { once: true });
		document.querySelector(".landing-action").append(replay);
	}
	return player;
}

let current = mountDemo(localAdapter());
if (import.meta.hot) import.meta.hot.dispose(() => current.destroy());
