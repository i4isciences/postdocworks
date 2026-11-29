import type { Metadata } from "next";
import { Settings } from "@/components/app/Account";

export const metadata: Metadata = { title: "Settings | Doc2Postdoc" };

export default function Page() {
  return <Settings />;
}
