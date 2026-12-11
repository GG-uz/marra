// The skeleton fills the screen so the footer stays below the fold while the
// page streams in; otherwise the footer jumps down when the content arrives
// (Lighthouse measured a layout shift of 0.49 on the home page).
import { Skeleton } from "@/components/ui/skeleton";

export default function GlobalLoading() {
  return (
    <div className="bsl-container flex min-h-[100svh] flex-col gap-8 py-12" aria-busy="true">
      <div className="flex flex-col gap-3 border-b border-border pb-8">
        <Skeleton className="h-10 w-72 max-w-full" />
        <Skeleton className="h-5 w-[32rem] max-w-full" />
      </div>
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
        <Skeleton className="h-44 w-full" />
      </div>
    </div>
  );
}
