import * as React from "react";
import Image from "next/image";
import { AuthenticatedPortalLayout } from "@/components/layout/authenticated-portal-layout";
import { PatientOnboardingGate } from "@/components/patient/patient-onboarding-gate";
import { requireRole } from "@/lib/auth/guards";
import { getPatientAboutMeProfile } from "@/lib/services/patient-profile";

async function PatientProfileGuard({
  children,
}: {
  children: React.ReactNode;
}): Promise<React.JSX.Element> {
  const user = await requireRole("PATIENT");
  const profile = await getPatientAboutMeProfile(user.id);
  const isProfileComplete = profile?.isComplete ?? false;

  return (
    <PatientOnboardingGate isProfileComplete={isProfileComplete}>
      {children}
    </PatientOnboardingGate>
  );
}

export default function PatientPortalLayout({
  children,
}: {
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <>
      {/* Full-viewport fixed background photo across the entire Patient Portal (40% opacity) */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 z-0 overflow-hidden"
      >
        <Image
          src="/images/patient-portal-bg.jpg"
          alt=""
          fill
          priority
          sizes="100vw"
          className="object-cover object-center opacity-25"
        />
      </div>

      <AuthenticatedPortalLayout requiredRole="PATIENT">
        <React.Suspense
          fallback={
            <div className="glass-card h-64 animate-pulse" />
          }
        >
          <PatientProfileGuard>{children}</PatientProfileGuard>
        </React.Suspense>
      </AuthenticatedPortalLayout>
    </>
  );
}
