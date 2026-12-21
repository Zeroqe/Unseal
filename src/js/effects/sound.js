export function createSound(button, gift, enabled, saveSound, signal) {
	let context, output, noise;

	function unlockSound() {
		if (!enabled || !window.AudioContext) return;
		try {
			if (!context) {
				context = new AudioContext();
				output = context.createGain();
				output.connect(context.destination);
				noise = context.createBuffer(1, context.sampleRate, context.sampleRate);
				const samples = noise.getChannelData(0);
				for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
			}
			if (context.state === "suspended") context.resume().catch(() => {});
		} catch { /* The visual interaction works without audio. */ }
	}

	function render() {
		button.setAttribute("aria-pressed", String(enabled));
		button.title = enabled ? gift.ui.soundOn : gift.ui.soundOff;
		if (output) output.gain.setTargetAtTime(Number(enabled), context.currentTime, 0.008);
	}
	render();
	button.addEventListener("click", () => {
		enabled = !enabled;
		saveSound(enabled);
		unlockSound();
		render();
	}, { signal });

	function burst(delay, duration, attack, frequency, volume) {
		const start = context.currentTime + delay;
		const source = context.createBufferSource();
		const filter = context.createBiquadFilter();
		const gain = context.createGain();
		source.buffer = noise;
		filter.type = "bandpass";
		filter.frequency.value = frequency;
		gain.gain.setValueAtTime(0, start);
		gain.gain.linearRampToValueAtTime(volume, start + attack);
		gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
		source.connect(filter).connect(gain).connect(output);
		source.start(start, Math.random() * 0.4, duration);
	}

	function playSound(effect) {
		if (!enabled || !noise || context.state !== "running") return;
		if (effect === "unseal") {
			burst(0, 0.095, 0.002, 1450, 0.23);
			burst(0.046, 0.11, 0.002, 2700, 0.13);
		} else if (effect === "paper") {
			burst(0, 0.36, 0.085, 1150, 0.09);
			burst(0.09, 0.35, 0.09, 3200, 0.045);
		} else if (effect === "reveal") {
			// Inharmonic resonances of a single glass tap.
			const now = context.currentTime;
			for (const [frequency, level, decay] of [[890, 0.035, 0.68], [2410, 0.009, 0.32], [3970, 0.003, 0.14]]) {
				const resonance = context.createOscillator();
				const gain = context.createGain();
				resonance.frequency.value = frequency;
				gain.gain.setValueAtTime(0, now);
				gain.gain.linearRampToValueAtTime(level, now + 0.007);
				gain.gain.exponentialRampToValueAtTime(0.00001, now + decay);
				resonance.connect(gain).connect(output);
				resonance.start(now);
				resonance.stop(now + decay);
			}
		}
	}
	signal.addEventListener("abort", () => {
		context?.close().catch(() => {});
		context = output = noise = null;
	}, { once: true });
	return { unlockSound, playSound, setSound(value) { enabled = value; render(); } };
}
