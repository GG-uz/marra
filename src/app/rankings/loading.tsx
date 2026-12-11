import { Skeleton } from "@/components/ui/skeleton";

export default function RankingsLoading() {
  return (
    <div className="bsl-container flex min-h-[100svh] flex-col gap-8 py-10 sm:py-12" aria-busy="true">
      <div className="flex flex-col gap-4 border-b border-border pb-7">
        <Skeleton className="h-10 w-64 max-w-full" />
        <Skeleton className="h-5 w-[34rem] max-w-full" />
        <Skeleton className="h-11 w-full rounded-[var(--radius-md)]" />
      </div>

      <div className="grid grid-cols-1 gap-10 lg:grid-cols-12">
        <div className="flex flex-col gap-5 lg:col-span-8">
          <div className="hidden gap-3 sm:grid sm:grid-cols-3">
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
            <Skeleton className="h-32 w-full" />
          </div>
          <div className="flex flex-col gap-2.5">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        </div>
        <div className="lg:col-span-4">
          <Skeleton className="h-72 w-full" />
        </div>
      </div>
    </div>
  );
}
