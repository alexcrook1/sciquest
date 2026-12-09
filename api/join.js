import { route } from '../lib/http.js';
import { join } from '../lib/game.js';
export default route(({ body }) => join(String(body.id || '')), { pupil: false });
