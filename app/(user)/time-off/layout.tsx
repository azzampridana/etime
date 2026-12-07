import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/authorization/page-access";
import { NotificationProvider } from "@/components/shared/notification-provider";
export default async function Layout({ children }: { children: React.ReactNode }) {
  const actor = await requirePageUser();
  if (actor.role !== "USER") redirect("/admin");
  return <NotificationProvider>{children}</NotificationProvider>;
}
