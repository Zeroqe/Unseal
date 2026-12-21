import { externalUrl } from "../../shared/validation/links";
import { photoUrl } from "../core/gift.js";

const corner = '<path d="M17 51V36Q17 17 36 17H51M17 17Q31 18 31 31Q18 31 17 17ZM35 17l4 4 4-4M17 35l4 4-4 4"/>';
const design = `<span class="card__back" aria-hidden="true">
	<svg viewBox="0 0 200 280" stroke="currentColor" fill="none">
		<rect x="10" y="10" width="180" height="260" rx="5" stroke-width="1.6"/>
		<rect x="17" y="17" width="166" height="246" rx="18" stroke-width=".8"/>
		${corner}<g transform="translate(200 0) scale(-1 1)">${corner}</g>
		<g transform="translate(0 280) scale(1 -1)">${corner}</g>
		<g transform="translate(200 280) scale(-1 -1)">${corner}</g>
		<g transform="translate(100 140)">
			<ellipse rx="39" ry="50"/>
			<ellipse rx="34" ry="45" stroke-dasharray="1 4"/>
			<path d="M0 19C-43-13-10-28 0-10C10-28 43-13 0 19Z" stroke-width="2"/>
			<path fill="currentColor" d="M0-73L4-62L0-51L-4-62ZM0 73L4 62L0 51L-4 62Z"/>
		</g>
	</svg>
</span>`;

export function createCard(gift, index, total) {
	const card = document.createElement("button");
	card.type = "button";
	card.className = "card";
	card.setAttribute("aria-label", gift.aria.chooseCard.replace("{index}", index + 1).replace("{total}", total));
	card.innerHTML = `<span class="card__perspective"><span class="card__rotator">
		${design}<span class="card__face" aria-hidden="true"></span>
	</span></span>`;
	return card;
}

export function renderResult(root, gift, data) {
	const scene = document.createElement("section");
	scene.className = "gift result";
	scene.innerHTML = `<article class="card card--result" tabindex="-1" aria-labelledby="surprise">
		<div class="card__perspective"><div class="card__rotator">
			${design}
			<div class="card__face">
				<svg class="card__emblem" viewBox="0 0 100 48" aria-hidden="true" fill="none" stroke="currentColor">
					<path d="M50 41C3 8 38-7 50 13C62-7 97 8 50 41Z" stroke-width="2"/>
					<path d="M2 23h18m60 0h18M11 19l4 4-4 4-4-4Z M89 19l4 4-4 4-4-4Z"/>
				</svg>
				<h1 id="surprise" class="card__title"></h1>
				<span class="card__divider" aria-hidden="true"></span>
				<p class="card__text"></p>
				<p class="card__signature"></p>
				<span class="card__shine" aria-hidden="true"></span>
			</div>
		</div></div>
	</article><p class="result__caption"></p>`;
	scene.querySelector(".card__title").textContent = data.title;
	scene.querySelector(".card__text").textContent = data.text;
	scene.querySelector(".card__signature").textContent =
		gift.content.signatureLabel + "\n" + (data.author_name?.trim() || data.author?.name || gift.sender.name);
	scene.querySelector(".result__caption").textContent = gift.content.completionText;
	for (const link of data.links ?? []) {
		const url = externalUrl(link.url);
		if (!url || !link.label.trim()) continue;
		const anchor = document.createElement("a");
		anchor.href = url.href;
		anchor.rel = "noopener noreferrer";
		anchor.target = "_blank";
		anchor.className = "card__link";
		anchor.textContent = link.label + (link.kind === "custom" ? " · " + url.hostname : "");
		scene.querySelector(".card__signature").before(anchor);
	}
	const photo = data.photo;
	const src = photo && (photo.previewUrl ? externalUrl(photo.previewUrl)?.href : photoUrl(photo.src));
	if (src) {
		const frame = document.createElement("figure");
		frame.className = "card__photo";
		if (photo.width && photo.height) frame.style.setProperty("--image-ratio",String(photo.width/photo.height));
		const image = new Image(photo.width, photo.height);
		image.loading = "lazy";
		image.decoding = "async";
		image.referrerPolicy = "no-referrer";
		image.alt = photo.altText || photo.alt || data.title || "Gift photo";
		image.onerror = () => { frame.textContent = "Photo unavailable"; };
		frame.append(image);
		image.src = src;
		scene.querySelector(".card__title").before(frame);
	}
	root.querySelector("main").append(scene);
	return scene;
}
