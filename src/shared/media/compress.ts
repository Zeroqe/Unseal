function encode(canvas: HTMLCanvasElement, type: string, quality: number) {
	return new Promise<Blob | null>(resolve => canvas.toBlob(resolve, type, quality));
}

export async function compress(file: File) {
	if (!["image/jpeg","image/png","image/webp"].includes(file.type))
		throw Error("Choose a JPEG, PNG or WebP photo.");
	if (file.size > 15 * 1024 * 1024) throw Error("Choose a photo smaller than 15 MB.");
	const head = new DataView(await file.slice(0,12).arrayBuffer());
	const matches = head.byteLength === 12 && (
		(file.type === "image/webp" && head.getUint32(0) === 0x52494646 && head.getUint32(8) === 0x57454250) ||
		(file.type === "image/png" && head.getUint32(0) === 0x89504e47 && head.getUint32(4) === 0x0d0a1a0a) ||
		(file.type === "image/jpeg" && head.getUint16(0) === 0xffd8)
	);
	if (!matches) throw Error("The file does not match its image format.");
	const bitmap = await createImageBitmap(file, { imageOrientation:"from-image" }).catch(() => {
		throw Error("This photo couldn’t be read. Try another image.");
	});
	const canvas = document.createElement("canvas");
	try {
		const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
		canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
		canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
		const ctx = canvas.getContext("2d");
		if (!ctx) throw Error("This browser couldn’t resize the photo.");
		ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
		for (const type of ["image/webp", "image/jpeg"]) {
			if (type === "image/jpeg") {
				ctx.globalCompositeOperation = "destination-over";
				ctx.fillStyle = "#fff";
				ctx.fillRect(0,0,canvas.width,canvas.height);
			}
			for (const quality of [0.82,0.72,0.60,0.48]) {
				const blob = await encode(canvas,type,quality);
				if (!blob || blob.type !== type) break;
				if (blob.size <= 2097152) return blob;
			}
		}
		throw Error("Couldn’t compress this photo to 2 MB. Try a smaller image.");
	} finally {
		bitmap.close();
		canvas.width = canvas.height = 0;
	}
}
