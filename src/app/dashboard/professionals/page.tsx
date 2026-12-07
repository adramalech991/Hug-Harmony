import { auth } from "@/modules/auth/lib/session";
import { getProfessionals, getUniqueLocations } from "@/modules/professionals/services/professionals";
import ProfessionalPageContent from "@/modules/professionals/components/ProfessionalPageContent";

export default async function ProfessionalsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await auth();
  const rawParams = await searchParams;

  // Build filters from searchParams
  const filters: any = {};
  
  if (rawParams.search) filters.search = rawParams.search as string;
  if (rawParams.location) filters.location = rawParams.location as string;
  if (rawParams.minRating) filters.minRating = Number(rawParams.minRating);
  if (rawParams.sortBy) filters.sortBy = rawParams.sortBy as string;
  
  // Radius/Location filtering
  if (rawParams.currentLat) filters.currentLat = Number(rawParams.currentLat);
  if (rawParams.currentLng) filters.currentLng = Number(rawParams.currentLng);
  if (rawParams.radius) filters.radius = Number(rawParams.radius);
  if (rawParams.unit) filters.unit = rawParams.unit as "km" | "miles";
  
  // Advanced filters
  if (rawParams.minAge) filters.minAge = Number(rawParams.minAge);
  if (rawParams.maxAge) filters.maxAge = Number(rawParams.maxAge);
  if (rawParams.onlineStatus) filters.onlineStatus = rawParams.onlineStatus === "true";
  if (rawParams.venue) filters.venue = rawParams.venue as any;
  if (rawParams.sex) filters.sex = rawParams.sex as string;
  
  // Pagination
  if (rawParams.page) filters.page = Number(rawParams.page);
  
  // Fetch initial data
  const data = await getProfessionals({
    filters,
    excludeUserId: session?.user?.id,
    includeAvailability: false,
  });
  
  const locations = await getUniqueLocations();

  return (
    <ProfessionalPageContent 
      initialProfessionals={data.professionals}
      initialTotal={data.total}
      initialLocations={locations}
      initialFilters={filters}
    />
  );
}
