// src/app/dashboard/profile/[id]/not-found.tsx
import { Button } from "@/components/ui/button";
import { UserX } from "lucide-react";
import Link from "next/link";

export default function ProfileNotFound() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[60vh] text-center px-4">
      <div className="bg-muted/50 p-6 rounded-full mb-6">
        <UserX className="h-12 w-12 text-muted-foreground" />
      </div>
      <h1 className="text-2xl font-bold text-foreground mb-2">Profile Not Found</h1>
      <p className="text-muted-foreground mb-8 max-w-md">
        The profile you are looking for doesn't exist, has been removed, or is currently unavailable.
      </p>
      <Link href="/dashboard">
        <Button>Return to Dashboard</Button>
      </Link>
    </div>
  );
}
