"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAccountStore } from "@/store/account";
import { AuthRequiredCard } from "@/components/account/AuthModal";

export default function ProfileRedirectPage() {
  const { user, hydrated } = useAccountStore();
  const router = useRouter();

  useEffect(() => {
    if (hydrated && user) {
      router.replace(`/profile/${user.username}`);
    }
  }, [hydrated, user, router]);

  if (!hydrated) {
    return <div className="container-archive py-14 text-sm text-text-muted">Loading profile…</div>;
  }

  if (!user) {
    return (
      <div className="container-archive py-14">
        <AuthRequiredCard
          title="Your Novara Profile"
          description="Sign in or create an account to customize your avatar, bio, favorite genres, reading stats, and public collections."
        />
      </div>
    );
  }

  return <div className="container-archive py-14 text-sm text-text-muted">Opening your profile…</div>;
}
