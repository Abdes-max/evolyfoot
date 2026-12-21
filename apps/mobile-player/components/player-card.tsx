import { darkColors as colors } from "@evolyfoot/design-tokens";
import {
  playerAspectCodes,
  playerEvaluationAspects,
  playerOverallScore,
  playerPositionCodes,
  type PlayerEvaluationScores,
  type PlayerPosition,
  type PlayerSeasonTotals,
} from "@evolyfoot/domain";
import { StyleSheet, Text, View } from "react-native";
import Svg, { ClipPath, Defs, G, Image as SvgImage, LinearGradient, Mask, Path, RadialGradient, Rect, Stop } from "react-native-svg";
import { themedStyles } from "../lib/themed-styles";
import { TeamCrest } from "./team-crest";

const CARD_WIDTH = 300;
const CARD_HEIGHT = 470;
// Écusson aux angles légèrement arrondis, dessiné dans le repère de la carte. Le halo vient de contours superposés : les ombres
// colorées ne s'appliquent pas à une forme SVG sur Android.
const CREST =
  "M12 41 Q12 34 16.9 29.1 L29.1 16.9 Q34 12 41 12 L101 12 Q108 12 113.3 16.6 L116.7 19.4 Q122 24 129 24 L171 24 Q178 24 183.3 19.4 L186.7 16.6 Q192 12 199 12 L259 12 Q266 12 270.9 16.9 L283.1 29.1 Q288 34 288 41 L288 393 Q288 400 281.5 402.7 L156.5 455.3 Q150 458 143.5 455.3 L18.5 402.7 Q12 400 12 393 Z";
// Photo du joueur, comme sur le web : grande, en haut à droite, fondue vers le bas dans la carte.
const PHOTO_WIDTH = 176;
const PHOTO_HEIGHT = 172;
// Position de la photo dans la carte, dont le contenu commence à CARD_PADDING du bord.
const PHOTO_X = 114;
const PHOTO_Y = 12;
const CARD_PADDING = 34;

interface PlayerCardProps {
  name: string;
  photo: string | null;
  position: string | null;
  jerseyNumber: string | null;
  preferredFoot: string | null;
  scores: PlayerEvaluationScores | null;
  season: PlayerSeasonTotals;
  // Club du joueur : son écusson se place sous la note, comme sur une carte de joueur de foot.
  team?: { name: string; logo?: string | null } | null;
}

function frenchNumber(value: number): string {
  return value.toLocaleString("fr-FR", { maximumFractionDigits: 1 });
}

