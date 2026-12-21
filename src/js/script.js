import "../sass/style.scss";
import { mountGiftPlayer } from "./player/mount.js";
import { localAdapter } from "./player/adapters/local.js";

const player = mountGiftPlayer(document.body, localAdapter());
if (import.meta.hot) import.meta.hot.dispose(() => player.destroy());
