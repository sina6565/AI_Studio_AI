// Cloudflare Pages Function: POST /api/waitlist (see ../../lib/waitlist.js).
import { handleWaitlist } from '../../lib/waitlist.js';
import { openMongoStore } from '../../lib/mongoStore.js';
import { sendWelcome } from '../../lib/welcomeEmail.js';

export const onRequest = ({ request, env }) => handleWaitlist(request, env, { openStore: openMongoStore, sendWelcome });
