import type { Metadata } from "next";
import { ShuviDoulaCameraLanding } from "./components/ShuviDoulaCameraLanding";

export const metadata: Metadata = {
  title: "Телефон как веб-камера для OBS и NVIDIA Broadcast",
  description:
    "Скачайте Windows-компаньон, отсканируйте QR и используйте камеру iPhone или Android в OBS, NVIDIA Broadcast, Zoom и Discord.",
};

export default function Home() {
  return <ShuviDoulaCameraLanding />;
}
