import { gsap } from "gsap";
import { reducedMotion } from "../utils/motion.js";
import { deal } from "./deck.js";

export function animateOpening(letter, selection, cards, ready, effects) {
	const { signal, playSound, vibrate } = effects;
	const seal = letter.querySelector(".seal");
	const flap = letter.querySelector(".envelope__flap");
	const stack = letter.querySelector(".envelope__stack");
	const envelope = letter.querySelector(".envelope");
	const timeline = gsap.timeline({ onComplete: finish });
	signal.addEventListener("abort", () => timeline.kill(), { once: true });
	const compact = reducedMotion.matches;

	function finish() {
		reducedMotion.removeEventListener("change", finish);
		window.removeEventListener("resize", finish);
		timeline.kill();
		gsap.set([selection, ...cards, ...selection.children], { clearProps: "transform,opacity,visibility" });
		ready();
	}

	function crack() {
		playSound("unseal");
		vibrate(15);
	}

	reducedMotion.addEventListener("change", finish, { signal });
	window.addEventListener("resize", finish, { signal });
	if (compact) {
		timeline.call(crack, [], 0.04)
			.to(letter, { opacity: 0, duration: 0.12 }, 0)
			.from(selection, { opacity: 0, duration: 0.15 }, 0.12);
		return;
	}

	seal.classList.add("seal--opening", "seal--pressed");
	timeline.to(letter.querySelector("button.gift__hint"), { opacity: 0, duration: 0.22 }, 0)
		.to(seal.querySelector(".seal__crack"), { opacity: 1, duration: 0.09 }, 0.1)
		.call(crack, [], 0.12)
		.to(seal.querySelectorAll(".seal__fragment"), {
			x: i => i ? 9 : -9, rotation: i => i ? 8 : -8,
			duration: 0.18, ease: "power3.out",
		}, 0.12)
		.to(seal.querySelector(".seal__crack"), { opacity: 0, duration: 0.08 }, 0.19)
		.to(seal.querySelectorAll(".seal__fragment"), {
			x: i => i ? 26 : -26, y: 18, opacity: 0, duration: 0.25, ease: "power2.in",
		}, 0.3)
		.to(letter.querySelector(".gift__intro"), { opacity: 0, duration: 0.3 }, 0.3)
		.call(playSound, ["paper"], 0.37)
		.to(flap, { rotationX: 178, duration: 0.78, ease: "power2.inOut",
			onUpdate() { flap.classList.toggle("envelope__flap--open", this.progress() > 0.502); },
		}, 0.37)
		.to(envelope, { yPercent: 43, duration: 0.65, ease: "power3.inOut" }, 0.52)
		.set(stack, { visibility: "visible" }, 0.78)
		.call(playSound, ["paper"], 0.85)
		.to(stack, { yPercent: -145, duration: 0.51, ease: "power3.out" }, 0.85)
		.to(envelope, { opacity: 0, yPercent: 76, duration: 0.43, ease: "power2.inOut" }, 1.36);
	if (!cards.length) return;
	timeline.from(selection.querySelector(".gift__intro"), { opacity: 0, duration: 0.54 }, 1.3)
		.from(selection.querySelector(".gift__hint"), { opacity: 0, duration: 0.3 }, 2.1);

	// Measure the shared handoff position after the stack clears the pocket.
	timeline.set(cards, { visibility: "hidden" }, 0)
		.call(() => {
			deal(timeline, cards, stack);
			stack.style.visibility = "hidden";
			gsap.set(cards, { visibility: "visible" });
		}, [], 1.36);
}
