import type { Metadata } from "next";
import { Landra } from "@/components/app/Landra";

export const metadata: Metadata = { title: "Landra | Doc2Postdoc" };

export default function Page() {
  return <Landra />;
}
