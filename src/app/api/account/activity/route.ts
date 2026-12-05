import { api } from '@/lib/http';
import { recentActivity } from '@/lib/db/repos/account';

/** The signed-in person's own recent sign-ins and exports. */
export const GET = api(async ({ db, actorId }) => ({ activity: await recentActivity(db, actorId) }));
