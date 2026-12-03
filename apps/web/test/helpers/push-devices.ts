import { pushDeviceTable } from "@umamin/db/schema/push-device";
import { sessionTable } from "@umamin/db/schema/user";
import type { Db } from "../../src/server-lib/db";
import {
  createSession,
  generateSessionToken,
} from "../../src/server-lib/session";

type Device = Omit<typeof pushDeviceTable.$inferInsert, "sessionId"> & {
  sessionId?: string;
};

// A push_device row needs the session that registered it. Fixtures that don't
// care which session get a fresh one per device, like separate phones.
export async function seedPushDevices(db: Db, devices: Device | Device[]) {
  for (const device of Array.isArray(devices) ? devices : [devices]) {
    const sessionId =
      device.sessionId ??
      (await createSession(db, generateSessionToken(), device.userId)).id;
    await db.insert(pushDeviceTable).values({ ...device, sessionId });
  }
}

// helpers/actions' authed(userId) signs requests in as `sess-<userId>`. The
// register action stores that id on the device, so the row has to exist.
export async function ensureAuthedSession(db: Db, userId: string) {
  await db
    .insert(sessionTable)
    .values({ id: `sess-${userId}`, userId, expiresAt: Date.now() + 1e9 })
    .onConflictDoNothing();
}
