import { StrictMode, useEffect, useSyncExternalStore } from "react";
import { createRoot } from "react-dom/client";
import { AuthProvider, useAuth } from "../shared/auth/context";
import { AppLayout } from "./layouts/AppLayout";
import { AuthForm } from "./pages/AuthForm";
import { ProfilePage } from "./pages/ProfilePage";
import { GiftsPage } from "./pages/GiftsPage";
import { GiftOverviewPage } from "./pages/GiftOverviewPage";
import { NewGiftPage } from "./pages/NewGiftPage";
import { BuilderPage } from "./pages/BuilderPage";
import { nextPath, redirect, subscribe } from "./router";
import "../sass/app.scss";

function Route({ to }: { to: string }) {
	useEffect(() => redirect(to), [to]);
	return null;
}

function Router() {
	const url = new URL(useSyncExternalStore(subscribe, () => location.href));
	const { account } = useAuth();
	const path = url.pathname.replace(/\/$/, "");
	const next = nextPath(url.searchParams.get("next"));
	const app = /^\/app(?:\/|$)/.test(path);
	const reset = path === "/auth/reset-password";
	const callback = path === "/auth/callback";
	if (app && !account) return <Route to={"/login?next=" + encodeURIComponent(nextPath(url.pathname + url.search))} />;
	if (!app && account && !reset) return <Route to={next} />;
	const match = path.match(/^\/app\/gifts\/([\da-f-]{36})$/i);
	const edit = path.match(/^\/app\/gifts\/([\da-f-]{36})\/edit$/i);
	function page() {
		if (!app) return <AuthForm key={url.href} path={path} next={next} failed={callback || url.searchParams.has("error")} />;
		if (path === "/app/profile") return <ProfilePage />;
		if (path === "/app/gifts/new") return <NewGiftPage />;
		if (edit) return <BuilderPage key={edit[1]} id={edit[1]} />;
		if (match) return <GiftOverviewPage key={match[1]} id={match[1]} />;
		if (path === "/app") return <GiftsPage />;
		return <RouteMissing />;
	}
	return <AppLayout path={path}>{page()}</AppLayout>;
}

function RouteMissing() {
	useEffect(()=>location.replace("/404"),[]);
	return null;
}

createRoot(document.getElementById("root")!).render(
	<StrictMode><main className="shell"><AuthProvider><Router /></AuthProvider></main></StrictMode>
);



