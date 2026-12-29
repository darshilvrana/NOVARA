"use client";

import { useEffect, useState } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useThemeStore } from "@/store/theme";
import { useAccountStore } from "@/store/account";
import { AuthModal } from "@/components/account/AuthModal";

export function Providers({ children }: { children: React.ReactNode }) {
  const [client] = useState(() => new QueryClient());
  const hydrateTheme = useThemeStore((s) => s.hydrate);
  const hydrateAccount = useAccountStore((s) => s.hydrate);

  useEffect(() => {
    hydrateTheme();
    hydrateAccount();
  }, [hydrateTheme, hydrateAccount]);

  return (
    <QueryClientProvider client={client}>
      {children}
      <AuthModal />
    </QueryClientProvider>
  );
}
