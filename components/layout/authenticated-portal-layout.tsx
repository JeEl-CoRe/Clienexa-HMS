import * as React from "react";
import { type AppRole } from "@/lib/auth/constants";
import { requireRole } from "@/lib/auth/guards";
import { getHospitalSubscriptionState } from "@/lib/services/subscriptions";
import { PortalShell } from "./portal-shell";

interface AuthenticatedPortalLayoutProps {
  requiredRole: AppRole;
  children: React.ReactNode;
}

async function VerifiedPortalWrapper({
  requiredRole,
  children,
}: AuthenticatedPortalLayoutProps): Promise<React.JSX.Element> {
  // Receptionist layout allows rendering /choose-plan and /subscription while
  // unpaid; all operational Receptionist pages enforce active plans individually.
  // Doctor & Pharmacy layouts enforce active plans upfront for every sub-route.
  const user = await requireRole(requiredRole, {
    allowWithoutActiveSubscription: requiredRole === "RECEPTIONIST",
  });

  const sub =
    (user.role === "RECEPTIONIST" ||
      user.role === "DOCTOR" ||
      user.role === "PHARMACY") &&
    user.hospitalId
      ? await getHospitalSubscriptionState(user.hospitalId)
      : null;

  const hasActiveSubscription = sub ? sub.hasActivePlan : true;
  const hasBedBookingAccess =
    (user.role === "RECEPTIONIST" || user.role === "DOCTOR") &&
    Boolean(sub?.hasBedBooking);
  const hasEmergencyIcuAccess =
    (user.role === "RECEPTIONIST" || user.role === "DOCTOR") &&
    Boolean(sub?.hasIcu);
  const hasOtAccess =
    (user.role === "RECEPTIONIST" || user.role === "DOCTOR") &&
    Boolean(sub?.hasOt);

  return (
    <PortalShell
      user={{
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        hospitalName: user.hospitalName,
        hasActiveSubscription,
        hasBedBookingAccess,
        hasEmergencyIcuAccess,
        hasOtAccess,
      }}
    >
      {children}
    </PortalShell>
  );
}

export function AuthenticatedPortalLayout({
  requiredRole,
  children,
}: AuthenticatedPortalLayoutProps): React.JSX.Element {
  return (
    <React.Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-sm text-copy-muted">
          Verifying portal session...
        </div>
      }
    >
      <VerifiedPortalWrapper requiredRole={requiredRole}>
        {children}
      </VerifiedPortalWrapper>
    </React.Suspense>
  );
}
