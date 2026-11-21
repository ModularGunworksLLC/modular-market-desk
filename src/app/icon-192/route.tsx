
import { ImageResponse } from "next/og";

export async function GET() {

  return new ImageResponse(

    (<div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", background: "#0a0e14", border: "10px solid #3b82f6", borderRadius: 36, color: "#f8fafc", fontFamily: "sans-serif" }}>

      <div style={{ fontSize: 64, fontWeight: 800 }}>MGW</div>

      <div style={{ fontSize: 16, fontWeight: 600, color: "#60a5fa" }}>MARKET DESK</div>

    </div>),

    { width: 192, height: 192 }

  );

}

