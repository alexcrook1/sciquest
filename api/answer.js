import { route } from '../lib/http.js';
import { submitAnswer } from '../lib/game.js';
export default route(({ id, body }) => submitAnswer(id, body.choice));
