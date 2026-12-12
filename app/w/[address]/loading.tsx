import { ExaminationSkeleton } from "@/components/examination-skeleton";

// Prefetched with any link to an examination, so a tap shows this at once instead of waiting on the server.
export default function Loading() {
  return <ExaminationSkeleton />;
}
