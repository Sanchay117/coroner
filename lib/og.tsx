// Shared pieces for the share images: fonts fetched from Google Fonts (subset to the text drawn)
// and the certificate card itself, drawn with Satori's flexbox subset.

const PAPER = "#edf0e8";
const SHEET = "#f8f9f3";
const INK = "#17211c";
const INK_SOFT = "#48554e";
const RULE = "#9dab99";
const STAMP = "#5a3da5";
const ALIVE = "#2d6a41";

async function googleFont(family: string, weight: number, text: string): Promise<ArrayBuffer | null> {
  try {
    const url = `https://fonts.googleapis.com/css2?family=${encodeURIComponent(family)}:wght@${weight}&text=${encodeURIComponent(text)}`;
    const css = await (await fetch(url)).text();
    const src = css.match(/src: url\((.+?)\) format\('(opentype|truetype)'\)/);
    if (!src) return null;
    const res = await fetch(src[1]);
    return res.ok ? await res.arrayBuffer() : null;
  } catch {
    return null;
  }
}

export async function ogFonts(display: string, sans: string, mono: string) {
  const [gloock, publicSans, courier] = await Promise.all([
    googleFont("Gloock", 400, display),
    googleFont("Public Sans", 700, sans),
    googleFont("Courier Prime", 400, mono),
  ]);
  const fonts: { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" }[] = [];
  if (gloock) fonts.push({ name: "Gloock", data: gloock, weight: 400, style: "normal" });
  if (publicSans) fonts.push({ name: "Public Sans", data: publicSans, weight: 700, style: "normal" });
  if (courier) fonts.push({ name: "Courier Prime", data: courier, weight: 400, style: "normal" });
  return fonts;
}

export interface CardText {
  label: string;
  title: string;
  causeLabel: string;
  cause: string;
  facts: string;
  stamp: string | null;
  alive: boolean;
  footer: string;
}

export function allText(t: CardText) {
  return {
    display: `${t.title}${t.cause}`,
    sans: `${t.label}${t.causeLabel}${t.stamp ?? ""}${t.footer}`.toUpperCase() + t.footer,
    mono: t.facts,
  };
}

export function Card({ t }: { t: CardText }) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", background: PAPER, padding: 36 }}>
      <div
        style={{
          flex: 1,
          display: "flex",
          flexDirection: "column",
          background: SHEET,
          border: `2px solid ${RULE}`,
          padding: "44px 56px",
          position: "relative",
        }}
      >
        <div style={{ display: "flex", fontFamily: "Public Sans", fontSize: 22, letterSpacing: 3, color: INK_SOFT, textTransform: "uppercase" }}>{t.label}</div>
        <div
          style={{ display: "flex", fontFamily: "Gloock", fontSize: t.title.length > 12 ? 78 : 96, color: INK, marginTop: 18, lineHeight: 1.02, maxWidth: t.stamp ? 660 : 980 }}
        >
          {t.title}
        </div>
        <div style={{ display: "flex", fontFamily: "Public Sans", fontSize: 20, letterSpacing: 3, color: INK_SOFT, marginTop: 34, textTransform: "uppercase" }}>
          {t.causeLabel}
        </div>
        <div style={{ display: "flex", fontFamily: "Gloock", fontSize: 60, color: INK, marginTop: 6, lineHeight: 1.05 }}>{t.cause}</div>
        <div style={{ display: "flex", fontFamily: "Courier Prime", fontSize: 28, color: INK, marginTop: "auto" }}>{t.facts}</div>
        <div
          style={{
            display: "flex",
            fontFamily: "Public Sans",
            fontSize: 20,
            letterSpacing: 2,
            color: INK_SOFT,
            marginTop: 22,
            paddingTop: 16,
            borderTop: `1px solid ${RULE}`,
            textTransform: "uppercase",
          }}
        >
          {t.footer}
        </div>
        {t.stamp && (
          <div
            style={{
              position: "absolute",
              top: 70,
              right: 54,
              display: "flex",
              transform: "rotate(-8deg)",
              border: `6px solid ${t.alive ? ALIVE : STAMP}`,
              borderRadius: 6,
              padding: "10px 22px 6px",
              color: t.alive ? ALIVE : STAMP,
              fontFamily: "Public Sans",
              fontSize: 50,
              letterSpacing: 7,
              textTransform: "uppercase",
            }}
          >
            {t.stamp}
          </div>
        )}
      </div>
    </div>
  );
}
