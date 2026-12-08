import healthHandler from '../../api/health.js';
import { toNetlify } from '../../api/_lib/netlify.js';

export const handler = toNetlify(healthHandler);
