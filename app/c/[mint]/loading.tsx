import { CertificateSkeleton } from "@/components/certificate-view";

// Shown at once when a certificate is opened, while CoinGecko's records come in.
export default function Loading() {
  return (
    <div className="mx-auto max-w-3xl px-4 pb-10 pt-8 sm:px-6 sm:pt-12">
      <CertificateSkeleton />
    </div>
  );
}
