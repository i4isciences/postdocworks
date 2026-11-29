import { redirect } from "next/navigation";
import { requireDoc2PostdocUser } from "@/lib/doc2postdoc/server";

export default async function Page() {
  const { user } = await requireDoc2PostdocUser();
  redirect(user ? "/dashboard/endorsements" : "/signin?next=/dashboard/endorsements");
}
