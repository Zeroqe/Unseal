import { gsap } from "gsap";

export function playEntrance(root) {
	const media = gsap.matchMedia(root);
	media.add("(prefers-reduced-motion: no-preference)", () => {
		gsap.timeline({ defaults: { ease: "power2.out", opacity: 0 } })
			.from(".masthead", { duration: 0.48 }, 0)
			.from("[data-letter] .gift__title", { duration: 0.72, y: 16, ease: "power3.out" }, 0.08)
			.from("[data-letter] .gift__subtitle", { duration: 0.62 }, 0.18)
			.from(".envelope", { duration: 0.9, y: 28, scale: 0.96, ease: "power3.out" }, 0.18)
			.fromTo(".envelope__glint", { xPercent: -100, opacity: 0 },
				{ xPercent: 400, duration: 0.65, ease: "sine.inOut", keyframes: { opacity: [0, 0.4, 0] } }, 0.5)
			.from("[data-letter] .gift__hint", { duration: 0.42 }, 0.76);
	});
	return () => media.revert();
}
