import type { Metadata } from "next";
import { Network } from "@/components/app/Account";

export const metadata: Metadata = { title: "My network | Doc2Postdoc" };

export default function Page() {
  return <Network />;
}
