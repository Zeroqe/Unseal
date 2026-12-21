import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const __dirname = dirname(fileURLToPath(import.meta.url));
const giftPath = resolve(__dirname, "src/data/gift.json");

function giftPage() {
	return {
		name: "unseal-gift-page",
		transformIndexHtml: {
			order: "pre",
			handler(html, ctx) {
				if (html.includes("<!--unseal-scene-->")) {
					const demo = readFileSync(resolve(__dirname, "index.html"), "utf8");
					html = html.replace("<!--unseal-scene-->", () => demo.split("<body>")[1].split("</body>")[0]);
				} else if (ctx.path !== "/index.html" && ctx.path !== "/") return html;
				const gift = JSON.parse(readFileSync(giftPath, "utf8"));
				const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" };
				return html
					.replace('lang="en" data-theme="romantic"', 'lang="{{locale}}" data-theme="{{theme}}"')
					.replace(/{{([\w.]+)}}/g, (_, key) => {
						const value = key.split(".").reduce((item, part) => item?.[part], gift);
						if (typeof value !== "string") throw new Error("Missing gift field " + key);
						return value.replace(/[&<>"]/g, char => entities[char]);
					});
			},
		},
	};
}

function serveShell(server) {
	server.middlewares.use((req, _res, next) => {
		if (req.headers.accept?.includes("text/html")) {
			const [path, query] = req.url.split("?", 2);
			if (path.startsWith("/g/") || path.startsWith("/join/")) {
				_res.setHeader("Content-Security-Policy", "frame-ancestors 'none'");
				_res.setHeader("X-Frame-Options", "DENY");
				_res.setHeader("Referrer-Policy", "no-referrer");
				_res.setHeader("X-Robots-Tag", "noindex, nofollow");
				req.url = path.startsWith("/join/") ? "/join/index.html" : "/g/index.html";
			}
			if (/^\/preview(?:\/|$)/.test(path)) {
				_res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
				_res.setHeader("Referrer-Policy", "no-referrer");
				_res.setHeader("X-Robots-Tag", "noindex, nofollow");
			}
			const page = path.match(/^\/(app|auth)(?:\/|$)/)?.[1]
				?? (["/login", "/register", "/forgot-password"].includes(path) ? "auth" : null);
			if (page) {
				_res.setHeader("Content-Security-Policy","frame-ancestors 'none'");
				_res.setHeader("X-Frame-Options","DENY");
				_res.setHeader("Referrer-Policy","no-referrer");
				_res.setHeader("X-Robots-Tag","noindex, nofollow");
				req.url = "/" + page + "/index.html" + (query ? "?" + query : "");
			}
		}
		next();
	});
}

export default defineConfig({
	server: {
		fs: { deny: [".env", ".env.*", ".dev.vars", ".dev.vars.*", "*.{crt,pem}", "**/.git/**"] },
	},
	plugins: [giftPage(), react(), {
		name: "unseal-no-script",
		transformIndexHtml(html,ctx) {
			if (ctx.path==="/404.html") return html;
			return html.replace("<body>",`<body><noscript>
				<style>body > :not(noscript) {display:none!important} body {min-height:100svh;padding:10vh 8vw;text-align:center}</style>
				<h1>Unseal</h1><p>Please enable JavaScript and reload this page to use Unseal.</p>
			</noscript>`);
		},
	}, {
		name: "unseal-shells",
		configureServer: serveShell,
		configurePreviewServer: serveShell,
	}],
	build: {
		rollupOptions: {
			input: {
				main: resolve(__dirname, "index.html"),
				notFound: resolve(__dirname, "404.html"),
				app: resolve(__dirname, "app/index.html"),
				auth: resolve(__dirname, "auth/index.html"),
				preview: resolve(__dirname, "preview/index.html"),
				recipient: resolve(__dirname, "g/index.html"),
				join: resolve(__dirname, "join/index.html"),
			},
		},
	},
});
