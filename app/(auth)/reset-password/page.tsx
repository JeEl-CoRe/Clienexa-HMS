import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export default function ResetPasswordPage(): React.JSX.Element {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center px-6 py-12">
      <Link href="/" className="mb-6 flex items-center">
        <Image
          src="/images/clienexa-logo.png"
          alt="Clienexa — Hospital Management Software"
          width={900}
          height={327}
          priority
          className="h-12 w-auto object-contain"
        />
      </Link>
      <React.Suspense
        fallback={
          <div className="h-80 w-full max-w-md animate-pulse rounded-2xl border border-surface-border bg-surface" />
        }
      >
        <ResetPasswordForm />
      </React.Suspense>
    </div>
  );
}
