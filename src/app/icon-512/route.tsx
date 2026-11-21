
import { ImageResponse } from "next/og";

export async function GET() {

  return new ImageResponse(

    (<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0a0e14", border: "24px solid #3b82f6", borderRadius: 96, color: "#f8fafc", fontFamily: "sans-serif" }}>

      <div style={{ fontSize: 168, fontWeight: 800 }}>MGW</div>

      <div style={{ fontSize: 44, fontWeight: 600, color: "#60a5fa" }}>MARKET DESK</div>

    </div>),

    { width: 512, height: 512 }

  );

}

