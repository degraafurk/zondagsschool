import { redirect } from "next/navigation";
import ClassroomWorkspace, { type ClassInfo, type Season } from "./classroom";
import { createClient } from "@/lib/supabase/server";

export default async function HomePage() {
  const supabase = await createClient();
  const { data: claimsData } = await supabase.auth.getClaims();
  const userId = claimsData?.claims?.sub;
  if (typeof userId !== "string") redirect("/login");

  const { data: profile } = await supabase.from("profiles").select("id,full_name,email,role,is_active").eq("id", userId).maybeSingle();
  if (!profile?.is_active) redirect("/pending");

  let season: Season | null = null;
  let assignedClasses: ClassInfo[] = [];
  if (profile.role === "admin") {
    const [{ data: activeSeason }, { data }] = await Promise.all([
      supabase.from("seasons").select("id,name,start_date,end_date").eq("is_active", true).maybeSingle(),
      supabase.from("classes").select("id,display_name,grade,school_id,schools(name)").eq("is_active", true).order("grade"),
    ]);
    season = activeSeason;
    assignedClasses = (data ?? []) as unknown as ClassInfo[];
  } else {
    const [{ data: activeSeason }, { data: teacherAssignments }] = await Promise.all([
      supabase.from("seasons").select("id,name,start_date,end_date").eq("is_active", true).maybeSingle(),
      supabase.from("class_teachers").select("class_id").eq("teacher_id", profile.id),
    ]);
    season = activeSeason;
    const assignedClassIds = (teacherAssignments ?? []).map((assignment) => assignment.class_id);
    if (assignedClassIds.length) {
      const { data } = await supabase.from("classes").select("id,display_name,grade,school_id,schools(name)").eq("is_active", true).in("id", assignedClassIds).order("grade");
      assignedClasses = (data ?? []) as unknown as ClassInfo[];
    }
  }
  return <ClassroomWorkspace profile={{ id: profile.id, full_name: profile.full_name, email: profile.email, role: profile.role }} season={season as Season | null} classes={assignedClasses}/>;
}
