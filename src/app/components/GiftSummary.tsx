import type { Gift } from "../../shared/gifts";

export function GiftSummary({ gift }: { gift: Gift }) {
	return <>
		<div className={"summary summary--" + gift.theme}>
			<span>{gift.archived_at ? "Archived" : gift.status}</span>
			<svg viewBox="0 0 180 120" aria-hidden="true">
				<rect x="4" y="6" width="172" height="108" rx="3" fill="currentColor" />
				<path d="M4 114L90 47L176 114" fill="white" opacity=".14"/>
				<path d="M4 8L90 80L176 8" fill="#322221" opacity=".17"/>
				<path d="M4 6L90 74L176 6" fill="currentColor"/>
				<path d="M11 6L90 69L169 6" fill="none" stroke="#f3d9a8"/>
				<circle cx="90" cy="68" r="15" fill="var(--seal)" stroke="#d3ae71"/>
				<path d="M90 59Q91 67 97 68Q91 69 90 77Q89 69 83 68Q89 67 90 59" fill="#ffe2a9"/>
			</svg>
		</div>
		<div className="summary__details">
			<h2>{gift.title}</h2>
			<p>{gift.recipient_name ? "For " + gift.recipient_name : "No recipient yet"} · {gift.mode === "pick-one" ? "Pick one" : "Open all"}</p>
			<time dateTime={gift.updated_at}>Updated {new Date(gift.updated_at).toLocaleString("en-GB", {dateStyle:"medium", timeStyle:"short"})}</time>
		</div>
	</>;
}
