import { ImageResponse } from "next/og";

export const runtime = "nodejs";
export const size = { width: 512, height: 512 };
export const contentType = "image/png";

/**
 * أيقونة التطبيق (شعار SU) — تُستخدم لأيقونة PWA وfavicon وأيقونة Electron.
 * تُرسم بحروف لاتينية لأن محرك ImageResponse لا يحمّل خطوطًا عربية افتراضيًا.
 */
export default function Icon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0e1512",
          borderRadius: 96,
          position: "relative",
        }}
      >
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            height: 18,
            background: "#b4682f",
            borderTopLeftRadius: 96,
            borderTopRightRadius: 96,
            display: "flex",
          }}
        />
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            width: 380,
            height: 380,
            borderRadius: 76,
            background: "#16211c",
            border: "6px solid rgba(224,177,132,0.35)",
          }}
        >
          <div
            style={{
              display: "flex",
              fontSize: 168,
              fontWeight: 700,
              color: "#e0b184",
              letterSpacing: -8,
              fontFamily: "sans-serif",
              lineHeight: 1,
            }}
          >
            SU
          </div>
        </div>
        <div
          style={{
            position: "absolute",
            bottom: 44,
            display: "flex",
            fontSize: 30,
            letterSpacing: 6,
            color: "#c3bca6",
            fontFamily: "sans-serif",
          }}
        >
          SAWA UNITED
        </div>
      </div>
    ),
    size,
  );
}
