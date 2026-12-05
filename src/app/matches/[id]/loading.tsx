import { Skeleton } from "@/components/ui/skeleton";

export default function MatchLoading() {
  return (
    <div className="bsl-container py-12" aria-busy="true">
      <Skeleton className="mb-6 h-5 w-56 max-w-full" />
      <div className="rounded-[var(--radius-lg)] border border-border bg-surface p-6 sm:p-10">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-5">
          <Skeleton className="h-7 w-32" />
          <Skeleton className="h-5 w-64 max-w-full" />
        </div>
        <div className="grid grid-cols-1 items-center gap-6 py-8 md:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)]">
          <Skeleton className="mx-auto h-10 w-48 md:mr-0" />
          <Skeleton className="mx-auto h-16 w-36" />
          <Skeleton className="mx-auto h-10 w-48 md:ml-0" />
        </div>
      </div>
      <div className="mt-12 flex flex-col gap-3">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="h-24 w-full" />
      </div>
    </div>
  );
}
