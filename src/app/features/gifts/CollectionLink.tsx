import { useCallback, useRef, useState } from "react";
import { getNeonClient } from "../../../shared/neon/client";
import { GiftError } from "../../../shared/gifts";
import { useGifts } from "./useGifts";
import { Feedback } from "../../components/Feedback";

type Status = {hasActiveLink:boolean; submissionsCount:number; maxSubmissions:number; expiresAt:string|null};

export function CollectionLink({ id }: {id:string}) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [url, show] = useState("");
	const [confirm, setConfirm] = useState<"POST"|"DELETE">("POST");
	const [busy, setBusy] = useState(false);
	const [notice, setNotice] = useState("");
	const request = useCallback(async (method: string) => {
		const token = (await getNeonClient().auth.getSession()).data?.session.token;
		if (!token) throw new GiftError("Please sign in again.");
		const response = await fetch("/api/gifts/" + id + "/collection-link", {
			method, headers:{Authorization:"Bearer " + token}, cache:"no-store", signal:AbortSignal.timeout(20000),
		});
		if (!response.ok) {
			const errors: Record<number,string> = {
				401:"Please sign in again.", 403:"Only the organiser can manage this link.",
				409:"Collection is closed for this gift.", 429:"Please wait before trying again.",
				503:"Invitations are temporarily unavailable.",
			};
			throw new GiftError(errors[response.status] || "Couldn’t load the invitation. Please refresh.");
		}
		return response.json();
	}, [id]);
	const {data,error,reload} = useGifts<Status>(useCallback(()=>request("GET"),[request]));
	async function change(method:"POST"|"DELETE") {
		setBusy(true);
		setNotice("");
		try {
			const result = await request(method);
			show(result.joinUrl ?? "");
			if (method === "DELETE") setNotice("Collection link revoked.");
			reload();
		} catch (e) { setNotice(e instanceof GiftError ? e.message : "Couldn’t confirm the change. Refresh the status and try again."); }
		finally { setBusy(false); }
	}
	function ask(method:"POST"|"DELETE") {
		setConfirm(method);
		dialog.current?.showModal();
	}
	return <section className="paper collection">
		<h2>Invite friends</h2>
		<p>Collect notes and photos without asking friends to sign in. This link is separate from the recipient’s link.</p>
		{url && <div>
			<label>Save this link now. It won’t be shown again after you leave.
				<input readOnly value={url} onFocus={e=>e.target.select()} />
			</label>
			<button className="action" onClick={async()=>{
				try { await navigator.clipboard.writeText(url); setNotice("Copied"); }
				catch { setNotice("Select the link and copy it manually."); }
			}}>Copy link</button>
		</div>}
		{data ? <>
			<strong>Notes received: {data.submissionsCount} / {data.maxSubmissions}</strong>
			<div className="collection__controls">
				{data.hasActiveLink ? <>
					<button className="link" disabled={busy} onClick={()=>ask("POST")}>Reissue link</button>
					<button className="link" disabled={busy} onClick={()=>ask("DELETE")}>Revoke link</button>
				</> : <button className="action" disabled={busy} onClick={()=>change("POST")}>Create link</button>}
				<button className="link" disabled={busy} onClick={reload}>Refresh</button>
			</div>
		</> : error ? <Feedback error={error} reload={reload}/> : <p>Checking link…</p>}
		<small>Approve notes in Submissions to include them in the deck. Sealing ends collection.</small>
		{notice && <p role="status">{notice}</p>}
		<dialog ref={dialog} className="confirm" aria-labelledby="collection-title">
			<h2 id="collection-title">{confirm==="POST"?"Reissue this link?":"Revoke this link?"}</h2>
			<p>The current invitation will stop working. Notes already received will be kept.</p>
			<footer><button className="link" onClick={()=>dialog.current?.close()}>Cancel</button>
				<button className="action" onClick={()=>{dialog.current?.close();void change(confirm);}}>
					{confirm==="POST"?"Reissue":"Revoke"}
				</button></footer>
		</dialog>
	</section>;
}
