import { useEffect, useRef, useState } from "react";
import { archiveGift, deleteGift, duplicateGift, restoreGift, updateGift, type Gift } from "../../../shared/gifts";
import { giftPath } from "../../router";

type Props = { gift: Gift; busy: boolean; run: (task: () => Promise<unknown>) => void; overview?: boolean };

export function Actions({ gift, run, busy, overview }: Props) {
	const dialog = useRef<HTMLDialogElement>(null);
	const [rename, setRename] = useState(false);
	const [menu, setMenu] = useState(false);
	const toggle = useRef<HTMLButtonElement>(null);
	useEffect(() => {
		if (!menu) return;
		function outside(event: PointerEvent) {
			if (!toggle.current?.parentElement?.contains(event.target as Node)) setMenu(false);
		}
		function escape(event: KeyboardEvent) {
			if (event.key === "Escape") {
				setMenu(false);
				toggle.current?.focus();
			}
		}
		document.addEventListener("pointerdown", outside);
		document.addEventListener("keydown", escape);
		return () => {
			document.removeEventListener("pointerdown", outside);
			document.removeEventListener("keydown", escape);
		};
	}, [menu]);
	function open(edit: boolean) {
		setMenu(false);
		toggle.current?.focus();
		setRename(edit);
		dialog.current?.showModal();
	}
	const draft = gift.status === "draft";
	return <div className="actions">
		{!overview && <a href={giftPath(gift.id)}>Manage →</a>}
		{!overview && <button ref={toggle} className="actions__toggle" aria-expanded={menu} aria-label="Gift actions" onClick={() => setMenu(!menu)}>•••</button>}
		{(menu || overview) && <div className={overview ? "actions__row" : "actions__list"}>
			{draft && !overview && <button disabled={busy} onClick={() => open(true)}>Rename</button>}
			<button disabled={busy} onClick={() => run(async () => {
				const copy = await duplicateGift(gift);
				if (overview) location.assign(giftPath(copy.id));
			})}>Duplicate</button>
			{draft && <>
				<button disabled={busy} onClick={() => run(() => gift.archived_at ? restoreGift(gift) : archiveGift(gift))}>
					{gift.archived_at ? "Restore" : "Archive"}
				</button>
				<button disabled={busy} onClick={() => open(false)}>Delete</button>
			</>}
		</div>}
		<dialog ref={dialog} className="confirm" aria-labelledby={"confirm-" + gift.id}>
			<form onSubmit={event => {
				event.preventDefault();
				const title = String(new FormData(event.currentTarget).get("title")).trim();
				dialog.current?.close();
				run(async () => {
					if (rename) await updateGift(gift, { title });
					else {
						await deleteGift(gift);
						if (overview) location.replace("/app/");
					}
				});
			}}>
				<h2 id={"confirm-" + gift.id}>{rename ? "Rename gift" : "Delete this gift?"}</h2>
				{rename ? <label>Gift title<input autoFocus name="title" defaultValue={gift.title} required pattern={".*\\S.*"} maxLength={200} /></label>
					: <p>“{gift.title}” will be permanently deleted. This cannot be undone.</p>}
				<footer><button type="button" onClick={() => dialog.current?.close()}>Cancel</button>
				<button className="action" disabled={busy}>{rename ? "Save" : "Delete gift"}</button>
				</footer>
			</form>
		</dialog>
	</div>;
}
