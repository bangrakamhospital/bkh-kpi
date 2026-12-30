import { inputCls } from "@/components/erp/ui";

/** Entry inputs: 16px on phones (iOS Safari zooms into inputs under 16px), 12px from sm up. */
export const fieldCls = inputCls.replace("text-xs", "text-base sm:text-xs");
