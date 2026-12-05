import { Skeleton } from "@/components/ui/skeleton";

export default function OrganizationLoading() {
  return (
    <div className="bsl-container py-8 sm:py-12" aria-busy="true">
      <div className="flex items-start gap-4 border-b border-border pb-8 sm:gap-5">
        <Skeleton className="size-20 shrink-0 rounded-[var(--radius-lg)]" />
        <div className="flex min-w-0 flex-1 flex-col gap-3">
          <Skeleton className="h-6 w-48 max-w-full" />
          <Skeleton className="h-12 w-[28rem] max-w-full" />
          <Skeleton className="h-5 w-[36rem] max-w-full" />
        </div>
      </div>
      <div className="mt-8 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
        <Skeleton className="h-28 w-full" />
      </div>
      <div className="mt-12 flex flex-col gap-2.5">
        <Skeleton className="h-7 w-48" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
        <Skeleton className="h-14 w-full" />
      </div>
    </div>
  );
}
