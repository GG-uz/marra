import Link from "next/link";
import { getServerI18n } from "@/i18n/server";
import { buttonVariants } from "@/components/ui/button";

export default async function NotFound() {
  const { t } = await getServerI18n();

  return (
    <div className="bsl-container flex flex-col items-start gap-5 py-24">
      <p className="tabular-nums-mono text-4xl font-bold text-primary">404</p>
      <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-5xl">
        {t.common.notFoundTitle}
      </h1>
      <p className="max-w-[50ch] text-base text-muted-foreground">
        {t.common.notFoundBody}
      </p>
      <Link href="/" className={buttonVariants({ variant: "primary" })}>
        {t.common.backHome}
      </Link>
    </div>
  );
}
