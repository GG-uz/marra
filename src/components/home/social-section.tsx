import type { Dictionary } from "@/i18n/ru";
import { SOCIAL_ACCOUNTS } from "@/lib/config/social";
import { SocialPhones } from "@/components/home/social-phones";
import { ScrollReveal } from "@/components/ui/scroll-reveal";

/** "Follow our socials" card: shown above the footer on every public page. */
export function SocialSection({ t }: { t: Dictionary }) {
  return (
    <>
      {/* Official social accounts: a card with one drawn phone per account,
      the phones rise above the card and are cut by its bottom edge */}
      {SOCIAL_ACCOUNTS.length > 0 ? (
        <section
          aria-labelledby="marra-social-heading"
          className="bsl-container pb-16 pt-10 sm:pb-20"
        >
          <div className="marra-social">
            <div className="marra-social-band" aria-hidden="true" />
            <div className="marra-social-card">
              <ScrollReveal
                variant="heading"
                className="flex flex-col gap-3 px-6 pb-8 pt-10 sm:px-10 lg:py-14 lg:pl-14 lg:pr-4"
              >
                <p className="text-sm font-bold uppercase tracking-[0.12em] text-primary">
                  {t.home.socialEyebrow}
                </p>
                <h2
                  id="marra-social-heading"
                  className="font-display text-[clamp(2rem,3.6vw,3rem)] font-extrabold leading-[1.05] tracking-[-0.03em] text-foreground"
                >
                  {t.home.socialTitle}{" "}
                  <span className="text-primary">
                    {t.home.socialTitleAccent}
                  </span>
                </h2>
                <p className="max-w-[38ch] text-base text-muted-foreground sm:text-lg">
                  {t.home.socialLead}
                </p>
              </ScrollReveal>
              <div className="marra-phones-stage">
                <SocialPhones
                  accounts={SOCIAL_ACCOUNTS}
                  copy={{
                    name: "MARRA",
                    bio: t.home.socialBio,
                    follow: t.home.socialFollow,
                    posts: t.home.socialPosts,
                    openLabel: t.home.socialOpen,
                    channel: t.home.socialChannel,
                    home: t.home.socialHome,
                    videos: t.home.socialVideos,
                  }}
                />
              </div>
            </div>
          </div>
        </section>
      ) : null}
    </>
  );
}
