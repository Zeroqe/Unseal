import { gsap } from "gsap";
import copy from "../../data/album.json";
import { externalUrl } from "../../shared/validation/links";
import { reducedMotion } from "../utils/motion.js";
import "../../sass/blocks/_album.scss";

function node(tag, name, text) {
	const el = document.createElement(tag);
	if (name) el.className = "album__" + name;
	if (text) el.textContent = text;
	return el;
}
function button(name, text, click) {
	const el = node("button", name, text);
	el.type = "button";
	el.onclick = click;
	return el;
}

export function createAlbum(root, gift, cards, target, refresh, effects, options) {
	const {signal} = effects;
	const host = node("section");
	host.className = "album";
	root.querySelector("main").append(host);
	const large = cards.length >= 6;
	let index = Math.max(0,cards.findIndex(c=>c.id===target));
	let board = false, fromBoard = false, scroll = 0, pending, animation, touch;
	const reader = button("tab",copy.reader,()=>show(index));
	const all = button("tab",copy.board,()=>overview());
	const modes = node("nav","modes");
	modes.append(reader,all);
	if (large) host.append(modes);
	const view = node("div","view");
	host.append(view);
	const search = node("input","search");
	search.type="search";
	search.placeholder=copy.search;
	search.setAttribute("aria-label",copy.search);
	const author = c => c.author_name?.trim() || (c.source==="collaborator" ? copy.anonymous : gift.sender.name?.trim() || copy.anonymous);

	// Coalesce simultaneous failures. An old lazy image may already have a newer URL.
	async function renew() {
		if (!pending) pending = refresh().then(urls=>{
			const byId = new Map(urls.map(item=>[item.id,item.previewUrl]));
			for (const c of cards) if (c.photo && byId.has(c.id)) c.photo.previewUrl=byId.get(c.id);
		}).finally(()=>{pending=undefined;});
		return pending;
	}
	function photo(card) {
		const frame = node("span","photo");
		frame.style.setProperty("--image-ratio",String(card.photo.width/card.photo.height));
		const img = new Image();
		img.loading="lazy";
		img.decoding="async";
		img.referrerPolicy="no-referrer";
		img.alt=card.photo.altText || card.title || copy.photo;
		let retried=false;
		function missing() { frame.replaceChildren(copy.missing); }
		function load() {
			const url=externalUrl(card.photo.previewUrl);
			if (!url) return missing();
			img.src=url.href;
		}
		img.onload=()=>{img.style.opacity="1";};
		img.onerror=async()=>{
			if (signal.aborted || !img.isConnected) return;
			if (retried || !refresh) return missing();
			retried=true;
			try {
				if (img.src===card.photo.previewUrl) await renew();
				if (!signal.aborted && img.isConnected) load();
			} catch (error) {
				if (error.message==="410" && !signal.aborted) options.onError?.(error);
				else missing();
			}
		};
		frame.append(img);
		load();
		return frame;
	}
	function switchMode(grid) {
		board=grid;
		reader.setAttribute("aria-pressed",String(!grid));
		all.setAttribute("aria-pressed",String(grid));
		animation?.kill();
		view.replaceChildren();
	}
	function turn(step) {
		if (index+step<0 || index+step>=cards.length) return;
		effects.playSound("paper");
		show(index+step);
	}
	function show(next, updating=false) {
		const direction=Math.sign(next-index);
		index=next;
		switchMode(false);
		const card=cards[index];
		const page=node("article","page");
		page.tabIndex=-1;
		if (card.photo) page.append(photo(card));
		if (card.title?.trim()) page.append(node("h1","title",card.title));
		if (card.text?.trim()) page.append(node("p","text",card.text));
		for (const link of card.links ?? []) {
			const url=externalUrl(link.url);
			if (!url || !link.label.trim()) continue;
			const a=node("a","link",link.label+" ↗");
			a.href=url.href;
			a.target="_blank";
			a.rel="noopener noreferrer";
			page.append(a);
		}
		const signature=node("footer","signature");
		if (gift.content.signatureLabel) signature.append(node("small",null,gift.content.signatureLabel));
		signature.append(node("span",null,author(card)));
		page.append(signature);
		view.append(page);
		const nav=node("nav","nav");
		const prev=button("prev","←  "+copy.prev,()=>turn(-1));
		const forward=button("next",copy.next+"  →",()=>turn(1));
		prev.disabled=!index;
		forward.disabled=index===cards.length-1;
		const position=button("position",(index+1)+" / "+cards.length,()=>show(0));
		position.title=copy.first;
		position.setAttribute("aria-label",position.textContent+" · "+copy.first);
		const line=node("span","progress");
		line.style.setProperty("--read",(index+1)/cards.length);
		position.append(line);
		if (cards.length>1) nav.append(prev,position,forward);
		else nav.append(position);
		view.append(nav);
		if (index===cards.length-1 && gift.content.completionText) view.append(node("p","final",gift.content.completionText));
		root.querySelector(".announcement").textContent=position.textContent+" · "+author(card);
		if (updating) return;
		window.scrollTo(0,0);
		if (!options.preview || document.hasFocus()) page.focus({preventScroll:true});
		if (!reducedMotion.matches) animation=gsap.from(page,{opacity:0,x:direction*18,y:direction?0:12,duration:.32,ease:"power2.out"});
	}
	function overview(restore=false) {
		switchMode(true);
		const grid=node("div","grid");
		const clear=button("clear",copy.clear,()=>{search.value="";filter();search.focus();});
		function filter() {
			const query=search.value.trim().toLowerCase();
			clear.hidden=!query;
			let found=0;
			for (const item of grid.children) {
				item.hidden=!item.dataset.search.includes(query);
				if (!item.hidden) found++;
			}
			empty.hidden=!!found;
		}
		if (cards.length>=8) {
			const bar=node("div","bar");
			search.oninput=filter;
			bar.append(search,clear);
			view.append(bar);
		}
		const empty=node("p","empty",copy.empty);
		cards.forEach((card,i)=>{
			const item=button("tile","",()=>{scroll=window.scrollY;fromBoard=true;show(i);});
			item.dataset.search=[author(card),card.title,card.text].join(" ").toLowerCase();
			if (card.photo) item.append(photo(card));
			const body=node("span","summary");
			body.append(node("small","number",copy.note+" "+String(i+1).padStart(2,"0")));
			body.append(node("strong","author",author(card)));
			if (card.title || card.text) body.append(node("span","excerpt",card.title || card.text));
			item.append(body);
			grid.append(item);
		});
		filter();
		view.append(empty,grid);
		window.scrollTo(0,restore?scroll:0);
		if (restore) grid.children[index]?.focus({preventScroll:true});
		fromBoard=false;
	}
	window.addEventListener("keydown",event=>{
		if (board || event.altKey || event.ctrlKey || event.metaKey) return;
		if (event.key==="ArrowLeft") turn(-1);
		else if (event.key==="ArrowRight") turn(1);
		else if (event.key==="Escape" && fromBoard) overview(true);
		else return;
		event.preventDefault();
	},{signal,capture:true});
	view.addEventListener("touchstart",e=>{touch=e.touches.length===1 ? e.touches[0] : null;},{signal,passive:true});
	view.addEventListener("touchend",e=>{
		if (!touch || board) return;
		const dx=e.changedTouches[0].clientX-touch.clientX;
		const dy=e.changedTouches[0].clientY-touch.clientY;
		touch=null;
		if (Math.abs(dx)>48 && Math.abs(dx)>Math.abs(dy)*1.5) turn(dx<0?1:-1);
	},{signal,passive:true});
	signal.addEventListener("abort",()=>animation?.kill(),{once:true});
	show(index);
	return {update(next) {
		if (!next) return;
		cards=next;
		if (board) { scroll=window.scrollY; overview(true); }
		else show(index,true);
	}};
}

createAlbum.count = (letter,total)=>{
	const intro=letter.querySelector(".gift__intro");
	let count=intro.querySelector(".note-count");
	if (!count) {
		count=document.createElement("p");
		count.className="note-count";
		intro.append(count);
	}
	count.textContent=total===1?copy.one:copy.many.replace("{count}",total);
};
