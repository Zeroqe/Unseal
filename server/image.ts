const limit = 2 * 1024 * 1024;

export async function readPhoto(request: Request) {
	if (!request.body || Number(request.headers.get("content-length")) > limit) return null;
	const mime = request.headers.get("content-type")?.split(";")[0].toLowerCase();
	if (!mime || !["image/webp","image/jpeg","image/png"].includes(mime)) return null;
	const reader = request.body.getReader();
	const buffer = new Uint8Array(limit);
	let size = 0;
	for (;;) {
		const {value, done} = await reader.read();
		if (done) break;
		if (size + value.length > limit) {
			await reader.cancel();
			return null;
		}
		buffer.set(value, size);
		size += value.length;
	}
	const bytes = buffer.buffer.slice(0, size);
	const dimensions = inspectImage(bytes, mime);
	return dimensions && { bytes, mime, ...dimensions };
}

// Validate container structure and dimensions without decoding pixels on a Worker.
export function inspectImage(bytes: ArrayBuffer, mime: string) {
	const n = bytes.byteLength;
	if (n < 24 || n > limit) return null;
	const view = new DataView(bytes);
	const u8 = (i: number) => view.getUint8(i);
	const u16 = (i: number) => view.getUint16(i,true);
	const u24 = (i: number) => u16(i) + (u8(i+2) << 16);
	const tag = (i: number) => String.fromCharCode(u8(i),u8(i+1),u8(i+2),u8(i+3));
	const valid = (width: number, height: number) =>
		width > 0 && width <= 4096 && height > 0 && height <= 4096 ? {width,height} : null;

	if (mime === "image/png" && n >= 57 && view.getUint32(0) === 0x89504e47 &&
		view.getUint32(4) === 0x0d0a1a0a && view.getUint32(8) === 13 && tag(12) === "IHDR") {
		let pixels = false;
		for (let i=33; i+12<=n;) {
			const len = view.getUint32(i);
			const kind = tag(i+4);
			i += len+12;
			if (kind === "IDAT" && len) pixels = true;
			if (kind === "IEND" && !len && pixels && i === n) return valid(view.getUint32(16),view.getUint32(20));
		}
	}
	if (mime === "image/jpeg" && view.getUint16(0) === 0xffd8 && view.getUint16(n-2) === 0xffd9) {
		let size = null;
		for (let i=2; i+4<n && u8(i) === 255;) {
			if (u8(i+1) === 255) { i++; continue; }
			const marker = u8(i+1);
			const len = view.getUint16(i+2);
			if (len < 2 || i+2+len >= n-2) return null;
			if ([192,193,194].includes(marker) && len >= 11) size = valid(view.getUint16(i+7),view.getUint16(i+5));
			if (marker === 218 && len >= 8) return size;
			i += 2+len;
		}
	}
	if (mime === "image/webp" && tag(0) === "RIFF" && tag(8) === "WEBP" && view.getUint32(4,true) === n-8) {
		let size = null, canvas = null;
		let i = 12;
		while (i+8 <= n) {
			const kind = tag(i);
			const len = view.getUint32(i+4,true);
			const j = i+8;
			i = j+len+(len%2);
			if (i > n) return null;
			if (kind === "VP8X") {
				if (j !== 20 || len !== 10 || (u8(j)&2)) return null;
				canvas = valid(u24(j+4)+1,u24(j+7)+1);
				if (!canvas) return null;
			}
			if (kind === "VP8 " || kind === "VP8L") {
				if (size) return null;
				if (kind === "VP8 " && len > 10 && u24(j+3) === 0x2a019d)
					size = valid(u16(j+6)&16383,u16(j+8)&16383);
				if (kind === "VP8L" && len > 5 && u8(j) === 0x2f)
					size = valid((u16(j+1)&16383)+1,((view.getUint32(j+1,true)>>>14)&16383)+1);
				if (!size || (canvas && (size.width !== canvas.width || size.height !== canvas.height))) return null;
			}
		}
		if (i === n) return size;
	}
	return null;
}
