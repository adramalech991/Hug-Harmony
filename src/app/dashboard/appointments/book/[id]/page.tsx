import { requireAuth } from "@/modules/auth/lib/session";
import prisma from "@/lib/prisma";
import BookingClient from "./BookingClient";
import { notFound } from "next/navigation";

export default async function BookingPageWrapper({
  params
}: {
  params: Promise<{ id: string }>
}) {
  await requireAuth(); // Ensure user is logged in
  const { id } = await params;

  const professional = await prisma.professional.findUnique({
    where: { id },
    select: {
      id: true,
      name: true,
      rate: true,
      offersVideo: true,
      videoRate: true,
      venue: true,
      image: true,
    }
  });

  if (!professional) {
    notFound();
  }

  return <BookingClient initialProfessional={professional} />;
}
