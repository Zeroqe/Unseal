import { useEffect, useRef, useState, type FormEvent } from "react";
import { getNeonClient } from "../../../shared/neon/client";
import { editPath, giftPath } from "../../router";

const filters = ["pending","approved","rejected"] as const;
type Filter = typeof filters[number];
type Note = {
	id:string; status:Filter; card_id:string|null; created_at:string; author_name:string|null;
	title:string; message:string; alt_text:string|null; previewUrl:string|null;
};
type Queue = { editable:boolean; submissions:Note[]; counts:Record<Filter|"total", number> };
export const queuePath = (id:string) => giftPath(id)+"?submissions";

async function request<T>(path:string,method="GET",body?:unknown):Promise<T> {
	const token=(await getNeonClient().auth.getSession()).data?.session.token;
	if (!token) throw Error("Please sign in again.");
	const response=await fetch("/api/gifts/"+path,{
		method, headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},
		body:JSON.stringify(body),cache:"no-store",signal:AbortSignal.timeout(25000),
	});
	const data=await response.json().catch(()=>null);
	if (!response.ok || !data) throw Error(data?.error || "Couldn’t reach the queue. Please refresh.");
	return data;
}

export async function pendingCount(id:string) {
	return (await request<Queue>(id+"/submissions?counts=1")).counts.pending;
}

export function usePending() {
	const [counts,set]=useState<Record<string,number>>({});
	useEffect(()=>{
		let active=true;
		function refresh() {
			if (!document.hidden) void request<Record<string,number>>("pending-counts")
				.then(data=>{if(active) set(data);}).catch(()=>{});
		}
		refresh();
		const timer=window.setInterval(refresh,60000);
		window.addEventListener("focus",refresh);
		return ()=>{active=false; clearInterval(timer); window.removeEventListener("focus",refresh);};
	},[]);
	return counts;
}

function Photo({note,refresh}:{note:Note;refresh:()=>void}) {
	const dialog=useRef<HTMLDialogElement>(null);
	const [failed,setFailed]=useState(false);
	if (!note.previewUrl) return null;
	if (failed) return <button className="link" onClick={refresh}>Photo unavailable · Refresh photo</button>;
	const image=<img src={note.previewUrl} alt={note.alt_text || "Submitted photo"} loading="lazy" onError={()=>setFailed(true)}/>;
	return <>
		<button className="note__photo" aria-label="Enlarge photo" onClick={()=>dialog.current?.showModal()}>{image}</button>
		<dialog ref={dialog} className="note__zoom" aria-label="Submitted photo">
			<button className="link" onClick={()=>dialog.current?.close()}>Close</button>{image}
		</dialog>
	</>;
}

