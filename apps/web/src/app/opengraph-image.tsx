import { OG_SIZE, ogImage } from "@/features/site/ogImage";

export const alt = "IoTSprout: learn IoT by wiring, coding and simulating in your browser";
export const size = OG_SIZE;
export const contentType = "image/png";

export default function Image() {
  return ogImage({
    kicker: "Learn IoT step by step",
    title: "Build your first IoT project in the browser.",
  });
}
