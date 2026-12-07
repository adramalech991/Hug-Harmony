"use server";

import prisma from "@/lib/prisma";
import { requireAuth } from "@/modules/auth/lib/session";

export async function calculateTravelCost(professionalId: string) {
  try {
    const session = await requireAuth();
    const userId = session.user.id;

    // Get client location
    const client = await prisma.user.findUnique({
      where: { id: userId },
      select: { location: true },
    });

    if (!client?.location) {
      return { success: false, error: "Client location missing" };
    }

    // Get professional location
    const proApp = await prisma.professionalApplication.findFirst({
      where: { professionalId, status: "APPROVED" },
      select: { user: { select: { location: true } } },
    });

    if (!proApp?.user?.location) {
      return { success: false, error: "Professional location missing" };
    }

    // Fetch travel rate
    const rateSetting = await prisma.companySettings.findUnique({
      where: { key: "travel_rate_per_km" },
    });
    
    const ratePerKm = rateSetting?.value ? rateSetting.value : 0.50; // default 50 cents per km

    // Geocode both locations using our geocode API
    // (This is executed server-side, bypassing browser CORS or payload constraints)
    const ACCESS_TOKEN = process.env.LOCATION_IQ_TOKEN;
    if (!ACCESS_TOKEN) return { success: false, error: "Geocoding not configured" };

    const [clientRes, proRes] = await Promise.all([
      fetch(`https://us1.locationiq.com/v1/search?key=${ACCESS_TOKEN}&q=${encodeURIComponent(client.location)}&format=json`),
      fetch(`https://us1.locationiq.com/v1/search?key=${ACCESS_TOKEN}&q=${encodeURIComponent(proApp.user.location)}&format=json`)
    ]);

    if (!clientRes.ok || !proRes.ok) {
      return { success: false, error: "Failed to geocode locations" };
    }

    const clientData = await clientRes.json();
    const proData = await proRes.json();

    if (!clientData.length || !proData.length) {
      return { success: false, error: "Could not resolve locations to coordinates" };
    }

    const lat1 = parseFloat(clientData[0].lat);
    const lon1 = parseFloat(clientData[0].lon);
    const lat2 = parseFloat(proData[0].lat);
    const lon2 = parseFloat(proData[0].lon);

    // Haversine formula
    const R = 6371; // km
    const dLat = (lat2 - lat1) * Math.PI / 180;
    const dLon = (lon2 - lon1) * Math.PI / 180;
    const a = 
      Math.sin(dLat/2) * Math.sin(dLat/2) +
      Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
      Math.sin(dLon/2) * Math.sin(dLon/2);
    const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)); 
    const distanceKm = R * c;

    const travelFee = distanceKm * ratePerKm;

    return { 
      success: true, 
      distanceKm: Math.round(distanceKm * 10) / 10, 
      travelFee: Math.round(travelFee * 100) / 100
    };
  } catch (error) {
    console.error("Travel calculation error:", error);
    return { success: false, error: "Failed to calculate travel cost" };
  }
}

