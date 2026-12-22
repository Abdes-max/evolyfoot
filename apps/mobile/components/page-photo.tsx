import { colors, getTheme } from "@evolyfoot/design-tokens";
import { useId } from "react";
import { Image, StyleSheet, useWindowDimensions, View } from "react-native";
import Svg, { Defs, LinearGradient, Rect, Stop } from "react-native-svg";

// De nuit pour le thème sombre, la même scène de jour pour le thème clair (hauteur / largeur).
const nightPhoto = { source: require("../assets/auth-background.jpg"), ratio: 1920 / 1088 };
const dayPhoto = { source: require("../assets/page-photo-day.jpg"), ratio: 1240 / 1088 };
export const PAGE_PHOTO_HEIGHT = 360;
// Photo décalée vers la droite : le ballon se place à côté du titre, jamais derrière.
const PHOTO_SHIFT = 45;
const PHOTO_TOP = 24;
const PHOTO_MAX_WIDTH = 480;
// Le voile dépasse la photo à gauche : sur téléphone, l'arrondi au pixel peut les décaler et laisser
// apparaître un trait vertical de photo non voilée.
const VEIL_OVERLAP = 4;

// Photo du terrain en haut des pages, la même que sur les écrans de connexion : fondue vers le bas dans
// le fond de l'appli et voilée côté texte, dans la couleur de fond du thème (sombre ou clair), pour
// que les titres gardent leur contraste. `height` : seule la bande du haut, pour l'en-tête.
export function PagePhoto({ height = PAGE_PHOTO_HEIGHT }: { height?: number }) {
  // Identifiant propre à chaque écran : ceux restés en mémoire sous l'écran courant ont aussi leur dégradé.
  const id = `page-photo-${useId().replace(/[^a-zA-Z0-9]/g, "")}`;
  const light = getTheme() === "light";
  const photo = light ? dayPhoto : nightPhoto;
  const veil = light ? [0.05, 0.7, 0.88] : [0.12, 0.66, 0.85];
  const width = Math.round(Math.min(useWindowDimensions().width, PHOTO_MAX_WIDTH) * 0.78);
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[styles.frame, { height, backgroundColor: colors.paper }]}>
      <View style={styles.full}>
        <Image resizeMode="cover" source={photo.source} style={[styles.photo, { width, height: Math.round(width * photo.ratio), top: PHOTO_TOP }]} />
        <Svg height="100%" preserveAspectRatio="none" style={[styles.photo, { width: width + VEIL_OVERLAP, height: PAGE_PHOTO_HEIGHT }]}>
          <Defs>
            <LinearGradient id={`${id}-down`} x1="0" x2="0" y1="0" y2="1">
              <Stop offset="0.075" stopColor={colors.paper} stopOpacity={1} />
              <Stop offset="0.2" stopColor={colors.paper} stopOpacity={veil[0]} />
              <Stop offset="0.52" stopColor={colors.paper} stopOpacity={veil[0]} />
              <Stop offset="0.66" stopColor={colors.paper} stopOpacity={veil[1]} />
              <Stop offset="0.82" stopColor={colors.paper} stopOpacity={veil[2]} />
              <Stop offset="1" stopColor={colors.paper} stopOpacity={1} />
            </LinearGradient>
            <LinearGradient id={`${id}-side`} x1="0" x2="1" y1="0" y2="0">
              <Stop offset="0.03" stopColor={colors.paper} stopOpacity={1} />
              <Stop offset="0.5" stopColor={colors.paper} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect fill={`url(#${id}-side)`} height="100%" width="100%" />
          <Rect fill={`url(#${id}-down)`} height="100%" width="100%" />
        </Svg>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { position: "absolute", top: 0, left: 0, right: 0, overflow: "hidden", pointerEvents: "none" },
  full: { height: PAGE_PHOTO_HEIGHT },
  photo: { position: "absolute", top: 0, right: -PHOTO_SHIFT },
});
