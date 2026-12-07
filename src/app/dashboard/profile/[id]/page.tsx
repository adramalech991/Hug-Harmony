import { notFound } from "next/navigation";
import { getProfileById, recordProfileVisit } from "@/modules/profile/services/profiles";
import { ProfileClient } from "@/modules/profile/components/view/ProfileClient";
import { auth } from "@/modules/auth/lib/session";
import prisma from "@/lib/prisma";

interface ProfilePageProps {
  params: Promise<{ id: string }>;
}

export default async function ProfilePage({ params }: ProfilePageProps) {
  const { id } = await params;
  const session = await auth();
  
  if (!session?.user?.id) {
    return null; // Handled by middleware
  }
  
  // Fetch the profile
  const profile = await getProfileById(id);
  
  if (!profile) {
    notFound();
  }
  
  // Record the profile visit (fire and forget)
  recordProfileVisit(session.user.id, profile.id, profile.type).catch(
    (err) => console.error("Failed to record profile visit:", err)
  );

  // Check if current user has blocked this profile
  let initialIsBlocked = false;
  if (session.user.id && profile.id) {
    const block = await prisma.block.findFirst({
      where: {
        blockerId: session.user.id,
        blockedId: profile.id,
      },
    });
    initialIsBlocked = !!block;
  }

  return (
    <ProfileClient 
      profile={profile} 
      initialIsBlocked={initialIsBlocked} 
    />
  );
}
