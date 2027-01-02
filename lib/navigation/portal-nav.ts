import type { AppRole } from "@/lib/auth/constants";

export type PortalNavIcon =
  | "compass"
  | "calendar"
  | "file-text"
  | "pill"
  | "stethoscope"
  | "users"
  | "clipboard-list"
  | "upload"
  | "building"
  | "history"
  | "shield-check"
  | "check-circle"
  | "layout-dashboard"
  | "bed-double"
  | "heart-pulse"
  | "activity"
  | "user-round";

export interface PortalNavItem {
  label: string;
  href: string;
  icon: PortalNavIcon;
  description: string;
  requiresBedBooking?: boolean;
  requiresEmergencyIcu?: boolean;
  requiresOt?: boolean;
}

export const PORTAL_NAV_BY_ROLE: Record<AppRole, readonly PortalNavItem[]> = {
  PATIENT: [
    {
      label: "Discover Hospitals",
      href: "/patient",
      icon: "compass",
      description: "Search connected hospitals within 30 km",
    },
    {
      label: "My Appointments",
      href: "/patient/appointments",
      icon: "calendar",
      description: "Track doctor & bed booking status and tokens",
    },
    {
      label: "Medical Reports",
      href: "/patient/records",
      icon: "file-text",
      description: "View medical reports written by your doctors",
    },
    {
      label: "Prescriptions",
      href: "/patient/prescriptions",
      icon: "pill",
      description: "Doctor prescriptions & pharmacy dispense status",
    },
    {
      label: "Myself",
      href: "/patient/profile",
      icon: "user-round",
      description: "Your personal details, age, gender, and medical profile",
    },
  ],
  DOCTOR: [
    {
      label: "Appointments",
      href: "/doctor",
      icon: "stethoscope",
      description:
        "Active patient consultation, medical report, prescription & completion",
    },
    {
      label: "My Patients",
      href: "/doctor/patients",
      icon: "users",
      description: "Full clinical history, reports, and past visits",
    },
  ],
  RECEPTIONIST: [
    {
      label: "Appointment Queue",
      href: "/receptionist",
      icon: "clipboard-list",
      description: "Accept or reject bookings and register walk-in patients",
    },
    {
      label: "Patients",
      href: "/receptionist/patients",
      icon: "users",
      description: "Hospital patient directory and past visit history",
    },
    {
      label: "Bed Booking",
      href: "/receptionist/bed-booking",
      icon: "bed-double",
      description: "Routine admission bed booking, transfer, discharge, availability & pricing settings",
      requiresBedBooking: true,
    },
    {
      label: "Emergency & ICU",
      href: "/receptionist/emergency-icu",
      icon: "heart-pulse",
      description: "Direct manual ICU admission, ICU transfers & live ICU bed availability",
      requiresEmergencyIcu: true,
    },
    {
      label: "Operation Theater",
      href: "/receptionist/operation-theater",
      icon: "activity",
      description: "Conflict-free OT scheduling, pre-op checklist, sterilization lock & post-op handoff",
      requiresOt: true,
    },
    {
      label: "Billing",
      href: "/receptionist/billing",
      icon: "file-text",
      description: "Pending & paid patient bills, GST, payments & A4 PDF export",
    },
  ],
  HOSPITAL: [
    {
      label: "Overview",
      href: "/hospital",
      icon: "layout-dashboard",
      description: "Staff count, patients, beds & today's revenue",
    },
    {
      label: "Staff",
      href: "/hospital/staff",
      icon: "users",
      description: "Generate single-use 7-day staff codes & manage team",
    },
    {
      label: "Beds",
      href: "/hospital/beds",
      icon: "bed-double",
      description: "Add or edit wards, bed numbers & price per day",
    },
    {
      label: "Bill Settings",
      href: "/hospital/bill-settings",
      icon: "file-text",
      description: "Logo, GSTIN, bank/UPI, service rates & live A4 preview",
    },
    {
      label: "My Plan",
      href: "/hospital/plan",
      icon: "shield-check",
      description: "Subscription plan, expiry date, renew & ICU add-on",
    },
  ],
  PHARMACY: [
    {
      label: "Medicine Queue",
      href: "/pharmacy",
      icon: "pill",
      description: "Pending prescriptions sent by hospital doctors",
    },
    {
      label: "Dispense History",
      href: "/pharmacy/history",
      icon: "history",
      description: "Audited log of fulfilled medicine orders",
    },
  ],
  REVIEWER: [
    {
      label: "Pending Reviews",
      href: "/reviewer",
      icon: "shield-check",
      description: "Inspect hospital license photos and approve or reject",
    },
    {
      label: "Approved Hospitals",
      href: "/reviewer/approved",
      icon: "check-circle",
      description: "Connected hospitals & generated staff invite codes",
    },
  ],
  ADMIN: [
    {
      label: "System Overview",
      href: "/admin",
      icon: "layout-dashboard",
      description: "Platform metrics, role counts & security audit trail",
    },
    {
      label: "Hospital Reviews",
      href: "/admin/reviews",
      icon: "shield-check",
      description: "Verify pending hospital applications & license documents",
    },
  ],
};
