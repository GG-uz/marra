import type { Metadata } from "next";
import Link from "next/link";
import { getServerI18n } from "@/i18n/server";
import { CONTACT_EMAIL, PRIVACY_POLICY, PRIVACY_UPDATED_AT } from "@/content/privacy-policy";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Политика конфиденциальности",
  description: "Порядок сбора, хранения и обработки персональных данных на платформе MARRA.",
};

/** Plain policy text; every mention of the contact address becomes a mailto link. */
function PolicyText({ children }: { children: string }) {
  return children.split(CONTACT_EMAIL).map((part, i) => (
    <span key={i}>
      {i > 0 ? (
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-medium break-all text-foreground underline underline-offset-4 hover:text-primary"
        >
          {CONTACT_EMAIL}
        </a>
      ) : null}
      {part}
    </span>
  ));
}

export default async function PrivacyPage() {
  const { locale } = await getServerI18n();
  const isUz = locale === "uz";
  const policy = PRIVACY_POLICY[isUz ? "uz" : "ru"];

  return (
    <div className="bsl-container py-14">
      <article className="mx-auto flex max-w-3xl flex-col gap-8">
        <header className="flex flex-col gap-2 border-b border-border pb-6">
          <p className="text-sm text-subtle-foreground">
            {policy.updatedLabel}: {PRIVACY_UPDATED_AT}
          </p>
          <h1 className="font-display text-3xl font-extrabold text-foreground sm:text-4xl">
            {policy.title}
          </h1>
          <p className="text-base text-muted-foreground">{policy.intro}</p>
        </header>

        <div className="flex flex-col gap-6 rounded-[var(--radius-md)] border border-border bg-surface p-6 text-[15px] leading-relaxed text-muted-foreground sm:p-8">
          {policy.sections.map((section, index) => (
            <section key={section.title} className="flex flex-col gap-2">
              <h2 className="font-display text-lg font-bold text-foreground">
                {index + 1}. {section.title}
              </h2>
              {section.blocks.map((block, i) =>
                typeof block === "string" ? (
                  <p key={i}>
                    <PolicyText>{block}</PolicyText>
                  </p>
                ) : (
                  <ul key={i} className="list-disc space-y-1.5 pl-5">
                    {block.map((item) => (
                      <li key={item.text}>
                        {item.label ? (
                          <strong className="text-foreground">{item.label}: </strong>
                        ) : null}
                        <PolicyText>{item.text}</PolicyText>
                      </li>
                    ))}
                  </ul>
                )
              )}
            </section>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-4 text-sm text-muted-foreground">
          <Link
            href="/terms"
            className="font-medium text-foreground underline underline-offset-4 hover:text-primary"
          >
            {isUz ? "Foydalaniş şartlari" : "Пользовательское соглашение"}
          </Link>
          <Link href="/" className="hover:text-foreground">
            {isUz ? "Boş sahifaga qaytiş" : "На главную"}
          </Link>
        </div>
      </article>
    </div>
  );
}
