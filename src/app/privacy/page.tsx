import { redirect } from "next/navigation";
import { LOHNLAB_PRIVACY_URL } from "@/brand/links";

/** Old in-app privacy address. Datenschutz lives on lohnlab.de. */
export default function PrivacyPage() {
  redirect(LOHNLAB_PRIVACY_URL);
}
