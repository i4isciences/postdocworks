import type { Metadata } from "next";
import { Peerhello } from "@/components/app/Peerhello";

export const metadata: Metadata = { title: "Peerhello | Doc2Postdoc" };

export default function Page() {
  return <Peerhello />;
}
