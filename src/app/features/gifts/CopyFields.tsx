import { sceneDefaults } from "../../../shared/scene";
import sample from "../../../data/gift.json";
import type { Gift } from "../../../shared/gifts";

const labels = {
	title: "Envelope title", subtitle: "Subtitle", openLabel: "Open button", openHint: "Opening hint",
	selectionTitle: "Selection title", selectionHint: "Selection hint", selectionWarning: "Selection note",
	signatureLabel: "Signature", completionText: "Final line",
};

export function CopyFields({ gift, change }: { gift: Gift; change: (patch: Partial<Gift>) => void }) {
	const content = { ...sceneDefaults(gift), ...gift.content };
	const effects = { ...sample.effects, ...gift.effects };
	return <div className="paper fields">
		{(["title", "recipient_name", "sender_name"] as const).map((key, i) =>
			<label key={key}>{["Gift title", "Recipient", "From"][i]}
				<input value={gift[key]} maxLength={i ? 100 : 200} onChange={e => change({[key]: e.target.value})} />
			</label>)}
		<label>Mode<select value={gift.mode} onChange={e => change({ mode: e.target.value as Gift["mode"] })}>
			<option value="pick-one">Pick one</option><option value="open-all">Open all</option>
		</select></label>
		<label>Theme<select value={gift.theme} onChange={e => change({ theme: e.target.value as Gift["theme"] })}>
			<option value="romantic">Romantic</option><option value="school">School</option><option value="celebration">Celebration</option>
		</select></label>
		<div className="switches">
			<label><input type="checkbox" checked={gift.shuffle} onChange={e => change({shuffle:e.target.checked})} />Shuffle</label>
			{(["sound","confetti","haptics"] as const).map(key =>
				<label key={key}><input type="checkbox" checked={effects[key]}
					onChange={e => change({ effects: {...effects, [key]:e.target.checked} })} />{key}</label>)}
		</div>
		<h2>Letter &amp; card copy</h2>
		{(Object.keys(labels) as Array<keyof typeof labels>).map(key => <label key={key}>{labels[key]}
			<input value={content[key]} onChange={e => change({content:{...content,[key]:e.target.value}})} />
		</label>)}
	</div>;
}
