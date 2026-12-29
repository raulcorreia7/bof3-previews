import type { HTMLImgComparisonSliderElement } from "img-comparison-slider";
import type { JSX as SolidJSX } from "solid-js";

declare module "solid-js" {
  namespace JSX {
    interface IntrinsicElements {
      "img-comparison-slider": SolidJSX.HTMLAttributes<HTMLImgComparisonSliderElement> & {
        value?: number | string;
        hover?: boolean | string;
        direction?: "horizontal" | "vertical";
        keyboard?: "enabled" | "disabled";
        handle?: boolean | string;
        "on:slide"?: (event: Event & { currentTarget: HTMLImgComparisonSliderElement }) => void;
      };
    }
  }
}
