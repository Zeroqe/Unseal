import { gsap } from "gsap";
import { reducedMotion } from "../utils/motion.js";

export function measureCard(card) {
	const rect = card.getBoundingClientRect();
	const style = getComputedStyle(card);
	const matrix = new DOMMatrix(style.transform);
	return {
		x: rect.left + rect.width / 2, y: rect.top + rect.height / 2,
		width: parseFloat(style.width) * (parseFloat(style.scale) || 1),
		angle: Math.atan2(matrix.b, matrix.a) * 180 / Math.PI,
	};
}

export function reveal(scene, selection, first, onReveal, onFinish, effects) {
	const { signal, playSound, celebrate } = effects;
	const card = scene.querySelector(".card");
	const rotor = card.querySelector(".card__rotator");
	const back = card.querySelector(".card__back");
	const face = card.querySelector(".card__face");
	const caption = scene.querySelector(".result__caption");
	const shine = card.querySelector(".card__shine");
	const timeline = gsap.timeline({ onComplete: finish });
	signal.addEventListener("abort", () => timeline.kill(), { once: true });
	const compact = reducedMotion.matches;
	let revealed = false;

	function show() {
		if (revealed) return;
		revealed = true;
		onReveal();
	}

	function finish() {
		reducedMotion.removeEventListener("change", finish);
		window.removeEventListener("resize", finish);
		timeline.kill();
		scene.classList.remove("result--flat");
		scene.classList.add("result--shown");
		gsap.set([card, rotor, face, back, caption, shine], { clearProps: "transform,opacity,willChange" });
		selection.hidden = true;
		show();
		onFinish();
	}

	reducedMotion.addEventListener("change", finish, { signal });
	window.addEventListener("resize", finish, { signal });
	if (compact) {
		selection.hidden = true;
		scene.classList.add("result--flat");
		timeline.to(back, { opacity: 0, duration: 0.16 }, 0)
			.from([face, caption], { opacity: 0, duration: 0.16 }, 0)
			.call(playSound, ["reveal"], 0.13);
		return;
	}

	const target = card.getBoundingClientRect();
	const siblings = selection.querySelectorAll(".deck__slot");
	card.style.willChange = rotor.style.willChange = "transform";
	timeline.to(selection.querySelectorAll(".gift__intro, .gift__hint"), { opacity: 0, duration: 0.3 }, 0.04)
		.to(siblings, { y: 22, opacity: 0, duration: 0.4, ease: "power2.inOut" }, 0.07)
		.from(card, {
			x: first.x - target.left - target.width / 2,
			y: first.y - target.top - target.height / 2,
			scale: first.width / target.width, rotation: first.angle,
			duration: 0.65, ease: "power3.inOut",
		}, 0.08)
		.call(playSound, ["paper"], 0.78)
		.to(rotor, { rotationY: 180, duration: 0.92, ease: "power2.inOut" }, 0.78)
		.call(show, [], 1.7)
		.call(playSound, ["reveal"], 1.7)
		.call(celebrate, [], 1.7)
		.fromTo(shine, { xPercent: -100 }, { xPercent: 160, duration: 0.38, ease: "sine.inOut" }, 1.7)
		.to(shine, { opacity: 0.38, duration: 0.19, yoyo: true, repeat: 1 }, 1.7)
		.from(caption, { opacity: 0, duration: 0.42 }, 1.9);
}
