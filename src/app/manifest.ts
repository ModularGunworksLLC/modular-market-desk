
import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {

  return {

    id: "/evaluate",

    name: "Modular Gunworks — Market Desk",

    short_name: "Market Desk",

    start_url: "/evaluate",

    scope: "/",

    display: "standalone",

    background_color: "#0a0e14",

    theme_color: "#0a0e14",

    icons: [

      { src: "/icon-192", sizes: "192x192", type: "image/png" },

      { src: "/icon-512", sizes: "512x512", type: "image/png" },

    ],

  };

}

