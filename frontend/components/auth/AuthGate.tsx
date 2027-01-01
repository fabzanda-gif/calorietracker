"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { User } from "@supabase/supabase-js";
import { usePathname } from "next/navigation";

import { getProfile, type ProfileResponse } from "@/lib/api/profile";
import { getOnboardingStatus, type OnboardingStatus } from "@/lib/api/onboarding";
import { WelcomeJourney } from "@/components/onboarding/WelcomeJourney";
import { useI18n } from "@/components/i18n/I18nProvider";

import { useAuth } from "./AuthProvider";
import { LoginCard } from "./LoginCard";
import styles from "./AuthGate.module.css";

type OnboardingDecision = {
  profile: ProfileResponse | null;
  status: OnboardingStatus | null;
  required: boolean;
};

function SessionLoading() {
  const { t } = useI18n();
  return (
    <main className={styles.centered}>
      <p className={styles.brand}>SANOSYNC</p>
      <p className={styles.muted}>{t("loadingSession")}</p>
    </main>
  );
}

function AuthenticatedGate({
  children,
  user,
  accessToken,
}: {
  children: ReactNode;
  user: User;
  accessToken: string;
}) {
  const [decision, setDecision] = useState<OnboardingDecision | null>(null);

  useEffect(() => {
    // The gate is keyed by user ID, not by the token or User object.
    // Once checked, keep the mounted app stable during session renewal.
    if (decision !== null) return;

    let active = true;
    void Promise.all([
      getProfile(accessToken),
      getOnboardingStatus(accessToken),
    ])
      .then(([profile, status]) => {
        if (!active) return;
        const isDemo = profile.read_only === true || profile.demo_mode === true;
        setDecision({ profile, status, required: !isDemo && !status.completed });
      })
      .catch((error) => {
        if (!active) return;
        // Preserve the existing fail-open behavior on temporary API errors.
        console.error("Unable to check onboarding status", error);
        setDecision({ profile: null, status: null, required: false });
      });

    return () => { active = false; };
  }, [accessToken, decision]);

  const initialName = useMemo(() => {
    const metadata = decision?.profile?.metadata ?? user.user_metadata ?? {};
    const value = metadata.name ?? metadata.first_name ?? metadata.full_name;
    return typeof value === "string" ? value.trim().split(/\s+/)[0] ?? "" : "";
  }, [decision, user]);

  if (decision === null) return <SessionLoading />;

  if (decision.required) {
    return (
      <WelcomeJourney
        accessToken={accessToken}
        initialName={initialName}
        initialStatus={decision.status}
      />
    );
  }

  return children;
}

export function AuthGate({ children }: { children: ReactNode }) {
  const { loading, user, accessToken } = useAuth();
  const pathname = usePathname();

  if (pathname === "/privacy" || pathname === "/terms") return children;
  if (loading) return <SessionLoading />;
  if (!user || !accessToken) return <LoginCard />;

  return (
    <AuthenticatedGate key={user.id} user={user} accessToken={accessToken}>
      {children}
    </AuthenticatedGate>
  );
}
