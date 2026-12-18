import { redirect } from "next/navigation";

export default function DogsIndex() {
  redirect("/app/discover");
}