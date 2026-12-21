import { useRef, useState } from "react";
import { compress } from "../../../shared/media/compress";
import { removePhoto, uploadPhoto, type Photo } from "../../../shared/media";
import type { Card } from "../../../shared/cards";

type Props = {
	card: Card; busy: (flag: boolean) => void; disabled: boolean;
	change: (photo: Photo | null) => void; editAlt: (alt: string) => void; refresh: () => void;
};

export function PhotoField({ card, busy, disabled, change, editAlt, refresh }: Props) {
	const input = useRef<HTMLInputElement>(null);
	const [status, setStatus] = useState("");
	const [error, setError] = useState("");
	const [broken, setBroken] = useState("");
	const [drag, setDrag] = useState(false);
	const photo = card.photo;

	async function perform(file: File | null) {
		if (disabled || status) return;
		setError("");
		busy(true);
		try {
			if (file) {
				setStatus("Compressing…");
				const blob = await compress(file);
				setStatus("Uploading…");
				change(await uploadPhoto(card.gift_id, card.id, blob));
			} else {
				setStatus("Removing…");
				await removePhoto(card.gift_id,card.id);
				change(null);
			}
		} catch (e) {
			setError(e instanceof Error ? e.message : "Couldn’t update your photo.");
		} finally {
			busy(false);
			setStatus("");
		}
	}

	return <section className="photo-field fields__wide" aria-label="Photo (optional)">
		<h2>Photo (optional)</h2>
		<div className="photo-field__drop" data-drag={drag}
			onDragOver={e => { e.preventDefault(); setDrag(true); }}
			onDragLeave={() => setDrag(false)}
			onDrop={e => {
				e.preventDefault();
				setDrag(false);
				if (e.dataTransfer.files[0]) void perform(e.dataTransfer.files[0]);
			}}>
			{photo && photo.previewUrl !== broken ?
				<img src={photo.previewUrl} alt={photo.altText || card.title || "Gift photo"} onError={() => setBroken(photo.previewUrl)} /> :
				card.media_id ? <button onClick={refresh}>Reload photo</button> : <small>Drop a JPEG, PNG or WebP here · Up to 15 MB</small>}
			<div>
				<input hidden type="file" accept="image/jpeg,image/png,image/webp" ref={input}
					onChange={e => {
						const file = e.target.files?.[0];
						e.target.value = "";
						if (file) void perform(file);
					}} />
				<button disabled={disabled} onClick={() => input.current?.click()}>{card.media_id ? "Replace" : "Choose photo"}</button>
				{card.media_id && <button disabled={disabled} onClick={() => perform(null)}>Remove photo</button>}
			</div>
		</div>
		{photo && <label>Alt text (optional)<small>{photo.altText.length} / 200</small>
			<input value={photo.altText} maxLength={200} placeholder="Describe the photo" onChange={e => editAlt(e.target.value)} />
		</label>}
		{status && <p role="status">{status}</p>}
		{error && <p role="alert">{error}</p>}
	</section>;
}
