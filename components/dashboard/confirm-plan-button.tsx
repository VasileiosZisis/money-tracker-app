"use client";

import type { ComponentProps } from "react";
import { Button } from "@/components/ui/button";

export function ConfirmPlanButton({ confirmation, ...props }: ComponentProps<typeof Button> & { confirmation: string }) {
  return <Button {...props} onClick={(event) => {
    if (!window.confirm(confirmation)) event.preventDefault();
  }} />;
}
