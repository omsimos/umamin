import { userTable } from "@umamin/db/schema/user";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { hasUmaminPro, PRO_REQUIRED_ERROR, PRO_THEMES } from "../../lib/pro";
import { action } from "../../server-lib/action";
import { ctxDb } from "./_shared";

const themeSchema = z.object({
  theme: z.enum(PRO_THEMES).nullable(),
});

// Equips a profile theme (Pro cosmetic). Setting one re-checks the Pro
// horizon server-side; CLEARING is always allowed — a lapsed Pro must be able
// to remove a stored preference. The render path re-checks entitlement anyway
// (activeProTheme), so this gate is about not accepting writes it would never
// show, not about trusting the client.
export const updateProfileThemeHandler = action(
  {
    schema: themeSchema,
    auth: "user",
    rateLimit: {
      name: "write",
      key: ({ session }) => `protheme:${session.userId}`,
    },
  },
  async ({ theme }, { user, c }) => {
    if (theme && !hasUmaminPro(user.proUntil)) {
      return { error: PRO_REQUIRED_ERROR };
    }

    await ctxDb(c)
      .update(userTable)
      .set({ profileTheme: theme })
      .where(eq(userTable.id, user.id));

    return { success: true as const, theme };
  },
);
