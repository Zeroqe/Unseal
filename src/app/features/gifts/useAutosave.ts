import { useEffect, useRef, useState } from "react";
import { GiftError } from "../../../shared/gifts";

type Write = () => Promise<void>;
export function useAutosave(incomplete: boolean) {
	const queue = useRef(new Map<string, Write>());
	const timer = useRef<number | undefined>(undefined);
	const saving = useRef(false);
	const paused = useRef(false);
	const [status, setStatus] = useState("All changes saved");
	const [failed, setFailed] = useState(false);

	useEffect(() => {
		function warn(event: BeforeUnloadEvent) {
			if (queue.current.size || incomplete) event.preventDefault();
		}
		window.addEventListener("beforeunload", warn);
		return () => {
			window.removeEventListener("beforeunload", warn);
		};
	}, [incomplete]);
	useEffect(() => () => clearTimeout(timer.current), []);

	async function flush() {
		if (saving.current) return false;
		clearTimeout(timer.current);
		saving.current = true;
		paused.current = false;
		setFailed(false);
		setStatus("Saving…");
		try {
			while (queue.current.size) {
				const [key, write] = queue.current.entries().next().value!;
				await write();
				// A later edit to the same record may have arrived during the request.
				if (queue.current.get(key) === write) queue.current.delete(key);
			}
			setStatus("All changes saved");
			return true;
		} catch (error) {
			paused.current = true;
			setFailed(true);
			setStatus(error instanceof GiftError ? error.message : "Couldn't save changes");
			return false;
		} finally { saving.current = false; }
	}

	function enqueue(key: string, write: Write, immediately = false) {
		queue.current.set(key, write);
		clearTimeout(timer.current);
		if (paused.current || saving.current) return;
		setStatus("Unsaved changes");
		if (immediately) void flush();
		else timer.current = window.setTimeout(flush, 800);
	}
	return { enqueue, flush, failed, status };
}
