import { gsap } from "gsap";

export function deal(timeline, cards, stack) {
	const bounds = stack.getBoundingClientRect();
	for (const [i, card] of cards.entries()) {
		const target = card.parentElement.getBoundingClientRect();
		const scale = bounds.width / target.width;
		timeline.from(card, {
			x: bounds.left + bounds.width / 2 - target.left - target.width / 2,
			y: bounds.top + bounds.height / 2 - target.top - target.height / 2,
			rotation: (i - 2) * 2, scale, duration: 0.68, ease: "power3.out",
			immediateRender: true, clearProps: "transform",
		}, 1.36 + i * 0.055);
	}
}
