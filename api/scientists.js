import { route } from '../lib/http.js';
import { listScientists } from '../lib/game.js';
export default route(async () => ({ scientists: await listScientists() }), { pupil: false });
