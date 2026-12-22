import { readDeckMedia } from "../../../shared/media";
import { useEffect, useRef, useState } from "react";
import type { Gift } from "../../../shared/gifts";
import { cardLabel, type Card } from "../../../shared/cards";
import { previewModel, validPreview } from "../../../shared/preview";

type Props = { gift: Gift; cards: Card[]; selected?: string; close: () => void };
const wide = matchMedia("(min-width: 1200px)");

export function Preview({ gift, cards, selected, close }: Props) {
	const panel = useRef<HTMLDialogElement>(null);
	const frame = useRef<HTMLIFrameElement>(null);
	const viewport = useRef<HTMLDivElement>(null);
	const [ready, setReady] = useState(0);
	const [desktop, setDesktop] = useState(false);
	const [sound, setSound] = useState(gift.mode!=="open-all" && gift.effects.sound === true);
	const [target, setTarget] = useState("");
	const [scale, setScale] = useState(1);
	const [expanded, setExpanded] = useState(false);
	const width = 360;
	const height = 640;
	const chosen = cards.find(c => c.id === selected);
	const current = cards.some(c => c.id === target) ? target : "";

	useEffect(() => {
		if (chosen && !chosen.is_visible) setTarget(chosen.id);
	}, [chosen?.id, chosen?.is_visible]);

	useEffect(() => { setSound(gift.mode!=="open-all" && gift.effects.sound !== false); }, [gift.effects.sound,gift.mode]);
	useEffect(() => {
		if (ready) send("unseal:sound", { enabled: sound });
	}, [ready, sound]);

	function send(type: string, extra = {}) {
		frame.current?.contentWindow?.postMessage({ type, ...extra }, location.origin);
	}

	function dismiss() {
		if (!expanded) return close();
		setDesktop(false);
		setExpanded(false);
	}

	useEffect(() => {
		const node = panel.current!;
		function size() {
			if (!wide.matches) {
				setDesktop(false);
				setExpanded(false);
			}
			node.close();
			if (wide.matches && !expanded) node.show();
			else node.showModal();
		}
		size();
		wide.addEventListener("change", size);
		return () => { wide.removeEventListener("change", size); node.close(); };
	}, [expanded]);

	useEffect(() => {
		const observer = new ResizeObserver(([entry]) => {
			const box = entry.contentRect;
			setScale(Math.min(1, box.width / width, box.height / height));
		});
		observer.observe(viewport.current!);
		return () => observer.disconnect();
	}, [width, height]);

	useEffect(() => {
		function receive(event: MessageEvent) {
			if (event.origin !== location.origin || event.source !== frame.current?.contentWindow) return;
			if (event.data?.type === "unseal:preview-ready") setReady(value => value + 1);
			if (event.data?.type === "unseal:sound") setSound(event.data.enabled === true);
			if (event.data?.type === "unseal:close") dismiss();
			if (event.data?.type === "unseal:renew") {
				const requestId=event.data.requestId;
				readDeckMedia(gift.id).then(photos=>send("unseal:media",{requestId,media:photos.map(({id,previewUrl})=>({id,previewUrl}))}))
					.catch(()=>send("unseal:media",{requestId,media:[]}));
			}
		}
		window.addEventListener("message", receive);
		return () => window.removeEventListener("message", receive);
	}, [close,gift.id,expanded]);

	useEffect(() => {
		if (!ready) return;
		const timeout = setTimeout(() => {
			const model = previewModel(gift, cards);
			if (validPreview(model)) send("unseal:preview-data", {gift:model, target:current, sound});
		}, 230);
		return () => clearTimeout(timeout);
	}, [ready, gift, cards, current, sound]);

	return <dialog className={expanded ? "preview preview--expanded" : "preview"} ref={panel}
		aria-label="Gift preview" onCancel={event => { event.preventDefault(); dismiss(); }}>
		<div className="preview__controls">
			<button aria-pressed={!desktop} onClick={() => setDesktop(false)}>Mobile</button>
			<button className="preview__desktop" aria-pressed={desktop} onClick={() => {
				setDesktop(true);
				setExpanded(true);
			}}>{expanded ? "Desktop" : "Desktop · Expand preview"}</button>
			<button onClick={() => { setTarget(""); send("unseal:restart"); }}>Restart</button>
			<button className="preview__close" onClick={dismiss}>{expanded ? "Collapse" : "Close"}</button>
			<select aria-label="Preview scene" value={current} onChange={e => setTarget(e.target.value)}>
				<option value="">Envelope</option>
				{cards.map((c,i) => <option key={c.id} value={c.id}>Card {i+1} · {cardLabel(c)}{c.is_visible ? "" : " (hidden)"}</option>)}
			</select>
			<button aria-pressed={sound} onClick={() => setSound(value => !value)}>
				Sound {sound ? "on" : "off"}
			</button>
		</div>
		<div className="preview__viewport" ref={viewport}>
			<iframe ref={frame} title="Interactive gift" src="/preview/" referrerPolicy="no-referrer"
				style={desktop ? {width:"100%", height:"100%", transform:"translate(-50%, -50%)"}
					: {width, height, transform: "translate(-50%, -50%) scale(" + scale + ")"}} />
		</div>
	</dialog>;
}
