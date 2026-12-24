import { LogoLockup } from "@/components/site/logo";
import { Skeleton } from "@/components/treasury/parts";

export default function TreasuryLoading() {
  return (
    <div className="min-h-screen">
      <header className="flex h-[69px] items-center justify-center border-b border-rule bg-plane">
        <LogoLockup variant="white" height={24} />
      </header>
      <main role="status" className="mx-auto w-full max-w-6xl space-y-12 px-4 py-8 sm:px-6 sm:py-12">
        <p className="sr-only">Reading the treasury from testnet</p>
        <div className="space-y-8">
          <Skeleton className="h-32 max-w-2xl" />
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            <Skeleton className="h-[350px]" />
            <Skeleton className="h-[350px]" />
            <Skeleton className="h-[350px]" />
          </div>
        </div>
        <Skeleton className="h-64" />
      </main>
    </div>
  );
}
