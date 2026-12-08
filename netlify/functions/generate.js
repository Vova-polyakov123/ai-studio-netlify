import generateHandler from '../../api/generate.js';
import { toNetlify } from '../../api/_lib/netlify.js';

export const handler = toNetlify(generateHandler);
