import { lazy, StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { RouterProvider } from "react-router";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { MotionConfig } from "motion/react";
import { AuthProvider } from "@/app/auth";
import { router } from "@/app/router";
import { ToastProvider } from "@/components/ui/Toast";
import { toApiError } from "@/lib/api";
import "@/styles/globals.css";

// three.js is the heaviest dependency: load it in parallel, the UI never waits for it.
const Scene = lazy(() => import("@/fx/Scene"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      refetchOnWindowFocus: false,
      // Don't hammer the API on client errors (401/403/404...).
      retry: (count, err) => {
        const status = toApiError(err).status;
        return (status === 0 || status >= 500) && count < 2;
      },
    },
  },
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}>
      <MotionConfig reducedMotion="user">
        <AuthProvider>
          <ToastProvider>
            <Suspense fallback={null}>
              <Scene />
            </Suspense>
            <RouterProvider router={router} />
          </ToastProvider>
        </AuthProvider>
      </MotionConfig>
      <ReactQueryDevtools buttonPosition="top-right" />
    </QueryClientProvider>
  </StrictMode>,
);
