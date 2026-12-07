import { describe, it, expect, vi, beforeEach } from "vitest";

const { mockRequireAdmin, mockPrisma } = vi.hoisted(() => ({
  mockRequireAdmin: vi.fn(),
  mockPrisma: {
    fAQ: {
      findMany: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
    infoContent: {
      findMany: vi.fn(),
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      delete: vi.fn(),
    },
  },
}));

vi.mock("@/modules/auth/lib/session", () => ({
  requireAdmin: mockRequireAdmin,
}));

vi.mock("@/lib/prisma", () => ({
  default: mockPrisma,
}));

vi.mock("next/cache", () => ({
  revalidatePath: vi.fn(),
}));

import {
  getAdminFAQs,
  createFAQ,
  updateFAQ,
  deleteFAQ,
  getInfoContent,
  getInfoContentByKey,
  createInfoContent,
  updateInfoContent,
  upsertInfoContent,
  deleteInfoContent,
} from "@/modules/admin/actions/help-center";

describe("admin help-center server actions authorization", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockRequireAdmin.mockRejectedValue(new Error("Admin access required"));
  });

  it("rejects all admin help-center mutations/reads without touching Prisma", async () => {
    const results = await Promise.all([
      getAdminFAQs(),
      createFAQ({ question: "Q", answer: "A" }),
      updateFAQ("id1", { question: "Q2" }),
      deleteFAQ("id1"),
      getInfoContent(),
      getInfoContentByKey("terms"),
      createInfoContent({ title: "T", content: "<p>C</p>" }),
      updateInfoContent("id1", { title: "T2" }),
      upsertInfoContent("terms", "Terms", "<p>Hi</p>"),
      deleteInfoContent("id1"),
    ]);

    for (const res of results) {
      expect(res.success).toBe(false);
    }

    expect(mockRequireAdmin).toHaveBeenCalledTimes(10);
    expect(mockPrisma.fAQ.create).not.toHaveBeenCalled();
    expect(mockPrisma.fAQ.update).not.toHaveBeenCalled();
    expect(mockPrisma.fAQ.delete).not.toHaveBeenCalled();
    expect(mockPrisma.infoContent.create).not.toHaveBeenCalled();
    expect(mockPrisma.infoContent.update).not.toHaveBeenCalled();
    expect(mockPrisma.infoContent.delete).not.toHaveBeenCalled();
  });
});
