import type { Metadata } from "next";
import { Plan } from "@/components/app/Account";

export const metadata: Metadata = { title: "Plan and billing | Doc2Postdoc" };

export default function Page() {
  return <Plan />;
}
