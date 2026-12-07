// src\app\admin\dashboard\layout.tsx

"use client";
import React from "react";
import AdminSessionProvider from "@/modules/admin/components/AdminSessionProvider";
import AdminLayout from "@/modules/admin/components/AdminLayout";

export default function Layout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <AdminSessionProvider>
      <AdminLayout>{children}</AdminLayout>
    </AdminSessionProvider>
  );
}
