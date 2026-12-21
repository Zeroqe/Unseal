import { createAlbum } from "./album.js";
import "../../sass/style.scss";
import defaults from "../../data/gift.json";
import { validPreview } from "../../shared/preview";
import { mountGiftPlayer } from "./mount.js";
import { previewAdapter } from "./adapters/preview.js";

const root = document.querySelector("#scene");
const empty = document.querySelector("#empty");
const send = (type, extra = {}) => window.parent.postMessage({ type, ...extra }, location.origin);
let player, model, target, key, sound = false;

function display(force = false) {
	if (!model) return;
	const hidden = target && !model.cards.some(c => c.id === target);
	const nextKey = JSON.stringify([target, model.interaction.mode, model.interaction.shuffle, model.cards.map(c => c.id)]);
	if (!force && player && key === nextKey) {
		player.update(model);
		return;
	}
	player?.destroy();
	player = null;
	key = nextKey;
	root.hidden = !!hidden || !model.cards.length;
	empty.hidden = !root.hidden;
	document.documentElement.dataset.theme = model.theme;
	if (root.hidden) {
		empty.textContent = hidden ? "This card is hidden. Show it to preview it." : "Add a visible card to preview your gift.";
		return;
	}
	const adapter = previewAdapter(model, target, sound, enabled => {
		sound = enabled;
		send("unseal:sound", { enabled });
	});
	adapter.refreshMedia = () => new Promise(resolve=>{
		const requestId=crypto.randomUUID();
		function finish(media) {
			clearTimeout(timer);
			window.removeEventListener("message",receive);
			resolve(media);
		}
		function receive(event) {
			if (event.origin===location.origin && event.source===parent && event.data?.type==="unseal:media"
				&& event.data.requestId===requestId) finish(event.data.media);
		}
		const timer=setTimeout(()=>finish([]),20000);
		window.addEventListener("message",receive);
		send("unseal:renew",{requestId});
	});
	player = mountGiftPlayer(root, adapter, { preview: true, createAlbum });
}

window.addEventListener("message", event => {
	if (event.origin !== location.origin || event.source !== parent || parent === window) return;
	const message = event.data;
	switch (message?.type) {
		case "unseal:preview-data":
			if (!validPreview(message.gift)) return;
			model = { ...message.gift, ui: defaults.ui, aria: defaults.aria };
			target = message.target;
			sound = message.sound === true;
			display();
			player?.setSound(sound);
			break;
		case "unseal:restart":
			target = null;
			display(true);
			break;
		case "unseal:sound":
			sound = message.enabled === true;
			player?.setSound(sound);
			break;
	}
});
window.addEventListener("keydown", event => {
	if (!event.defaultPrevented && event.key === "Escape") send("unseal:close");
});
window.addEventListener("pagehide", () => player?.destroy(), { once: true });
if (parent !== window) send("unseal:preview-ready");
