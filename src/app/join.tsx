import { useEffect, useState, type FormEvent } from "react";
import { createRoot } from "react-dom/client";
import { compress } from "../shared/media/compress";
import "../sass/app.scss";

const token = location.pathname.match(/^\/join\/([a-f0-9]{64})\/?$/)?.[1];
const path = "/api/join/" + token;
type Invitation = { title:string; remainingSlots:number; maxSubmissions:number };

function Join() {
	const [gift, setGift] = useState<Invitation>();
	const [status, setStatus] = useState(token ? 0 : 404);
	const [busy, setBusy] = useState("");
	const [error, setError] = useState("");
	const [photo, setPhoto] = useState<File>();
	useEffect(()=>{
		if (!token) return;
		void fetch(path,{credentials:"omit", cache:"no-store",signal:AbortSignal.timeout(20000)})
			.then(async response=>{
				if (!response.ok) return setStatus(response.status);
				const data: Invitation = await response.json();
				setGift(data);
				setStatus(data.remainingSlots ? 200 : 409);
			}).catch(()=>setStatus(503));
	},[]);
	async function send(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (busy) return;
		setError("");
		const form = new FormData(event.currentTarget);
		if (!String(form.get("body")).trim()) return setError("Write a message first.");
		try {
			if (photo) {
				setBusy("Compressing…");
				form.set("photo",await compress(photo),"photo");
			}
			setBusy("Sending…");
			const response = await fetch(path+"/submissions", {
				method:"POST",body:form,credentials:"omit",signal:AbortSignal.timeout(45000),
			});
			if (response.ok) { setPhoto(undefined); setStatus(201); }
			else if (response.status === 429) setError("Too many notes. Please wait 10 minutes and try again.");
			else if ([404,409,410].includes(response.status)) setStatus(response.status);
			else setError((await response.json()).error || "Couldn’t send your note.");
		} catch (e) {
			setError(e instanceof Error && e.name==="Error" ? e.message : "Couldn’t confirm delivery. Please check your connection.");
		} finally { setBusy(""); }
	}

	const headings: Record<number,string> = {
		0:"Opening your invitation…", 201:"Your note is in", 404:"Invitation not found",
		429:"Too many requests", 503:"Invitations are temporarily unavailable", 409:"This gift is full", 410:"This invitation is closed",
	};
	return <main className="shell join">
		<header className="shell__header"><a className="brand" href="/">Unseal</a></header>
		<section className="panel" aria-live="polite">
			<h1>{status===200 ? gift?.title : headings[status] ?? "Invitation unavailable"}</h1>
			{status===201 && <p>Your note has been sent to the organiser for review.</p>}
			{[404,410].includes(status) && <p>Ask the organiser for a new link.</p>}
			{status===409 && <p>{gift ? gift.maxSubmissions + " / " + gift.maxSubmissions + " notes received." : "All spaces have been filled."}</p>}
			{status===429 && <p>Please wait a few minutes before trying again.</p>}
			{status>=500 && <button onClick={()=>location.reload()}>Retry</button>}
			{status===200 && gift && <>
				<p>Leave a note for the gift. The organiser will review it before sharing.</p>
				<form onSubmit={send}>
					<label>Name or nickname (optional)<input name="author_name" maxLength={80} disabled={!!busy}/></label>
					<label>Your message<textarea name="body" required rows={5} maxLength={2000} disabled={!!busy}/></label>
					<label>Photo (optional)<input type="file" accept="image/jpeg,image/png,image/webp" disabled={!!busy}
						onChange={event=>{setPhoto(event.target.files?.[0]);setError("");}} /></label>
					<small>JPEG, PNG or WebP · Up to 15 MB</small>
					{error && <p role="alert">{error}</p>}
					<button disabled={!!busy}>{busy || "Send note"}</button>
				</form>
				<small>{gift.remainingSlots} of {gift.maxSubmissions} spaces left</small>
			</>}
		</section>
	</main>;
}

createRoot(document.getElementById("root")!).render(<Join />);
