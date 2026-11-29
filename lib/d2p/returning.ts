import "server-only";
import { cookies } from "next/headers";

// Lets the "Sign in" buttons choose between the sign-in and sign-up pages. It only says "this browser has been
// signed in to Doc2Postdoc before": no name, email or ID. Set only when a sign-in succeeds, kept after log out.
const NAME = "d2p_member";

export async function rememberMember() {
  (await cookies()).set(NAME, "1", { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 365 * 24 * 60 * 60 });
}

export const hasSignedInBefore = async () => (await cookies()).get(NAME)?.value === "1";
