import addBonusHandler from '../../api/user/add-bonus.js';
import { toNetlify } from '../../api/_lib/netlify.js';

export const handler = toNetlify(addBonusHandler);
