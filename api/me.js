import { route } from '../lib/http.js';
import { profile } from '../lib/game.js';
export default route(({ id }) => profile(id));
