// src/app/dashboard/profile/[id]/loading.tsx
import ProfileSkeleton from "@/modules/profile/components/view/ProfileSkeleton";

export default function ProfileLoading() {
  return (
    <div className="container mx-auto px-4 py-8">
      <ProfileSkeleton />
    </div>
  );
}
