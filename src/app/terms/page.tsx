import { redirect } from "next/navigation";
import { LOHNLAB_IMPRINT_URL } from "@/brand/links";

/** Old in-app terms address. The legal notice lives on lohnlab.de. */
export default function TermsPage() {
  redirect(LOHNLAB_IMPRINT_URL);
}