export function Moderation({id,title}:{id:string;title:string}) {
	const [filter,select]=useState<Filter>("pending");
	const [data,set]=useState<Queue>();
	const [busy,lock]=useState(false);
	const [error,fail]=useState("");
	const [notice,tell]=useState("");
	const [revision,reload]=useState(0);
	const [editing,edit]=useState<Note>();
	const [deleting,remove]=useState<Note>();
	const editor=useRef<HTMLDialogElement>(null);
	const confirm=useRef<HTMLDialogElement>(null);
	const path=id+"/submissions";
	const refresh=()=>reload(n=>n+1);
	useEffect(()=>{
		let active=true;
		fail("");
		set(undefined);
		request<Queue>(path+"?status="+filter).then(result=>{if(active)set(result);})
			.catch(e=>{if(active)fail(e.message);});
		return ()=>{active=false;};
	},[path,filter,revision]);
	async function act(suffix:string,method="POST",body?:unknown) {
		if (busy) return;
		lock(true);fail("");tell("");
		try {
			await request(path+"/"+suffix,method,body);
			editor.current?.close();confirm.current?.close();
			tell(method==="PATCH"?"Changes saved.":method==="DELETE"?"Note deleted.":suffix.endsWith("approve")?"Added to the deck.":"Queue updated.");
			refresh();
		} catch(e) {fail(e instanceof Error?e.message:"Please refresh and try again.");}
		finally {lock(false);}
	}
	function save(event:FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (editing) void act(editing.id,"PATCH",Object.fromEntries(new FormData(event.currentTarget)));
	}
	const alert=error && <p role="alert">{error}</p>;
	return <section className="gifts moderation">
		<a className="back" href={giftPath(id)}>← Gift details</a>
		<div className="gifts__heading"><h1>Moderation queue</h1>
			<button className="link" disabled={busy} onClick={refresh}>Refresh ↻</button>
		</div>
		<p>{title} · {data?.editable===false?"Read-only":"Review notes before adding them to the deck."}</p>
		<div className="moderation__bar">
			<div className="gifts__tabs">{filters.map(f=><button key={f} disabled={busy} aria-pressed={f===filter}
				onClick={()=>{select(f);tell("");}}>{f[0].toUpperCase()+f.slice(1)} <span>{data?.counts[f] ?? "…"}</span></button>)}</div>
			{data?.editable && filter==="pending" && data.counts.pending>1 &&
				<button className="action" disabled={busy} onClick={()=>{remove(undefined);confirm.current?.showModal();}}>Approve all pending</button>}
		</div>
		{alert}<p role="status">{notice || (!data && !error?"Checking submissions…":"")}</p>
		{data && !data.submissions.length && <div className="gifts__empty">
			<h2>{filter==="pending"?"Nothing waiting for review":filter==="approved"?"No notes in the deck yet":"No rejected notes"}</h2>
			{filter==="pending" && data.editable && <p>Copy your collection link from <a href={giftPath(id)}>Invite friends</a> and share it with the group.</p>}
		</div>}
		<div className="moderation__list">{data?.submissions.map(n=><article key={n.id} className="paper note">
			<Photo note={n} refresh={refresh}/>
			<div className="note__copy">
				<small>{new Date(n.created_at).toLocaleString("en-GB",{dateStyle:"medium",timeStyle:"short"})}{n.card_id && " · In deck"}</small>
				<h2>{n.author_name || "Anonymous"}</h2>
				{n.title && <strong>{n.title}</strong>}
				<p>{n.message}</p>
				{data.editable && (n.card_id ? <a href={editPath(id)+"?card="+n.card_id}>Edit in Builder →</a> :
					<fieldset disabled={busy}>
						{filter==="pending" ? <>
							<button className="action" onClick={()=>act(n.id+"/approve")}>Approve</button>
							<button className="link" onClick={()=>act(n.id+"/reject")}>Reject</button>
						</> : <>
							<button className="action" onClick={()=>act(n.id+"/restore")}>Restore</button>
							<button className="link" onClick={()=>{remove(n);confirm.current?.showModal();}}>Delete</button>
						</>}
						<button className="link" onClick={()=>{edit(n);fail("");editor.current?.showModal();}}>Edit</button>
					</fieldset>)}
			</div>
		</article>)}</div>
		<dialog ref={editor} className="confirm moderation__editor" aria-label="Edit note" onClose={()=>edit(undefined)}>
			{editing && <form onSubmit={save}><h2>Edit note</h2>
				<label>Author<input name="author_name" maxLength={80} defaultValue={editing.author_name ?? ""}/></label>
				<label>Title<input name="title" maxLength={120} defaultValue={editing.title}/></label>
				<label>Message<textarea name="message" rows={5} maxLength={2000} required defaultValue={editing.message}/></label>
				{editing.previewUrl && <label>Photo description<input name="alt_text" maxLength={200} defaultValue={editing.alt_text ?? ""}/></label>}
				{alert}<footer><button type="button" disabled={busy} onClick={()=>editor.current?.close()}>Cancel</button>
				<button className="action" disabled={busy}>Save changes</button></footer>
			</form>}
		</dialog>
		<dialog ref={confirm} className="confirm" aria-label="Confirm review">
			<h2>{deleting?"Delete this note?":"Approve all pending notes?"}</h2>
			<p>{deleting?"This permanently removes the note and its unused photo.":"All pending notes will be added to the end of the deck."}</p>
			{alert}<footer><button disabled={busy} onClick={()=>confirm.current?.close()}>Cancel</button>
			<button className="action" disabled={busy} onClick={()=>deleting?act(deleting.id,"DELETE"):act("approve-pending")}>Confirm</button></footer>
		</dialog>
	</section>;
}
