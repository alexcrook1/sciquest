import { route } from '../lib/http.js';
import { board } from '../lib/game.js';
export default route(({ id }) => board(id));
