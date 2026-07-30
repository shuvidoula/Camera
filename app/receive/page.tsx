import type { Metadata } from "next";
import { PhoneReceiver } from "../components/PhoneReceiver";

export const metadata: Metadata = {
  title: "OBS Receiver",
  description: "Полноэкранный WebRTC-приёмник для OBS Browser Source.",
  robots: {
    index: false,
    follow: false,
  },
};

export default function ReceivePage() {
  return <PhoneReceiver />;
}
