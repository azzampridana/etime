import { redirect } from "next/navigation";
import { requirePageUser } from "@/lib/authorization/page-access";
import { getMyUserInformation } from "@/services/user-information.service";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import type { UserInformationDto } from "@/mappers/user-information.mapper";

export const dynamic = "force-dynamic";

const statusStyles = {
  ACTIVE: "bg-green-100 text-green-800 dark:bg-green-950 dark:text-green-300",
  INACTIVE: "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300",
  RESIGNED: "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300",
  TERMINATED: "bg-muted text-muted-foreground",
};
function InformationCard({ title, fields }: { title: string; fields: UserInformationDto["personal"] }) {
  return <Card><CardHeader><CardTitle>{title}</CardTitle></CardHeader><CardContent>
    <dl className="grid grid-cols-1 gap-x-6 gap-y-5 sm:grid-cols-2">
      {fields.map(field => <div key={field.label} className="min-w-0"><dt className="text-xs font-medium text-muted-foreground">{field.label}</dt><dd className="mt-1 whitespace-pre-wrap text-sm [overflow-wrap:anywhere]">{field.value}</dd></div>)}
    </dl>
  </CardContent></Card>;
}
export default async function UserInformationPage() {
  const user = await requirePageUser();
  if (user.role !== "USER") redirect("/admin");
  const profile = await getMyUserInformation();
  const words = profile?.fullName.trim().split(/\s+/).filter(Boolean) ?? [];
  const initials = [words[0], ...(words.length > 1 ? [words[words.length - 1]] : [])].map(word => Array.from(word ?? "")[0] ?? "").join("").toLocaleUpperCase("en") || "?";
  return <div className="space-y-5">
    <header><h1 className="text-xl font-semibold">User Information</h1><p className="mt-1 text-sm text-muted-foreground">View your personal and employment details.</p></header>
    {!profile ? <Card><CardContent className="p-5 text-sm text-muted-foreground">Your employee information is not available yet. Please contact your administrator.</CardContent></Card> : <>
      <Card><CardContent className="flex items-start gap-3 p-5">
        <span aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-muted font-semibold text-foreground">{initials}</span>
        <div className="min-w-0 flex-1 space-y-1 [overflow-wrap:anywhere]"><h2 className="text-lg font-semibold">{profile.fullName}</h2><p className="text-sm text-muted-foreground">{profile.jobTitle}</p><p className="text-xs text-muted-foreground">Employee Number: {profile.employeeNumber}</p><span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${statusStyles[profile.employmentStatus]}`}>{profile.employmentStatusLabel}</span></div>
      </CardContent></Card>
      <InformationCard title="Personal Information" fields={profile.personal} />
      <InformationCard title="Employment Information" fields={profile.employment} />
    </>}
    <p className="text-sm text-muted-foreground">This information is read-only. Please contact your administrator for any changes.</p>
  </div>;
}
