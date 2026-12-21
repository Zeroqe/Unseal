import gift from "../../data/gift.json";

const photos = import.meta.glob("../../img/photos/**/*.webp", {
	eager: true, query: "?url", import: "default",
});

export function photoUrl(key) {
	return photos["../../img/photos/" + key];
}

export default gift;
