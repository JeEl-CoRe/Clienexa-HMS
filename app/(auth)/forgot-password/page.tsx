import * as React from "react";
import Image from "next/image";
import Link from "next/link";
import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export default function ForgotPasswordPage(): React.JSX.Element {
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
      <ForgotPasswordForm />
    </div>
  );
}
