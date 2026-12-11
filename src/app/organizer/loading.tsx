import { Skeleton } from "@/components/ui/skeleton";

export default function OrganizerLoading() {
  return (
    <div className="bsl-container flex min-h-[100svh] flex-col gap-8 py-10 sm:py-12" aria-busy="true">
      <div className="flex flex-col gap-2 border-b border-border pb-6">
        <Skeleton className="h-9 w-64 max-w-full" />
        <Skeleton className="h-5 w-48 max-w-full" />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-24 w-full" />
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <div className="flex flex-col gap-3 lg:col-span-7">
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
          <Skeleton className="h-20 w-full" />
        </div>
        <Skeleton className="h-96 w-full lg:col-span-5" />
      </div>
    </div>
  );
}
