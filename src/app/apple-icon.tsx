
import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };

export const contentType = "image/png";

export default function AppleIcon() {

  return new ImageResponse(

    (<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0a0e14", color: "#f8fafc", fontFamily: "sans-serif" }}>

      <div style={{ fontSize: 62, fontWeight: 800 }}>MGW</div>

      <div style={{ fontSize: 18, fontWeight: 600, color: "#60a5fa" }}>DESK</div>

    </div>),

    { ...size }

  );

}

