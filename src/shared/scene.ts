import defaults from "../data/gift.json" with { type: "json" };

export function sceneDefaults(gift: {is_collective:boolean;mode:string}) {
	return gift.is_collective || gift.mode==="open-all"
		? {...defaults.content,completionText:"",signatureLabel:"",subtitle:"Notes from the people who know you."}
		: defaults.content;
}
