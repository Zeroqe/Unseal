import "../../sass/style.scss";
import { mountGiftPlayer } from "./mount.js";
import { remoteAdapter } from "./adapters/remote.js";
import { createAlbum } from "./album.js";

const root = document.querySelector("#scene");
const notice = document.querySelector(".delivery");
const retry = notice.querySelector("button");
let player;

function failed(error) {
	player?.destroy();
	player = null;
	root.hidden = true;
	notice.hidden = false;
	const messages = { 401: "This link requires access", 403: "This gift isn’t available", 404: "Gift not found", 410: "This gift link has been revoked" };
	notice.querySelector("h1").textContent = messages[error.message] || ({409:"This gift has changed. Reload to continue.",429:"Please wait a moment before trying again.",503:"The gift service is temporarily unavailable."})[error.message] || "We couldn’t load your gift.";
	notice.querySelector("p").hidden = !messages[error.message];
	retry.hidden = !!messages[error.message];
}

async function start() {
	retry.hidden = true;
	try {
		const slug = location.pathname.match(/^\/g\/([\w-]+)\/?$/)?.[1] ?? "";
		const adapter = await remoteAdapter(slug);
		notice.hidden = true;
		root.hidden = false;
		player = mountGiftPlayer(root, adapter, {
			onError: failed, onRestore: () => location.reload(), createAlbum,
		});
	} catch (error) { failed(error); }
}

retry.onclick = start;
start();
