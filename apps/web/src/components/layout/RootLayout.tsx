import { useEffect } from "react";
import { Outlet, useLocation } from "react-router";
import { warp } from "@/fx/store";
import { CursorGlow } from "@/components/ui/CursorGlow";

export function RootLayout() {
  const { pathname } = useLocation();
  useEffect(() => {
    warp(1);
    window.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <>
      <CursorGlow />
      <Outlet />
    </>
  );
}
