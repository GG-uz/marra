import { Skeleton } from "@/components/ui/skeleton";

export default function DashboardLoading() {
  return (
    <div className="bsl-container flex min-h-[100svh] flex-col gap-8 py-10 sm:py-12" aria-busy="true">
      <div className="flex flex-col gap-3 border-b border-border pb-6">
        <div className="flex items-center gap-4">
          <Skeleton className="size-12 shrink-0 rounded-[var(--radius-md)]" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-8 w-56 max-w-full" />
            <Skeleton className="h-4 w-44 max-w-full" />
          </div>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        <Skeleton className="h-11 w-36" />
        <Skeleton className="h-11 w-40" />
        <Skeleton className="h-11 w-44" />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <Skeleton className="h-80 w-full lg:col-span-8" />
        <Skeleton className="h-64 w-full lg:col-span-4" />
      </div>
    </div>
  );
}
