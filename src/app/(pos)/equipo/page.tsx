import { redirect } from "next/navigation";
import { TeamScreen } from "@/features/team/components/team-screen";
import { getCurrentSession } from "@/features/session/service";

export default async function TeamPage() {
  const session = await getCurrentSession();
  if (!session) redirect("/iniciar-sesion");
  if (session.role !== "encargado") redirect("/");
  return <TeamScreen currentStaffId={session.staffId} />;
}
