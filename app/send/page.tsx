import type { Metadata } from "next";
import { PhoneSender } from "../components/PhoneSender";

export const metadata: Metadata = {
  title: "Камера телефона",
  description: "Защищённая передача камеры телефона по WebRTC.",
};

export default function SendPage() {
  return <PhoneSender />;
}
