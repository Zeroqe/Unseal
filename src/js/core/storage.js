import gift from "./gift.js";

const key = "unseal:gift:" + gift.id;
const preferences = "unseal:preferences";
const memory = new Map();
let offline = false;

function read(name) {
	if (!offline) {
		try {
			const value = JSON.parse(localStorage.getItem(name));
			memory.set(name, value);
		} catch {
			offline = true;
		}
	}
	return memory.get(name);
}

function write(name, value) {
	memory.set(name, value);
	if (offline) return;
	try {
		if (value === null) localStorage.removeItem(name);
		else localStorage.setItem(name, JSON.stringify(value));
	} catch {
		offline = true;
	}
}

export function restoreProgress() {
	const url = new URL(location.href);
	if (url.searchParams.get("reset") === "1") {
		write(key, null);
		url.searchParams.delete("reset");
		history.replaceState(history.state, "", url);
		return null;
	}
	return read(key);
}

export function saveProgress(progress) {
	write(key, progress);
}

export function soundEnabled() {
	return read(preferences)?.sound ?? gift.effects.sound;
}

export function saveSound(sound) {
	write(preferences, { ...read(preferences), sound });
}
