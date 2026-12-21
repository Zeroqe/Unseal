export function bindEnvelope(root, onOpen, { signal, unlockSound }) {
	const seal = root.querySelector(".seal");
	const hint = root.querySelector("button.gift__hint");
	let timer, pointer, cancelled = false;

	function cancel() {
		if (pointer == null) return;
		clearTimeout(timer);
		pointer = null;
		cancelled = true;
		seal.classList.remove("seal--pressed");
	}

	function open() {
		clearTimeout(timer);
		pointer = null;
		unlockSound();
		onOpen();
	}

	seal.addEventListener("pointerdown", event => {
		if (!event.isPrimary || event.button !== 0) return;
		unlockSound();
		cancelled = false;
		pointer = event.pointerId;
		seal.classList.add("seal--pressed");
		timer = setTimeout(open, 320);
	}, { signal });
	seal.addEventListener("pointermove", event => {
		if (event.pointerId !== pointer) return;
		const rect = seal.getBoundingClientRect();
		if (event.clientX < rect.left || event.clientX > rect.right ||
			event.clientY < rect.top || event.clientY > rect.bottom) cancel();
	}, { signal });
	for (const type of ["pointercancel", "pointerleave"]) seal.addEventListener(type, cancel, { signal });
	window.addEventListener("blur", cancel, { signal });
	signal.addEventListener("abort", cancel, { once: true });
	seal.addEventListener("pointerup", () => clearTimeout(timer), { signal });
	seal.addEventListener("click", event => {
		if (!cancelled || event.detail === 0) open();
	}, { signal });
	hint.addEventListener("click", open, { signal });
}
