// src\app\dashboard\edit-profile\[id]\ProfilePage.tsx

/* eslint-disable @typescript-eslint/no-explicit-any */
"use client";

import { useState } from "react";
import { motion } from "framer-motion";
import { Card, CardContent } from "@/components/ui/card";
import { useSession } from "next-auth/react";
import { toast } from "sonner";
import { ProfileHeader } from "@/modules/profile/components/edit/ProfileHeader";
import { PersonalInfoSection } from "@/modules/profile/components/edit/PersonalInfoSection";
import { ProfessionalInfoSection } from "@/modules/profile/components/edit/ProfessionalInfoSection";
import { PhotoGallerySection } from "@/modules/profile/components/edit/PhotoGallerySection";
import { useProfile } from "@/modules/profile/hooks/useProfile";
import { userProfileSchema } from "@/modules/profile/validations/profile";
import { updateUserProfile } from "@/modules/profile/actions/update";

const containerVariants = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, transition: { staggerChildren: 0.2 } },
};

export default function ProfilePage({ params }: { params: { id: string } }) {
  const {
    profile,
    setProfile,
    onboarding,
    isProfessional,
    professionalId,
    loading,
  } = useProfile(params.id);
  const { data: session, update } = useSession();

  const [isEditing, setIsEditing] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  const ownProfile = session?.user?.id === profile?.id;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setUpdating(true);
    setFormErrors({});

    const form = new FormData(e.currentTarget as HTMLFormElement);
    const payloadData = {
      firstName: form.get("firstName")?.toString().trim() || "",
      lastName: form.get("lastName")?.toString().trim() || "",
      phoneNumber: form.get("phoneNumber")?.toString().trim() || "",
      location: form.get("location")?.toString().trim() || undefined,
      location2: form.get("location2")?.toString().trim() || undefined,
      biography: form.get("biography")?.toString() || undefined,
      relationshipStatus: form.get("relationshipStatus")?.toString() || undefined,
      orientation: form.get("orientation")?.toString() || undefined,
      height: form.get("height")?.toString() || undefined,
      ethnicity: form.get("ethnicity")?.toString() || undefined,
      zodiacSign: form.get("zodiacSign")?.toString() || undefined,
      favoriteColor: form.get("favoriteColor")?.toString() || undefined,
      favoriteMedia: form.get("favoriteMedia")?.toString() || undefined,
      petOwnership: form.get("petOwnership")?.toString() || undefined,
    };

    const parsed = userProfileSchema.safeParse(payloadData);

    if (!parsed.success) {
      const fieldErrors: Record<string, string> = {};
      for (const [key, val] of Object.entries(parsed.error.flatten().fieldErrors)) {
        if (val && val.length > 0) fieldErrors[key] = val[0];
      }
      setFormErrors(fieldErrors);
      toast.error("Please fix the errors");
      setUpdating(false);
      return;
    }

    try {
      // 1. Upload image if changed
      let imageUrl = profile?.profileImage ?? null;
      if (selectedFile) {
        const imgForm = new FormData();
        imgForm.append("file", selectedFile);
        const uploadRes = await fetch("/api/users/upload", {
          method: "POST",
          body: imgForm,
          credentials: "include",
        });
        if (!uploadRes.ok) throw new Error("Image upload failed");
        const { url } = await uploadRes.json();
        imageUrl = url;
      }

      // 2. Update profile
      const payload = {
        firstName: form.get("firstName")?.toString().trim(),
        lastName: form.get("lastName")?.toString().trim(),
        name: `${form.get("firstName")} ${form.get("lastName")}`.trim(),
        phoneNumber: form.get("phoneNumber")?.toString().trim(),
        location: form.get("location")?.toString().trim() || null,
        location2: form.get("location2")?.toString().trim() || null,
        timezone: form.get("timezone")?.toString() || null,
        biography: form.get("biography")?.toString() || null,
        relationshipStatus: form.get("relationshipStatus")?.toString() || null,
        orientation: form.get("orientation")?.toString() || null,
        height: form.get("height")?.toString() || null,
        ethnicity: form.get("ethnicity")?.toString() || null,
        zodiacSign: form.get("zodiacSign")?.toString() || null,
        favoriteColor: form.get("favoriteColor")?.toString() || null,
        favoriteMedia: form.get("favoriteMedia")?.toString() || null,
        petOwnership: form.get("petOwnership")?.toString() || null,
        ...(imageUrl && { profileImage: imageUrl }),
      };

      if (!profile?.id) throw new Error("Profile ID missing");
      
      const res = await updateUserProfile(payload, profile.id);

      if (!res.success) {
        throw new Error(res.error || "Update failed");
      }

      // Update local state + session
      setProfile((prev) => (prev ? { ...prev, ...payload } : prev));
      await update({
        // this comes from useSession()
        user: {
          ...session?.user,
          name: payload.name,
          image: imageUrl,
        },
      });

      toast.success("Profile updated successfully");
      setIsEditing(false);
      setSelectedFile(null);
    } catch (err: any) {
      toast.error(err.message || "Something went wrong");
    } finally {
      setUpdating(false);
    }
  };

  if (loading) return <div className="p-8 text-center">Loading...</div>;
  if (!profile)
    return (
      <div className="p-8 text-center text-red-500">Profile not found</div>
    );

  return (
    <motion.div
      className="p-4 space-y-6 max-w-7xl mx-auto"
      variants={containerVariants}
      initial="hidden"
      animate="visible"
    >
      <ProfileHeader
        profile={profile}
        isProfessional={isProfessional}
        ownProfile={ownProfile}
        onboardingStep={onboarding?.step}
        professionalId={professionalId}
      />

      {ownProfile && profile && (
        <PhotoGallerySection
          userId={profile.id}
          initialPhotos={profile.photos || []}
        />
      )}

      <div className="flex gap-6 flex-col lg:flex-row">
        <Card className="flex-1">
          <CardContent className="pt-6">
            <PersonalInfoSection
              profile={profile}
              setProfile={setProfile}
              isEditing={isEditing}
              setIsEditing={setIsEditing}
              updating={updating}
              selectedFile={selectedFile}
              setSelectedFile={setSelectedFile}
              formErrors={formErrors}
              handleSubmit={handleSubmit}
            />
          </CardContent>
        </Card>

        {isProfessional && (
          <Card className="flex-1">
            <CardContent className="pt-6">
              <ProfessionalInfoSection
                profile={profile}
                setProfile={setProfile}
                professionalId={professionalId!}
              />
            </CardContent>
          </Card>
        )}
      </div>
    </motion.div>
  );
}
