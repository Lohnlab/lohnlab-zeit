"use server";

import { redirect } from "next/navigation";
import { afterSignIn } from "@/lib/auth/after-sign-in";
import { passwordSignInAllowed } from "@/lib/auth/password-sign-in";
import { createServerSupabase } from "@/lib/supabase/server";

export type PasswordSignInState = { error: string | null };
export type UpdatePasswordState = { error: string | null };

/** Password sign-in. Refused unless passwordSignInAllowed() is true. */
export async function signInWithPassword(
  _previous: PasswordSignInState,
  formData: FormData,
): Promise<PasswordSignInState> {
  if (!passwordSignInAllowed()) {
    return { error: "Die Passwort-Anmeldung ist ausgeschaltet." };
  }

  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = String(formData.get("next") ?? "");
  if (!email || !password) return { error: "Bitte E-Mail und Passwort eingeben." };

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error || !data.user) return { error: "E-Mail oder Passwort stimmen nicht." };

  const destination = await afterSignIn(supabase, data.user.id, next);
  redirect(destination);
}

/** Sets a new password after the recovery link created a session. */
export async function updatePassword(
  _previous: UpdatePasswordState,
  formData: FormData,
): Promise<UpdatePasswordState> {
  const password = String(formData.get("password") ?? "");
  const confirm = String(formData.get("confirm") ?? "");
  if (password.length < 8) {
    return { error: "Das Passwort braucht mindestens 8 Zeichen." };
  }
  if (password !== confirm) {
    return { error: "Die Passwörter stimmen nicht überein." };
  }

  const supabase = await createServerSupabase();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { error: "Die Sitzung ist abgelaufen. Bitte den Link erneut anfordern." };

  const { error } = await supabase.auth.updateUser({ password });
  if (error) return { error: "Das Passwort konnte nicht gespeichert werden. Bitte erneut versuchen." };

  const destination = await afterSignIn(supabase, user.id, null);
  redirect(destination);
}
