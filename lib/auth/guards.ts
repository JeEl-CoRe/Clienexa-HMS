import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { type AppRole, ROLE_HOME_PATH } from "./constants";
import { type AuthenticatedUser, getVerifiedSession } from "./session";
import {
  getHospitalSubscriptionState,
  type HospitalModuleCode,
} from "@/lib/services/subscriptions";

const SUBSCRIPTION_GATED_ROLES = new Set<AppRole>([
  "HOSPITAL",
  "RECEPTIONIST",
  "DOCTOR",
  "PHARMACY",
]);

export interface RoleGuardOptions {
  /**
   * Opt out of active hospital subscription enforcement ONLY for
   * subscription checkout/status endpoints, auth introspection, and
   * the Receptionist layout shell.
   */
  allowWithoutActiveSubscription?: boolean;
  /**
   * Optional paid add-on module required for this route (e.g. "ICU").
   */
  requiredModule?: HospitalModuleCode;
}

function getModuleLockedErrorMessage(moduleCode: HospitalModuleCode): string {
  if (moduleCode === "BED_BOOKING") {
    return "Bed Booking is unavailable for your hospital. Both normal ward beds and the Bed Booking subscription module are required.";
  }
  if (moduleCode === "ICU") {
    return "Emergency & ICU is unavailable for your hospital. Both ICU beds and the Emergency & ICU subscription module are required.";
  }
  if (moduleCode === "OT") {
    return "Operation Theater (OT) is unavailable for your hospital. Both OT rooms and the Operation Theater subscription module are required.";
  }
  return "This module is not enabled on your hospital's current subscription plan.";
}

/**
 * Layer 2 RBAC + Entitlement Guard — Server Components & Portal Layouts.
 * Verifies active PostgreSQL session, exact role, active hospital subscription,
 * and optional paid module entitlements on every render.
 */
export async function requireRole(
  requiredRole: AppRole,
  options?: RoleGuardOptions
): Promise<AuthenticatedUser> {
  const user = await getVerifiedSession();

  if (!user) {
    redirect("/");
  }

  if (user.role !== requiredRole) {
    redirect("/unauthorized");
  }

  if (
    SUBSCRIPTION_GATED_ROLES.has(user.role) &&
    user.hospitalId &&
    !options?.allowWithoutActiveSubscription
  ) {
    const sub = await getHospitalSubscriptionState(user.hospitalId);

    if (!sub.hasActivePlan) {
      if (user.role === "HOSPITAL") {
        redirect("/hospital/choose-plan");
      }
      redirect("/subscription-required");
    }

    if (
      options?.requiredModule &&
      !sub.enabledModules.includes(options.requiredModule)
    ) {
      if (user.role === "RECEPTIONIST") {
        if (options.requiredModule === "ICU" && sub.hasBedBooking) {
          redirect("/receptionist/bed-booking");
        }
        redirect("/receptionist");
      }
      redirect(ROLE_HOME_PATH[user.role]);
    }
  }

  return user;
}

export type ApiGuardResult =
  | { ok: true; user: AuthenticatedUser }
  | { ok: false; response: NextResponse };

/**
 * Layer 3 RBAC + Entitlement Guard — API Route Handlers.
 * Verifies active PostgreSQL session, allowed roles, active hospital
 * subscription (402), and optional paid module entitlements (403).
 */
export async function requireApiRole(
  allowedRoles?: readonly AppRole[],
  options?: RoleGuardOptions
): Promise<ApiGuardResult> {
  const user = await getVerifiedSession();

  if (!user) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Authentication required" },
        { status: 401 }
      ),
    };
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: "Forbidden: insufficient role permissions" },
        { status: 403 }
      ),
    };
  }

  if (
    SUBSCRIPTION_GATED_ROLES.has(user.role) &&
    user.hospitalId &&
    !options?.allowWithoutActiveSubscription
  ) {
    const sub = await getHospitalSubscriptionState(user.hospitalId);

    if (!sub.hasActivePlan) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            code: "SUBSCRIPTION_REQUIRED",
            error: sub.isExpired
              ? "Your hospital subscription has expired. Renew your plan from the Hospital Dashboard (My Plan) to continue."
              : "An active hospital subscription is required to access this workspace.",
          },
          { status: 402 }
        ),
      };
    }

    if (
      options?.requiredModule &&
      !sub.enabledModules.includes(options.requiredModule)
    ) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            code: "MODULE_LOCKED",
            error: getModuleLockedErrorMessage(options.requiredModule),
          },
          { status: 403 }
        ),
      };
    }
  }

  return { ok: true, user };
}
