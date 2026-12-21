import { useCallback, useEffect, useState } from "react";
import { GiftError } from "../../../shared/gifts";
import { timed } from "../../../shared/auth/account";

export function useGifts<T>(load: () => Promise<T>) {
	const [data, setData] = useState<T>();
	const [revision, setRevision] = useState(0);
	const [busy, setBusy] = useState(false);
	const [error, setError] = useState("");
	const reload = useCallback(() => {
		setError("");
		setData(undefined);
		setRevision(n => n + 1);
	}, []);

	useEffect(() => {
		let active = true;
		timed(load()).then(result => {
			if (active) setData(result);
		}, e => {
			if (active) setError(e instanceof GiftError ? e.message : "Couldn’t load your gifts.");
		});
		return () => { active = false; };
	}, [load, revision]);

	async function run(action: () => Promise<unknown>) {
		if (busy) return;
		setBusy(true);
		setError("");
		try {
			await timed(action());
			reload();
		} catch (e) {
			setError(e instanceof GiftError ? e.message : "Couldn’t confirm the change. Refresh your gifts before trying again.");
		} finally { setBusy(false); }
	}
	return { data, busy, error, reload, run };
}
