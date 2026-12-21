export function vibrate(gift, ms) {
	if (!gift.effects.haptics) return;
	try { navigator.vibrate?.(ms); } catch { /* Optional device feedback. */ }
}
