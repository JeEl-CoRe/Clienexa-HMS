import * as React from "react";
import Image from "next/image";
import { AuthenticatedPortalLayout } from "@/components/layout/authenticated-portal-layout";

export default function DoctorPortalLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <>
      {/* Full-viewport fixed background photo across the entire Doctor Portal (15% opacity) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <Image
          src="/images/doctor-portal-bg.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-15"
        />
      </div>

      <AuthenticatedPortalLayout requiredRole="DOCTOR">
        {children}
      </AuthenticatedPortalLayout>
    </>
  );
}
