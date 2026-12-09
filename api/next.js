import { route } from '../lib/http.js';
import { nextQuestion } from '../lib/game.js';
export default route(({ id }) => nextQuestion(id));
