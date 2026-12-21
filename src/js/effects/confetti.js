import confetti from "canvas-confetti";
import { reducedMotion } from "../utils/motion.js";

export function celebrate(gift, signal) {
	if (!gift.effects.confetti || reducedMotion.matches) return;
	const small = innerWidth < 600;
	const stop = () => confetti.reset();
	reducedMotion.addEventListener("change", stop);
	signal.addEventListener("abort", stop, { once: true });
	const burst = confetti({
		colors: ["#A17C42", "#E1C58E", "#F7F1E6", "#E8DCC8", "#742332", "#A94B56"],
		particleCount: small ? 24 : 46, spread: 105, startVelocity: small ? 22 : 34,
		scalar: 0.68, gravity: 0.78, ticks: 85, origin: { y: 0.58 },
		disableForReducedMotion: true,
	});
	Promise.resolve(burst).finally(() => {
		reducedMotion.removeEventListener("change", stop);
		signal.removeEventListener("abort", stop);
	});
}
