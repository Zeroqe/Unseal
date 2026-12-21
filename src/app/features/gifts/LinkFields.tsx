import { kinds, type LinkFields as Values } from "../../../shared/cards";
import { externalUrl } from "../../../shared/validation/links";

export function LinkFields({ link, change, remove }: {
	link: Values; change: (patch: Partial<Values>) => void; remove: () => void;
}) {
	const url = externalUrl(link.url);
	return <div className="link-fields">
		<label>Kind<select value={link.kind} onChange={e => change({kind:e.target.value as Values["kind"]})}>
			{kinds.map(kind => <option key={kind}>{kind}</option>)}
		</select></label>
		<label>Label<input value={link.label} placeholder="View location" onChange={e => change({label:e.target.value})} /></label>
		<label>URL<input type="url" maxLength={2048} value={link.url} placeholder="https://"
			aria-invalid={!url} onChange={e => change({url:e.target.value})} /></label>
		<small aria-live="polite">{url ? url.hostname : "Enter an HTTPS URL without spaces or credentials."}
			{!link.label.trim() && " Add a label."}</small>
		<button onClick={remove}>Remove link</button>
	</div>;
}
