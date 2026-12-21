import defaults from "../../../data/gift.json";

export async function remoteAdapter(slug) {
	if (!/^[\w-]{22,128}$/.test(slug)) throw new Error("404");
	async function request(action = "", body = {}) {
		const response = await fetch("/api/v1/public/gifts/" + slug + action, {
			cache: "no-store", credentials: "omit", signal: AbortSignal.timeout(20000),
			...(action && action !== "/media" && { method: "POST", headers: {"Content-Type":"application/json"}, body: JSON.stringify(body) }),
		});
		if (!response.ok) throw new Error(String(response.status));
		return response.json();
	}
	let data = await request();
	const all = data.mode === "open-all";
	const gift = {
		theme: data.theme, interaction:{mode:data.mode}, cardCount:data.cardCount, sender: { name: data.sender_name },
		content: { ...defaults.content, ...data.content }, effects: data.effects,
		ui: defaults.ui, aria: { ...defaults.aria, cardGroup: "Gift cards", cardsReady: "Choose a card." },
	};
	let stage = data.resultCard ? "COMPLETED" : data.state === "sealed" ? "SEALED" : "SELECTING";
	let sound = !all && gift.effects.sound;
	const notes = () => data.cards?.map(card=>({...card,text:card.body}));
	return {
		loadGift: () => gift,
		notes,
		refreshMedia: async () => (await request("/media")).media,
		getProgress: () => stage,
		soundEnabled: () => sound,
		saveSound(value) { sound = value; },
		async openEnvelope() {
			if (stage !== "SEALED") return false;
			data = await request("/open");
			stage = "OPENING";
			return true;
		},
		getDeck: () => data.slots ?? [],
		async pickCard(slot) {
			if (stage !== "SELECTING") return false;
			data = await request("/pick", { slot });
			stage = "REVEALING";
			return true;
		},
		getResult() {
			const card = data.resultCard;
			return card && { ...card, text: card.body };
		},
		advance(next) { stage = next; return true; },
	};
}
