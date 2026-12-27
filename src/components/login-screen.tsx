import { LoginBackdrop } from "@/components/decor";
import { getAdminSettings } from "@/server/admin-settings";

/** Frame of the pages before signing in. Without the database they stay usable, only undecorated. */
export async function LoginScreen({ children }: { children: React.ReactNode }) {
  const allowed = await getAdminSettings().then(
    ({ seasonDecor, holidayDecor }) => ({ seasons: seasonDecor, holidays: holidayDecor }),
    () => ({ seasons: false, holidays: false }),
  );
  return <LoginBackdrop allowed={allowed}>{children}</LoginBackdrop>;
}
