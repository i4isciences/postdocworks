import type { Metadata } from "next";
import { Endorsements } from "@/components/app/Endorsements";

export const metadata: Metadata = { title: "Endorsements | Doc2Postdoc" };

export default function Page() {
  return <Endorsements />;
}
