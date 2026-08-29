import { ImageResponse } from "next/og";

export const size        = { width: 1200, height: 630 };
export const contentType = "image/png";
export const alt         = "Manifest — Write what matters. Publish when it does.";

// Default OG image used on the root / and any page without its own OG.
export default function OpenGraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width:          "100%",
          height:         "100%",
          display:        "flex",
          flexDirection:  "column",
          alignItems:     "center",
          justifyContent: "center",
          background:     "#14110F",
          padding:        80,
          position:       "relative",
        }}
      >
        {/* Subtle grid texture lines */}
        <div
          style={{
            position:     "absolute",
            inset:        0,
            background:   "repeating-linear-gradient(0deg, transparent, transparent 39px, rgba(92,86,72,0.06) 40px)",
          }}
        />

        {/* Wordmark */}
        <div
          style={{
            fontFamily:    "serif",
            fontStyle:     "italic",
            fontSize:      28,
            fontWeight:    400,
            color:         "#D4A24C",
            letterSpacing: "-0.01em",
            marginBottom:  48,
          }}
        >
          Manifest·
        </div>

        {/* Headline */}
        <div
          style={{
            fontFamily:    "serif",
            fontStyle:     "italic",
            fontSize:      80,
            fontWeight:    500,
            color:         "#F2EDE3",
            letterSpacing: "-0.03em",
            lineHeight:    1.0,
            textAlign:     "center",
            maxWidth:      900,
            marginBottom:  32,
          }}
        >
          Write what matters.
        </div>
        <div
          style={{
            fontFamily:    "serif",
            fontStyle:     "italic",
            fontSize:      80,
            fontWeight:    500,
            color:         "#D4A24C",
            letterSpacing: "-0.03em",
            lineHeight:    1.0,
            textAlign:     "center",
            maxWidth:      900,
            marginBottom:  56,
          }}
        >
          Publish when it does.
        </div>

        {/* Subtext */}
        <div
          style={{
            fontFamily: "serif",
            fontSize:   22,
            color:      "#5C5648",
            textAlign:  "center",
            maxWidth:   600,
            lineHeight: 1.5,
          }}
        >
          A page-design and publishing platform for writers who care about form as much as content.
        </div>

        {/* Bottom bar */}
        <div
          style={{
            position:   "absolute",
            bottom:     0,
            left:       0,
            right:      0,
            height:     4,
            background: "linear-gradient(90deg, #D4A24C 0%, #C75A3A 50%, #2D9C8A 100%)",
          }}
        />
      </div>
    ),
    { ...size }
  );
}
