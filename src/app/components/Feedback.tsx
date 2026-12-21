export function Feedback({ error, reload }: { error: string; reload: () => void }) {
	return error ? <div className="feedback" role="alert">{error}
		<button className="action" onClick={reload}>{error.includes("another tab") ? "Refresh" : "Retry"}</button>
	</div> : <div className="gifts__grid" role="status" aria-label="Loading gifts">
		{[1, 2, 3].map(i => <div key={i} className="skeleton" />)}
	</div>;
}
