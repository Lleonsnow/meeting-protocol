import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { ProtocolMark } from "@/components/protocol-mark";
import { title, description } from "@/lib/site";

export const alt = title;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

export default async function Image() {
  const [lora, onest] = await Promise.all([
    readFile("src/app/og-fonts/lora.ttf"),
    readFile("src/app/og-fonts/onest.ttf"),
  ]);
  return new ImageResponse(
    <div
      style={{
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        width: "100%",
        height: "100%",
        background: "#fcfaf6",
        color: "#192338",
        padding: 96,
        borderLeft: "22px solid #304ec1",
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 28,
          fontFamily: "Lora",
          fontSize: 116,
        }}
      >
        <ProtocolMark size={122} />
        Протокол
      </div>
      <div
        style={{
          display: "flex",
          marginTop: 46,
          paddingTop: 36,
          borderTop: "2px solid #d5d9de",
          fontFamily: "Onest",
          fontSize: 46,
          lineHeight: 1.35,
        }}
      >
        {description}
      </div>
    </div>,
    {
      ...size,
      fonts: [
        { name: "Lora", data: lora },
        { name: "Onest", data: onest },
      ],
    },
  );
}
