import type { Metadata } from "next";
import { Eyewee } from "@/components/app/Eyewee";
import { eyeweeUrl } from "@/lib/eyewee/link";

export const metadata: Metadata = { title: "eyewee | Doc2Postdoc" };

export default function Page() {
  return <Eyewee available={Boolean(eyeweeUrl())} />;
}
