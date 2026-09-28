// hooks/useUserProfile.tsx
"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  useMemo,
  ReactNode,
  useCallback,
} from "react";
import { useSession } from "next-auth/react";
import { usePathname } from "next/navigation";
import useSWR from "swr";
import { getUnreadNotificationCount } from "@/actions/notifications"; // <-- Add this import
import { type ProOnboardingStatus } from "@/lib/constants/application-status";

interface Profile {
  id: string;
  name: string;
  email: string;
  avatar: string;
  username?: string | null;
  firstName?: string | null;
  lastName?: string | null;
}

interface UserContextType {
  user: Profile;
  isProfessional: boolean;
  applicationStatus: ProOnboardingStatus | null;
  unreadNotifications: number;
  isLoading: boolean;
  refetch: () => Promise<void>;
}

const UserContext = createContext<UserContextType | null>(null);

export function UserProvider({ children }: { children: ReactNode }) {
  const { data: session, status } = useSession();
  const pathname = usePathname(); // <-- Track current route

  const [profile, setProfile] = useState<Partial<Profile> | null>(null);
  const [isProfessional, setIsProfessional] = useState(false);
  const [applicationStatus, setApplicationStatus] =
    useState<ProOnboardingStatus | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [isLoading, setIsLoading] = useState(true);
  // Poll notifications
  const { data: notifData } = useSWR(
    status === "authenticated" ? "unreadNotifications" : null,
    async () => {
      const res = await getUnreadNotificationCount();
      return res.success ? res.count : 0;
    },
    { refreshInterval: 5000 }
  );

  useEffect(() => {
    if (typeof notifData === "number") {
      setUnreadNotifications(notifData);
    }
  }, [notifData]);

  const fetchUserData = useCallback(async () => {
    if (!session?.user?.id) return;

    try {
      setIsLoading(true);

      const [profileRes, professionalRes] = await Promise.all(
        [
          fetch(`/api/users/${session.user.id}`, {
            cache: "no-store",
            credentials: "include",
          }),
          fetch("/api/professionals/application?me=true", {
            cache: "no-store",
            credentials: "include",
          }),
          fetch("/api/notifications/unread-count", {
            cache: "no-store",
            credentials: "include",
          }),
        ]
      );

      // Handle profile response
      if (profileRes.ok) {
        const data = await profileRes.json();
        setProfile({
          id: data.id,
          name:
            data.firstName && data.lastName
              ? `${data.firstName} ${data.lastName}`
              : data.name,
          firstName: data.firstName,
          lastName: data.lastName,
          email: data.email,
          avatar: data.profileImage,
          username: data.username,
        });
      }

      // Handle professional status response
      if (professionalRes.ok) {
        const data = await professionalRes.json();
        const appStatus = data.status as ProOnboardingStatus | null;

        setIsProfessional(appStatus === "APPROVED");
        setApplicationStatus(appStatus || null);
      } else {
        console.error(
          "Failed to fetch professional status:",
          professionalRes.status
        );
        setIsProfessional(false);
        setApplicationStatus(null);
      }


    } catch (error) {
      console.error("Fetch Error:", error);
      setIsProfessional(false);
      setApplicationStatus(null);
    } finally {
      setIsLoading(false);
    }
  }, [session?.user?.id]);

  // Refetch on authentication change OR route change within dashboard
  useEffect(() => {
    if (status === "authenticated" && pathname.startsWith("/dashboard")) {
      fetchUserData();
    } else if (status === "unauthenticated") {
      setProfile(null);
      setIsProfessional(false);
      setApplicationStatus(null);
      setUnreadNotifications(0);
      setIsLoading(false);
    }
  }, [status, pathname, fetchUserData]); // <-- pathname added as dependency

  const user = useMemo<Profile>(
    () => ({
      id: session?.user?.id || "default-id",
      name: profile?.name || session?.user?.name || "User",
      email: profile?.email || session?.user?.email || "user@example.com",
      avatar:
        profile?.avatar ||
        session?.user?.image ||
        "/assets/images/avatar-placeholder.png",
      username: profile?.username || null,
      firstName: profile?.firstName,
      lastName: profile?.lastName,
    }),
    [profile, session]
  );

  const contextValue = useMemo<UserContextType>(
    () => ({
      user,
      isProfessional,
      applicationStatus,
      unreadNotifications,
      isLoading,
      refetch: fetchUserData,
    }),
    [
      user,
      isProfessional,
      applicationStatus,
      unreadNotifications,
      isLoading,
      fetchUserData,
    ]
  );

  return (
    <UserContext.Provider value={contextValue}>{children}</UserContext.Provider>
  );
}

export function useUserProfile() {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUserProfile must be used within UserProvider");
  }
  return context;
}
