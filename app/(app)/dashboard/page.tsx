import type { Metadata } from "next";
import { Today } from "@/components/app/Today";

export const metadata: Metadata = { title: "Today | Doc2Postdoc" };

export default function Page() {
  return <Today />;
}
