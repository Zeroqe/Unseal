import { getNeonClient } from "../neon/client";

export type Photo = {
	mediaId: string; width: number; height: number; altText: string; previewUrl: string;
};

async function send<T>(path: string, method: string, value?: Blob | object): Promise<T> {
	const token = (await getNeonClient().auth.getSession()).data?.session.token;
	if (!token) throw Error("Please sign in again.");
	const headers = new Headers({Authorization:"Bearer " + token});
	if (value && !(value instanceof Blob)) headers.set("Content-Type","application/json");
	const response = await fetch("/api/v1/" + path, {
		method, headers, body:value instanceof Blob ? value : JSON.stringify(value),
		cache:"no-store", signal:AbortSignal.timeout(45000),
	}).catch(() => { throw Error("Connection interrupted. Please try again."); });
	const result = await response.json().catch(() => null);
	if (!response.ok || !result) throw Error(result?.error || "Photo service unavailable. Please try again.");
	return result;
}

const path = (gift: string, card: string) => "gifts/" + gift + "/cards/" + card + "/photo";
export const readPhoto = (id: string) => send<Photo>("media/" + id + "/url","GET");
export const uploadPhoto = (gift: string, card: string, file: Blob | {copyFrom:string}) =>
	send<Photo>(path(gift,card),"POST",file);
export const removePhoto = (gift: string, card: string) => send(path(gift,card),"DELETE");
export const changeAlt = (gift: string, card: string, mediaId: string, altText: string) =>
	send(path(gift,card),"PATCH",{mediaId,altText});
export const readDeckMedia = (id:string) => send<(Photo & {id:string})[]>("gifts/"+id+"/media","GET");