export function PlayerCard({ name, photo, position, jerseyNumber, preferredFoot, scores, season, team }: PlayerCardProps) {
  const positionCode = position ? (playerPositionCodes[position as PlayerPosition] ?? position) : null;
  const topScore = scores ? Math.max(...playerEvaluationAspects.map((aspect) => scores[aspect])) : null;
  const columns = [playerEvaluationAspects.slice(0, 4), playerEvaluationAspects.slice(4)];

  return (
    <View accessibilityLabel={`Carte de ${name}`} style={styles.card}>
      <Svg height={CARD_HEIGHT} style={StyleSheet.absoluteFill} viewBox={`0 0 ${CARD_WIDTH} ${CARD_HEIGHT}`} width={CARD_WIDTH}>
        <Defs>
          <LinearGradient id="edge" x1="0" x2="1" y1="0" y2="1">
            <Stop offset="0" stopColor={colors.primary} />
            <Stop offset="0.6" stopColor={colors.lime} />
            <Stop offset="1" stopColor={colors.primary} />
          </LinearGradient>
          <RadialGradient cx="50%" cy="22%" id="top" r="62%">
            <Stop offset="0" stopColor={colors.primary} stopOpacity="0.55" />
            <Stop offset="1" stopColor="#07121f" stopOpacity="1" />
          </RadialGradient>
        </Defs>
        <Path d={CREST} fill="none" stroke={colors.primary} strokeLinejoin="round" strokeOpacity={0.12} strokeWidth={22} />
        <Path d={CREST} fill="none" stroke={colors.primary} strokeLinejoin="round" strokeOpacity={0.22} strokeWidth={12} />
        <Path d={CREST} fill="url(#top)" stroke="url(#edge)" strokeWidth={2.5} />
      </Svg>

      <View style={styles.top}>
        <View style={styles.rating}>
          <Text style={styles.overall}>{scores ? frenchNumber(playerOverallScore(scores)) : "—"}</Text>
          {positionCode ? <Text style={styles.position}>{positionCode}</Text> : null}
          {jerseyNumber ? <Text style={styles.jersey}>N° {jerseyNumber}</Text> : null}
          {team ? (
            <View accessibilityLabel={`Club : ${team.name}`} style={styles.club}>
              <TeamCrest logo={team.logo} name={team.name} size={40} />
            </View>
          ) : null}
        </View>
        {photo ? (
          <Svg accessibilityLabel={`Photo de ${name}`} height={PHOTO_HEIGHT} style={styles.photo} width={PHOTO_WIDTH}>
            <Defs>
              <LinearGradient id="photoFade" x1="0" x2="0" y1="0" y2="1">
                <Stop offset="0.7" stopColor="#fff" stopOpacity="1" />
                <Stop offset="1" stopColor="#fff" stopOpacity="0" />
              </LinearGradient>
              <RadialGradient cx="50%" cy="45%" id="photoGlow" r="50%">
                <Stop offset="0" stopColor={colors.primary} stopOpacity="0.45" />
                <Stop offset="1" stopColor={colors.primary} stopOpacity="0" />
              </RadialGradient>
              {/* La photo ne déborde pas du bord de la carte. */}
              <ClipPath id="photoClip">
                <Path d={CREST} transform={`translate(${-PHOTO_X} ${-PHOTO_Y})`} />
              </ClipPath>
              <Mask id="photoMask">
                <Rect fill="url(#photoFade)" height={PHOTO_HEIGHT} width={PHOTO_WIDTH} />
              </Mask>
            </Defs>
            <G clipPath="url(#photoClip)">
              <Rect fill="url(#photoGlow)" height={PHOTO_HEIGHT} width={PHOTO_WIDTH} />
              <SvgImage height={PHOTO_HEIGHT} href={{ uri: photo }} mask="url(#photoMask)" preserveAspectRatio="xMidYMin slice" width={PHOTO_WIDTH} />
            </G>
          </Svg>
        ) : (
          <Text style={styles.initial}>{name.trim().slice(0, 1).toUpperCase() || "?"}</Text>
        )}
      </View>

      <Text numberOfLines={2} style={styles.name}>
        {name}
      </Text>
      {preferredFoot ? <Text style={styles.foot}>Pied fort : {preferredFoot.toLowerCase()}</Text> : null}

      {scores ? (
        <View style={styles.stats}>
          {columns.map((aspects, index) => (
            <View key={index} style={[styles.column, index === 0 && styles.columnDivider]}>
              {aspects.map((aspect) => (
                <View key={aspect} style={styles.stat}>
                  <Text style={styles.statValue}>{scores[aspect]}</Text>
                  <Text style={[styles.statCode, scores[aspect] === topScore && styles.statTop]}>{playerAspectCodes[aspect]}</Text>
                </View>
              ))}
            </View>
          ))}
        </View>
      ) : (
        <Text style={styles.empty}>Ta carte se remplit avec ta première évaluation.</Text>
      )}

      <View style={styles.season}>
        {[
          [season.matches, "Matchs"],
          [season.goals, "Buts"],
          [season.assists, "Passes"],
        ].map(([value, label]) => (
          <View key={label} style={styles.seasonItem}>
            <Text style={styles.seasonValue}>{value}</Text>
            <Text style={styles.seasonLabel}>{label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const glow = (color: string) => ({ textShadowColor: color, textShadowOffset: { width: 0, height: 0 }, textShadowRadius: 12 });

const styles = themedStyles(() =>
  StyleSheet.create({
    card: { alignSelf: "center", width: CARD_WIDTH, height: CARD_HEIGHT, paddingHorizontal: CARD_PADDING, paddingTop: CARD_PADDING },
    top: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start", minHeight: 150 },
    rating: { alignItems: "center", minWidth: 68, zIndex: 1 },
    overall: { color: colors.lime, fontSize: 46, lineHeight: 50, fontWeight: "900" },
    position: { color: colors.primary, fontSize: 20, fontWeight: "900", ...glow(colors.primary) },
    jersey: { color: colors.ink, fontSize: 12, fontWeight: "800", marginTop: 2 },
    // Écusson cerclé de l'accent avec un halo, comme les contours de la carte.
    club: {
      marginTop: 8,
      padding: 3,
      borderRadius: 26,
      backgroundColor: "rgba(7,18,31,0.7)",
      shadowColor: colors.primary,
      shadowOpacity: 0.6,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: 0 },
      elevation: 6,
    },
    photo: { position: "absolute", top: PHOTO_Y - CARD_PADDING, left: PHOTO_X - CARD_PADDING },
    initial: { color: colors.primary, fontSize: 96, lineHeight: 112, fontWeight: "900", marginRight: 22, ...glow(colors.primary) },
    name: {
      color: colors.ink,
      fontSize: 28,
      lineHeight: 31,
      fontWeight: "900",
      textAlign: "center",
      textTransform: "uppercase",
      marginTop: 4,
      ...glow(colors.primary),
    },
    foot: { color: colors.muted, fontSize: 12, fontWeight: "700", textAlign: "center", marginTop: 3 },
    stats: { flexDirection: "row", marginTop: 8, paddingVertical: 6, borderTopWidth: 1, borderBottomWidth: 1, borderColor: "rgba(198,255,61,0.42)" },
    column: { flex: 1, alignItems: "center" },
    columnDivider: { borderRightWidth: 1, borderRightColor: "rgba(198,255,61,0.42)" },
    stat: { flexDirection: "row", alignItems: "baseline", gap: 6 },
    statValue: { color: colors.lime, fontSize: 18, lineHeight: 23, fontWeight: "900", minWidth: 16, textAlign: "right" },
    statCode: { color: colors.ink, fontSize: 14, fontWeight: "800" },
    statTop: { color: colors.lime },
    empty: { color: colors.muted, fontSize: 12, lineHeight: 18, textAlign: "center", marginTop: 14 },
    season: { flexDirection: "row", marginTop: 8 },
    seasonItem: { flex: 1, alignItems: "center" },
    seasonValue: { color: colors.primary, fontSize: 20, lineHeight: 23, fontWeight: "900" },
    seasonLabel: { color: colors.muted, fontSize: 12, fontWeight: "800" },
  }),
);
