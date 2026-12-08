import bonusHandler from '../../api/user/bonus.js';
import { toNetlify } from '../../api/_lib/netlify.js';

export const handler = toNetlify(bonusHandler);
