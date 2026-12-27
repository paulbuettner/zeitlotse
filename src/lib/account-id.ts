import { z } from "zod";

/** Id of an account. Not z.uuid(): the first installations gave their administrator plain random bytes, which it refuses. */
export const accountIdSchema = z.guid();
