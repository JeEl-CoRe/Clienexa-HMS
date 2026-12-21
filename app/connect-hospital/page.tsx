import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowLeft, MapPin, ShieldCheck } from "lucide-react";
import { ConnectHospitalForm } from "@/components/hospital/connect-hospital-form";

export default function ConnectHospitalPage(): React.JSX.Element {
  return (
    <div className="min-h-screen text-copy-primary">
      <header className="glass-header sticky top-0 z-30">
        <div className="mx-auto flex max-w-4xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center rounded-xl">
            <Image
              src="/images/clienexa-logo.png"
              alt="Clienexa — Hospital Management Software"
              width={900}
              height={327}
              priority
              className="h-10 w-auto object-contain sm:h-11"
            />
          </Link>

          <Link
            href="/"
            className="glass-btn-secondary px-4 py-2 text-xs"
          >
            <ArrowLeft className="size-3.5" />
            Back to Sign In
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-4xl space-y-6 px-6 py-8">
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[#00685F]/30 bg-[#E6F4F1]/80 px-3 py-1 text-xs font-bold text-[#003732] backdrop-blur-md">
              <MapPin className="size-3.5 text-[#00685F]" />
              Auto-indexed for 30 km Patient Discovery
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/80 bg-white/45 px-3 py-1 text-xs font-bold text-[#475569] backdrop-blur-md">
              <ShieldCheck className="size-3.5 text-[#047857]" />
              Manual License Verification · Photo Auto-Deleted After Review
            </span>
          </div>
          <h1 className="editorial-heading">
            Connect Your Hospital to{" "}
            <span className="italic text-[#00685F]">Clienexa.</span>
          </h1>
          <p className="max-w-2xl text-sm text-[#475569]">
            Submit your medical license photo, hospital address, specialties,
            and bed inventory. Once manually verified, your hospital joins the
            30 km network and receives role-scoped staff invite codes.
          </p>
        </div>

        <ConnectHospitalForm />
      </main>
    </div>
  );
}
